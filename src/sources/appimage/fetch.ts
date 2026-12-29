import { fetchOrThrow } from "../_shared/http";
import { writeMetadata } from "../_shared/metadata";
import { readNdjson, writeNdjson } from "../_shared/ndjson";
import { postQuery, queryBatch, RateLimitedError, type PostQuery } from "../github-stars/fetch";
import type { AppImageCacheEntry, AppImageFetchMetadata } from "./types";

const FEED_URL = "https://appimage.github.io/feed.json";

// GitHub's GraphQL API answers for 100 repositories (existence + latest
// release) in one query, ~50 queries for the whole feed. Through REST it
// took two requests per repository, ~10,000 for the 5,000 an hour a token
// gets: on 2026-12-26 GitHub stopped answering before the end of the feed,
// 231 apps lost their version, and the CI jobs sharing the quota failed.
const BATCH_SIZE = 100;
const RELEASE_SELECTION = "latestRelease { tagName }";

// GITHUB_TOKEN is what CI injects; GH_TOKEN (the devcontainer's gh CLI
// token) is the local fallback. GraphQL refuses anonymous requests: without
// a token nothing is looked up and every entry keeps its previous version.
const GITHUB_TOKEN = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;

interface RawLink {
  type?: string;
  url?: string;
}

// The feed's icon and screenshot paths are relative to the database folder
// of appimage.github.io (checked 2026-10-12: .../database/<path> serves them),
// except screenshots an app's AppStream file links to, which are full URLs.
const MEDIA_BASE = "https://appimage.github.io/database";

interface RawItem {
  name?: string;
  description?: string;
  license?: unknown;
  authors?: { name?: unknown }[] | null;
  screenshots?: string[] | null;
  links?: RawLink[] | null;
  icons?: string[] | null;
}

interface RawFeed {
  items?: RawItem[];
}

function mediaUrl(path: string | undefined): string | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  return `${MEDIA_BASE}/${path.replace(/^\//, "")}`;
}

function mediaUrls(paths: string[] | null | undefined): string[] | undefined {
  const urls = (paths ?? []).map(mediaUrl).filter((url): url is string => url !== undefined);
  return urls.length > 0 ? urls : undefined;
}

function authorNames(authors: { name?: unknown }[] | null | undefined): string | undefined {
  // Some feed authors have a numeric or null name.
  const names = (authors ?? [])
    .map((author) => (typeof author.name === "string" ? author.name.trim() : ""))
    .filter(Boolean);
  return names.length > 0 ? names.join(", ") : undefined;
}

/**
 * Maps raw feed items to cache rows, keeping only entries with a resolvable
 * GitHub repo — the closest thing this feed has to a stable identifier.
 * Entries without one are dropped. Pure — no I/O — so it's the part
 * covered by tests.
 */
export function mapItems(items: RawItem[]): AppImageCacheEntry[] {
  const entries: AppImageCacheEntry[] = [];

  for (const item of items) {
    const repo = (item.links ?? [])?.find((link) => link.type === "GitHub")?.url;
    if (!item.name || !repo) continue;

    entries.push({
      name: item.name,
      description: item.description ?? "",
      repo,
      iconFilename: item.icons?.[0]?.split("/").pop(),
      iconUrl: mediaUrl(item.icons?.[0]),
      screenshots: mediaUrls(item.screenshots),
      license: typeof item.license === "string" ? item.license.trim() || undefined : undefined,
      developer: authorNames(item.authors),
      links: { "vcs-browser": `https://github.com/${repo}` },
      homepage: `https://github.com/${repo}`,
    });
  }

  return entries;
}

export interface RepoLookupResult {
  /**
   * `false` only for a repo GitHub says it doesn't serve: deleted, made
   * private or blocked. A repo that exists but has no releases
   * (continuous-build-only projects, or ones that just haven't tagged
   * one) is `exists: true` with `version: undefined` — a legitimate
   * state, not a reason to drop the entry.
   */
  exists: boolean;
  version?: string;
}

interface ReleaseNode {
  latestRelease?: { tagName?: string } | null;
}

/**
 * Looks up the existence and latest GitHub Release of `repos`,
 * `BATCH_SIZE` per query, one query at a time (GitHub asks for serial
 * requests, see `github-stars/fetch.ts`). A repo GitHub failed to answer
 * for is absent from the result, never reported as gone or without a
 * release; once GitHub keeps refusing for its rate limits, neither are the
 * repos not reached yet.
 */
export async function lookupRepos(
  repos: readonly string[],
  post: PostQuery = postQuery,
  wait?: (ms: number) => Promise<unknown>,
): Promise<Map<string, RepoLookupResult>> {
  const wanted = [...new Set(repos)];
  const results = new Map<string, RepoLookupResult>();
  for (let index = 0; index < wanted.length; index += BATCH_SIZE) {
    const batch = wanted.slice(index, index + BATCH_SIZE);
    try {
      // eslint-disable-next-line no-await-in-loop
      const result = await queryBatch<ReleaseNode>(batch, post, wait, 0, RELEASE_SELECTION);
      for (const [repo, node] of result.found) {
        results.set(repo, { exists: true, version: node.latestRelease?.tagName });
      }
      for (const repo of result.missing) results.set(repo, { exists: false });
    } catch (error) {
      if (!(error instanceof RateLimitedError)) throw error;
      console.warn(`appimage: ${error.message}; not asking for the remaining repositories.`);
      break;
    }
  }
  return results;
}

/**
 * Applies the lookups to the feed's entries: the version GitHub gave, no
 * entry at all for a repo confirmed gone, and the version of the
 * `previous` cache for a repo GitHub didn't answer for. Pure.
 */
export function resolveEntries(
  entries: readonly AppImageCacheEntry[],
  lookups: ReadonlyMap<string, RepoLookupResult>,
  previous: readonly AppImageCacheEntry[],
): AppImageCacheEntry[] {
  const previousVersions = new Map(previous.map((entry) => [entry.repo, entry.version]));
  return entries.flatMap((entry) => {
    const result = lookups.get(entry.repo);
    if (!result) return [{ ...entry, version: previousVersions.get(entry.repo) }];
    return result.exists ? [{ ...entry, version: result.version }] : [];
  });
}

/**
 * Downloads the community-curated feed, resolves each entry's repo
 * existence + real version via GitHub (when `GITHUB_TOKEN` is set — see
 * the module-level comment), dropping entries whose repo is confirmed
 * gone and keeping the previous version of those GitHub didn't answer
 * for, and writes the normalized, GitHub-linked entries to `cachePath`
 * as NDJSON. See docs/sources.md.
 */
export async function fetchAppImage(cachePath: string): Promise<number> {
  const response = await fetchOrThrow(FEED_URL, "appimage.github.io feed");
  const body = (await response.json()) as RawFeed;
  const items = body.items ?? [];
  const mapped = mapItems(items);
  const lookups = GITHUB_TOKEN
    ? await lookupRepos(mapped.map((entry) => entry.repo))
    : new Map<string, RepoLookupResult>();
  const entries = resolveEntries(mapped, lookups, readNdjson<AppImageCacheEntry>(cachePath));
  const unanswered = mapped.filter((entry) => !lookups.has(entry.repo)).length;
  if (unanswered > 0) {
    console.warn(
      `::warning::appimage: no answer from GitHub for ${unanswered} of ${mapped.length} entries, keeping their previous version`,
    );
  }

  writeNdjson(cachePath, entries);
  writeMetadata<AppImageFetchMetadata>(cachePath, {
    source: "appimage",
    fetchedAt: new Date().toISOString(),
    url: FEED_URL,
    entryCount: entries.length,
    totalFeedItems: items.length,
    versionsResolved: entries.filter((entry) => entry.version).length,
    deadReposDropped: mapped.length - entries.length,
    lookupsUnanswered: unanswered,
  });

  return entries.length;
}
