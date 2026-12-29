import type { FetchMetadata } from "../_shared/metadata";
import type { ProjectLinks } from "../types";

/**
 * One entry derived from `appimage.github.io/feed.json`'s community feed
 * (not to be confused with the separate AppImageHub.com), the shape
 * cached after fetching. Deliberately close to the upstream feed fields
 * rather than the normalized `SourcedPackage` — see `normalize.ts`.
 */
export interface AppImageCacheEntry {
  name: string;
  /** Plain text (the repo's own line), or the `<p>`/`<ul>` markup of the app's AppStream file: `normalize.ts` flattens it. */
  description: string;
  /** GitHub "owner/repo" that publishes the AppImage on its Releases page. */
  repo: string;
  /** Latest GitHub Release tag — the previous refresh's when GitHub didn't answer, see fetch.ts. */
  version?: string;
  iconFilename?: string;
  /** The first feed icon as a fetchable URL on `appimage.github.io/database`. */
  iconUrl?: string;
  /** Feed screenshots as fetchable URLs, on `appimage.github.io/database` or where the app's AppStream file links to, in feed order. */
  screenshots?: string[];
  /** The feed's `license`, as the repo's SPDX id or `NOASSERTION`. */
  license?: string;
  /** The feed's `authors` names, comma-joined — the repo's owner and co-authors. */
  developer?: string;
  /** The GitHub repo's page as the source-code link. */
  links?: ProjectLinks;
  homepage?: string;
}

export interface AppImageFetchMetadata extends FetchMetadata {
  /** Feed items before filtering out entries with no resolvable GitHub repo. */
  totalFeedItems: number;
  /** How many entries have a version, kept ones included (see `lookupsUnanswered`). */
  versionsResolved: number;
  /** How many entries were dropped for pointing at a repo confirmed gone — 0 when GITHUB_TOKEN wasn't set, see fetch.ts. */
  deadReposDropped: number;
  /** How many entries GitHub gave no answer for (rate limit, errors, no token): they keep their previous version. */
  lookupsUnanswered: number;
}
