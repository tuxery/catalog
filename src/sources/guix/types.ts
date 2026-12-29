import type { FetchMetadata } from "../_shared/metadata";

/** One package of Guix's `packages.json`, at its newest version. */
export interface GuixCacheEntry {
  /** What `guix install` takes; without a version it installs the newest one, the one kept here. */
  name: string;
  version: string;
  /** Guix's one-line description, its Texinfo markup removed. */
  synopsis: string;
  homepage?: string;
  /** The module the package is defined in, from `location` (`gnu/packages/games.scm:12` -> `games`): Guix's closest thing to a section. */
  module: string;
}

export interface GuixFetchMetadata extends FetchMetadata {
  /** Entries in the file, every version of every package counted. */
  rawCount: number;
}
