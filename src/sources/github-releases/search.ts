import { setTimeout as sleep } from "node:timers/promises";
import { RateLimitedError, type PostQuery } from "../github-stars/fetch";

// Release files are what makes a page heavy: 100 repositories at once
// exceed GitHub's per-query limits, and now and then 50 do too.
const PAGE_SIZE = 50;
const MIN_PAGE_SIZE = 5;
// Tries at the smallest size, and the pause before each, before giving up:
// GitHub's gateway errors come in bursts of a few seconds.
const MIN_SIZE_TRIES = 4;
const RETRY_WAIT_MS = 5000;
// GitHub's search serves at most 1,000 results for one query, whatever its
// `repositoryCount`. A query scoped with `created:<from>..<to>` has its own
// count, so a range above the cap is split in two on the creation date.
const MAX_RESULTS = 1000;
// A circuit breaker (ranges of about a week), not an expected depth: the
// star sweep's 22,199 repositories need 6 or 7 splits.
const MAX_BISECTION_DEPTH = 10;
/** GitHub launched on 2008-04-10. `created:` is inclusive on both ends. */
export const EARLIEST_REPO_DATE = "2007-01-01";
const SECONDARY_LIMIT_WAIT_MS = 60_000;
const MAX_RATE_LIMITED_RETRIES = 3;

/** One repository as the search and the lookup return it. */
export interface RepoNode {
  nameWithOwner: string;
  name: string;
  description?: string | null;
  url: string;
  stargazerCount: number;
  isArchived: boolean;
  isFork: boolean;
  pushedAt?: string | null;
  licenseInfo?: { spdxId?: string | null } | null;
  repositoryTopics?: { nodes?: ({ topic?: { name?: string } } | null)[] | null } | null;
  latestRelease?: {
    tagName?: string;
    publishedAt?: string | null;
    url?: string;
    releaseAssets?: { nodes?: ({ name?: string } | null)[] | null } | null;
  } | null;
}

/** The repository fields both the searches and the lookup ask for. */
export const REPO_SELECTION =
  "nameWithOwner name description url stargazerCount isArchived isFork pushedAt licenseInfo { spdxId } repositoryTopics(first: 20) { nodes { topic { name } } } latestRelease { tagName publishedAt url releaseAssets(first: 100) { nodes { name } } }";

export interface SearchPage {
  nodes: RepoNode[];
  totalCount: number;
  /** Where the next page starts, absent on the last one. */
  next?: string;
}

export type FetchPage = (from: string, to: string, after?: string) => Promise<SearchPage>;

/** The GraphQL query for one page of a repository search. Pure. */
export function buildSearchQuery(search: string, size: number, after?: string): string {
  const cursor = after ? `, after: ${JSON.stringify(after)}` : "";
  return `query { rateLimit { remaining } search(type: REPOSITORY, query: ${JSON.stringify(search)}, first: ${size}${cursor}) { repositoryCount pageInfo { hasNextPage endCursor } nodes { ... on Repository { ${REPO_SELECTION} } } } }`;
}

interface RawSearch {
  repositoryCount?: number;
  pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
  nodes?: (RepoNode | null)[];
}

/**
 * Reads pages of the search `terms` (`topic:linux-app`, `stars:>=2000`...).
 * A page GitHub finds too costly (a gateway error, or an answer with
 * errors in it) is asked again at half the size; a secondary rate limit
 * waits, longer each time, then throws `RateLimitedError`.
 */
export function searchPages(
  terms: string,
  post: PostQuery,
  wait: (ms: number) => Promise<unknown> = sleep,
): FetchPage {
  return async (from, to, after) => {
    const search = `${terms} archived:false created:${from}..${to}`;
    let size = PAGE_SIZE;
    let limited = 0;
    let smallest = 0;
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const response = await post(buildSearchQuery(search, size, after));
      if (response.status === 403 || response.status === 429) {
        if (limited >= MAX_RATE_LIMITED_RETRIES) {
          throw new RateLimitedError(response.status, limited + 1);
        }
        const ms = response.retryAfter
          ? response.retryAfter * 1000
          : SECONDARY_LIMIT_WAIT_MS * 2 ** limited;
        limited++;
        // eslint-disable-next-line no-await-in-loop
        await wait(ms);
        continue;
      }
      const errors = response.body?.errors ?? [];
      const result = response.body?.data?.search as RawSearch | null | undefined;
      if (response.status === 200 && errors.length === 0 && result) {
        return {
          nodes: (result.nodes ?? []).filter(
            (node) => node?.nameWithOwner !== undefined,
          ) as RepoNode[],
          totalCount: result.repositoryCount ?? 0,
          ...(result.pageInfo?.hasNextPage && result.pageInfo.endCursor
            ? { next: result.pageInfo.endCursor }
            : {}),
        };
      }
      if (size <= MIN_PAGE_SIZE && ++smallest >= MIN_SIZE_TRIES) {
        throw new Error(
          `GitHub search "${search}": HTTP ${response.status} ${errors[0]?.message ?? response.errorText ?? ""}`,
        );
      }
      if (smallest > 0) {
        // eslint-disable-next-line no-await-in-loop
        await wait(RETRY_WAIT_MS);
      }
      size = Math.max(MIN_PAGE_SIZE, Math.floor(size / 2));
    }
  };
}

/** The day exactly halfway between `from` and `to` (both `YYYY-MM-DD`), rounding down. Pure. */
export function midDate(from: string, to: string): string {
  const fromMs = Date.parse(from);
  const toMs = Date.parse(to);
  return new Date(fromMs + Math.floor((toMs - fromMs) / 2)).toISOString().slice(0, 10);
}

/** The day immediately after `date` (`YYYY-MM-DD`): keeps split ranges adjacent without overlap. Pure. */
export function nextDate(date: string): string {
  return new Date(Date.parse(date) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Every repository of the range `from`..`to`, oldest first, one array per
 * range that fits under GitHub's cap with the day it ends on, splitting
 * the ranges that don't. One request at a time, as GitHub asks. A
 * generator so that the star sweep can stop between two ranges.
 */
export async function* searchRanges(
  from: string,
  to: string,
  fetchPage: FetchPage,
  depth = 0,
): AsyncGenerator<{ to: string; nodes: RepoNode[] }> {
  const first = await fetchPage(from, to);
  if (first.totalCount > MAX_RESULTS && depth < MAX_BISECTION_DEPTH && from !== to) {
    const mid = midDate(from, to);
    yield* searchRanges(from, mid, fetchPage, depth + 1);
    yield* searchRanges(nextDate(mid), to, fetchPage, depth + 1);
    return;
  }
  const nodes = [...first.nodes];
  let next = first.next;
  while (next) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchPage(from, to, next);
    nodes.push(...page.nodes);
    next = page.nodes.length > 0 ? page.next : undefined;
  }
  yield { to, nodes };
}
