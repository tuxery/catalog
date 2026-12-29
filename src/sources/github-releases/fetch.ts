import { writeMetadata, readMetadata } from "../_shared/metadata";
import { readNdjson, writeNdjson } from "../_shared/ndjson";
import { postQuery, queryBatch, RateLimitedError, type PostQuery } from "../github-stars/fetch";
import { isAppImageRepack, linuxFiles } from "./linux-files";
import {
  EARLIEST_REPO_DATE,
  nextDate,
  REPO_SELECTION,
  searchPages,
  searchRanges,
  type FetchPage,
  type RepoNode,
} from "./search";
import type { GithubReleasesCacheEntry, GithubReleasesFetchMetadata } from "./types";

// No catalog of "Linux apps on GitHub" exists, so this finds candidates
// with four searches and keeps the ones with a real Release. Measured
// 2026-12-29, see docs/sources.md for the figures behind each threshold.
const GRAPHQL_URL = "https://api.github.com/graphql";
const LINUX_APP_TOPIC = "linux-app";
const SEARCHES = [
  `topic:${LINUX_APP_TOPIC}`,
  "appimage in:readme stars:>=200",
  "topic:appimage stars:>=20",
];
// Popular repos that ship a Linux file without saying so in their README
// or topics. Too many for one weekly run (22,199 on 2026-12-29): each run
// reads some, by creation date, from where the previous one stopped.
const SWEEP_MIN_STARS = 2000;
const SWEEP_MAX_PAGES = 110;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const LOOKUP_BATCH_SIZE = 25;

/** GitHub's detected SPDX id; `NOASSERTION` ("Other") says nothing. Pure. */
export function repoLicense(license: RepoNode["licenseInfo"]): string | undefined {
  const id = license?.spdxId?.trim();
  return id && id !== "NOASSERTION" ? id : undefined;
}

/**
 * The cache row of one repository, or `undefined` when it isn't an app to
 * list: archived, a fork, no Release, an AppImage repackaging of someone
 * else's app, or no Linux file in its latest Release. A repo its owner
 * tagged `linux-app` needs no such file: it may ship a tarball or a bare
 * binary. Pure.
 */
export function toEntry(node: RepoNode): GithubReleasesCacheEntry | undefined {
  const release = node.latestRelease;
  if (!release?.tagName || node.isArchived || node.isFork) return undefined;
  const description = node.description ?? "";
  if (isAppImageRepack(node.name, description)) return undefined;
  const topics = (node.repositoryTopics?.nodes ?? []).flatMap((entry) =>
    entry?.topic?.name ? [entry.topic.name] : [],
  );
  const files = linuxFiles(
    (release.releaseAssets?.nodes ?? []).flatMap((asset) => (asset?.name ? [asset.name] : [])),
    topics,
  );
  if (files.length === 0 && !topics.includes(LINUX_APP_TOPIC)) return undefined;
  return {
    name: node.name,
    description,
    repo: node.nameWithOwner,
    version: release.tagName,
    homepage: node.url,
    releaseUrl: release.url ?? `${node.url}/releases/latest`,
    stars: node.stargazerCount,
    files: files.length > 0 ? files : undefined,
    license: repoLicense(node.licenseInfo),
    topics: topics.length > 0 ? topics : undefined,
    pushedAt: node.pushedAt ?? undefined,
    releasedAt: release.publishedAt ?? undefined,
  };
}

/**
 * `post`, with a dropped connection answered as a gateway error: over
 * hundreds of requests one is likely, and both callers retry on those.
 */
export function withNetworkErrors(post: PostQuery): PostQuery {
  return async (query) => {
    try {
      return await post(query);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return { status: 503, errorText: error.message };
    }
  };
}

/**
 * One run of the star sweep: whole creation-date ranges from `from` on,
 * until `maxPages` pages were read. Returns the day the next run starts
 * from, `undefined` once today is reached (it then starts over).
 */
export async function sweep(
  from: string,
  today: string,
  fetchPage: FetchPage,
  maxPages: number,
  onNodes: (nodes: readonly RepoNode[]) => void,
): Promise<string | undefined> {
  let pages = 0;
  const counted: FetchPage = (...args) => {
    pages++;
    return fetchPage(...args);
  };
  let cursor = from;
  try {
    for await (const range of searchRanges(from, today, counted)) {
      onNodes(range.nodes);
      if (range.to >= today) return undefined;
      cursor = nextDate(range.to);
      if (pages >= maxPages) return cursor;
    }
  } catch (error) {
    // Whatever stopped it, the searches' results stand without the sweep.
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`::warning::github-releases: ${reason}; the star sweep resumes from ${cursor}.`);
    return cursor;
  }
  return undefined;
}

/**
 * Asks GitHub about the repositories of the previous cache no search
 * returned this time (the sweep's earlier finds, mostly): their current
 * state, `null` for one GitHub doesn't serve any more. One it gave no
 * answer for is absent.
 */
export async function lookupRepos(
  repos: readonly string[],
  post: PostQuery,
  wait?: (ms: number) => Promise<unknown>,
): Promise<Map<string, RepoNode | null>> {
  const results = new Map<string, RepoNode | null>();
  for (let index = 0; index < repos.length; index += LOOKUP_BATCH_SIZE) {
    const batch = repos.slice(index, index + LOOKUP_BATCH_SIZE);
    try {
      // eslint-disable-next-line no-await-in-loop
      const result = await queryBatch<RepoNode>(batch, post, wait, 0, REPO_SELECTION);
      for (const [repo, node] of result.found) results.set(repo, node);
      for (const repo of result.missing) results.set(repo, null);
    } catch (error) {
      if (!(error instanceof RateLimitedError)) throw error;
      console.warn(`github-releases: ${error.message}; keeping the previous rows not reached.`);
      break;
    }
  }
  return results;
}

/**
 * The new cache: a row per repository found, and the `previous` rows
 * GitHub gave no answer for as they were. A renamed repository keeps one
 * row, under its new name. Most stars first, then by name. Pure.
 */
export function mergeEntries(
  found: Iterable<RepoNode>,
  lookups: ReadonlyMap<string, RepoNode | null>,
  previous: readonly GithubReleasesCacheEntry[],
): GithubReleasesCacheEntry[] {
  const byRepo = new Map<string, GithubReleasesCacheEntry>();
  const seen = new Set<string>();
  const add = (node: RepoNode) => {
    seen.add(node.nameWithOwner);
    const entry = toEntry(node);
    if (entry) byRepo.set(entry.repo, entry);
  };
  for (const node of lookups.values()) if (node) add(node);
  for (const node of found) add(node);
  for (const entry of previous) {
    if (!seen.has(entry.repo) && !lookups.has(entry.repo)) byRepo.set(entry.repo, entry);
  }
  return [...byRepo.values()].toSorted(
    (a, b) => b.stars - a.stars || (a.repo < b.repo ? -1 : a.repo > b.repo ? 1 : 0),
  );
}

/**
 * Runs the searches and one part of the star sweep, looks up what the
 * previous cache holds beyond them, and writes the repositories worth
 * listing to `cachePath` as NDJSON. When GitHub keeps refusing for its
 * rate limits, what wasn't reached keeps its previous row. `sweepPages`
 * is how much of the sweep to read (`Infinity` for all of it).
 */
export async function fetchGithubReleases(
  cachePath: string,
  postOnce: PostQuery = postQuery,
  sweepPages: number = Number(process.env.GITHUB_SWEEP_PAGES ?? SWEEP_MAX_PAGES),
): Promise<number> {
  const post = withNetworkErrors(postOnce);
  const previous = readNdjson<GithubReleasesCacheEntry>(cachePath);
  const today = new Date().toISOString().slice(0, 10);
  const found = new Map<string, RepoNode>();
  const collect = (nodes: readonly RepoNode[]) => {
    for (const node of nodes) found.set(node.nameWithOwner, node);
  };

  const from = readMetadata<GithubReleasesFetchMetadata>(cachePath)?.sweepCursor;
  let sweepCursor = from;
  try {
    for (const terms of SEARCHES) {
      const pages = searchRanges(EARLIEST_REPO_DATE, today, searchPages(terms, post));
      // eslint-disable-next-line no-await-in-loop
      for await (const { nodes } of pages) collect(nodes);
      console.log(`github-releases: ${found.size} repositories after "${terms}"`);
    }
    const pushedSince = new Date(Date.now() - YEAR_MS).toISOString().slice(0, 10);
    const terms = `stars:>=${SWEEP_MIN_STARS} pushed:>=${pushedSince}`;
    const start = from ?? EARLIEST_REPO_DATE;
    sweepCursor = await sweep(start, today, searchPages(terms, post), sweepPages, collect);
    console.log(
      `github-releases: ${found.size} repositories after the star sweep from ${start} to ${sweepCursor ?? today}`,
    );
  } catch (error) {
    if (!(error instanceof RateLimitedError)) throw error;
    console.warn(`::warning::github-releases: ${error.message}; keeping the rows not reached.`);
  }

  const unseen = previous.map((entry) => entry.repo).filter((repo) => !found.has(repo));
  const entries = mergeEntries(found.values(), await lookupRepos(unseen, post), previous);

  writeNdjson(cachePath, entries);
  writeMetadata<GithubReleasesFetchMetadata>(cachePath, {
    source: "github-releases",
    fetchedAt: new Date().toISOString(),
    url: GRAPHQL_URL,
    entryCount: entries.length,
    totalSearchResults: found.size,
    carriedOver: unseen.length,
    ...(sweepCursor === undefined ? {} : { sweepCursor }),
  });

  return entries.length;
}
