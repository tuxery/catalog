import { cachePathFor } from "../_shared/cache-path";
import { readNdjson } from "../_shared/ndjson";
import type { PackageCheck } from "../types";
import type { VaurCacheEntry } from "./types";

export type { VaurCacheEntry } from "./types";

/** VAUR's page for one AUR package, the link its reviews are credited with. */
export function vaurPageUrl(name: string): string {
  return `https://vaur.butterfly.so/packages/${encodeURIComponent(name)}`;
}

/** One cache row as the `PackageCheck` of one of its package names. */
export function toVaurCheck(entry: VaurCacheEntry, name: string): PackageCheck {
  return {
    checker: "vaur",
    version: entry.version,
    status: entry.status,
    score: entry.score,
    reviewedBy: entry.reviewedBy,
    findings: entry.findings,
    url: vaurPageUrl(name),
  };
}

/**
 * Reads the git-committed VAUR cache (see AGENTS.md's "Source cache") as
 * one `PackageCheck` per AUR package name — what `pacman-aur` attaches to
 * its packages. Empty when the cache isn't there.
 */
export function readVaurChecks(
  cachePath: string = cachePathFor("vaur"),
): Map<string, PackageCheck> {
  const checks = new Map<string, PackageCheck>();
  for (const entry of readNdjson<VaurCacheEntry>(cachePath)) {
    for (const name of entry.names) checks.set(name, toVaurCheck(entry, name));
  }
  return checks;
}
