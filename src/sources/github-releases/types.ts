import type { FetchMetadata } from "../_shared/metadata";
import type { LinuxFile } from "./linux-files";

/**
 * One GitHub repository with a real tagged Release that one of this
 * connector's searches found (see fetch.ts): tagged `linux-app`, or whose
 * latest Release has a file a Linux user can install.
 */
export interface GithubReleasesCacheEntry {
  /** The repo's own short name (GitHub's `name` field, e.g. "superfile") — not always the app's actual display name, but the only name every repo reliably has. */
  name: string;
  description: string;
  /** "owner/repo" — this source's stable identifier. */
  repo: string;
  /** Latest Release's tag name. */
  version: string;
  homepage: string;
  /** The Release page itself, not a specific asset — no reliable per-project convention for picking "the right download" across arbitrary repos, so this hands off to the user instead of guessing. */
  releaseUrl: string;
  stars: number;
  /** The Linux formats among the latest Release's files, absent when it has none (a `linux-app` repo shipping a tarball or a bare binary). */
  files?: LinuxFile[];
  /** The repo's SPDX id (`GPL-3.0`), absent when GitHub detects none or only `NOASSERTION`. */
  license?: string;
  /** The repo's topics, absent when it has none. */
  topics?: string[];
  /** The repo's `pushed_at` (ISO). */
  pushedAt?: string;
  /** The latest Release's publication date (ISO) — upstream's own release date. */
  releasedAt?: string;
}

export interface GithubReleasesFetchMetadata extends FetchMetadata {
  /** Distinct repositories the searches of this run returned, before any filtering. */
  totalSearchResults: number;
  /** Entries of the previous cache no search of this run returned, looked up by name instead. */
  carriedOver: number;
  /** The creation date the next run's star sweep starts from; absent when this one reached today. */
  sweepCursor?: string;
}
