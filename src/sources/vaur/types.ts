import type { FetchMetadata } from "../_shared/metadata";
import type { PackageCheckStatus } from "../types";

/**
 * One VAUR review (github.com/bflycomputer/vaur): the folder
 * `packages/<status>/<pkgbase>/` of its repository, `review.toml` plus the
 * reviewed recipe's `.SRCINFO`. Not a package source: it lists no
 * packages, `pacman-aur` joins it to its own by name (see `index.ts`).
 */
export interface VaurCacheEntry {
  /** The AUR package base the recipe builds: the folder's name. */
  base: string;
  /**
   * The AUR package names the review covers: every `pkgname` of the
   * recipe, minus the ones VAUR itself doesn't list under this review
   * (see `fetch.ts`'s `resolveNames`).
   */
  names: string[];
  /** The folder the review sits in — see `PackageCheckStatus`. */
  status: PackageCheckStatus;
  /** `[epoch:]pkgver-pkgrel` of the reviewed recipe; absent when its `.SRCINFO` doesn't state one cleanly. */
  version?: string;
  /** `score`: VAUR's 1-10 danger score; absent when the review has none. */
  score?: number;
  /** `reviewed_by`: the models that reviewed it, with their reasoning effort. */
  reviewedBy: string[];
  /** `findings`, one sentence each; absent when there are none. */
  findings?: string[];
}

export interface VaurFetchMetadata extends FetchMetadata {
  /** The repository commit the reviews were read from. */
  commit: string;
  /** Review folders read, before any was skipped. */
  reviewsRead: number;
  /** Review folders left out, with the reason: a malformed `review.toml`, or no package name VAUR lists under it. */
  skipped: string[];
}
