import type { SourcedPackage } from "../types";
import type { GuixCacheEntry } from "./types";

// Guix's name for a build with fewer features (`git-minimal`), listed next
// to the full one: 88 names on 2026-12-29. `match/group.ts` folds them.
export const MINIMAL_SUFFIX = /-minimal$/;

export function normalize(entries: GuixCacheEntry[]): SourcedPackage[] {
  return entries.map((entry) => ({
    source: "guix",
    name: entry.name,
    description: entry.synopsis,
    version: entry.version,
    // Unique (one row per name), and what `guix install <name>` takes.
    appId: entry.name,
    flavors: MINIMAL_SUFFIX.test(entry.name) ? ["minimal"] : undefined,
    homepage: entry.homepage,
    // Prefixed: a bare module name ("debug", "games") would read as
    // Debian's Section of the same name in the curator's rules.
    section: `guix/${entry.module}`,
  }));
}
