import { fetchText } from "../_shared/http";
import { writeMetadata } from "../_shared/metadata";
import { writeNdjson } from "../_shared/ndjson";
import type { GuixCacheEntry, GuixFetchMetadata } from "./types";

// One file with every package of the distribution, rebuilt from Guix's
// package definitions and made for tools to read.
const URL = "https://guix.gnu.org/packages.json";
// Far below the 32,708 packages of 2026-12-29: fewer means a truncated or
// changed file, and the previous cache is better kept.
const MIN_ENTRIES = 20_000;

interface RawPackage {
  name?: string;
  version?: string;
  synopsis?: string;
  homepage?: string;
  location?: string;
}

/**
 * A synopsis as plain text: Guix writes them in Texinfo (`@code{pgtk}`,
 * `@acronym{IRC, Internet Relay Chat}`, `@@`), sometimes over two lines.
 * A command keeps its first argument. Pure — no I/O.
 */
export function plainSynopsis(synopsis: string): string {
  let text = synopsis.replaceAll("@:", "").replaceAll("@dots{}", "...");
  // Innermost first, so nested commands unwrap too; `{}` alone is content
  // (`@code{interface{}}`).
  for (let previous = ""; previous !== text;) {
    previous = text;
    text = text.replaceAll(/@[a-z]+\{((?:[^{},]|\{\})*)(?:,[^{}]*)?\}/g, "$1");
  }
  return text
    .replaceAll(/@([@{}])/g, "$1")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/** `gnu/packages/games.scm:12` -> `games`; a file outside `gnu/packages/` keeps its path. Pure — no I/O. */
export function moduleOf(location: string): string {
  return location
    .replace(/:\d+(:\d+)?$/, "")
    .replace(/\.scm$/, "")
    .replace(/^gnu\/packages\//, "");
}

/**
 * One row per package name, at its newest version: what
 * `guix install <name>` installs. 571 names have several versions
 * (GCC, OpenJDK and Rust kept for bootstrapping, libraries pinned by one
 * dependent), reachable as `<name>@<version>`. Pure — no I/O.
 */
export function mapPackages(packages: RawPackage[]): GuixCacheEntry[] {
  const newest = new Map<string, GuixCacheEntry>();
  for (const pkg of packages) {
    if (!pkg.name || !pkg.version) continue;
    const known = newest.get(pkg.name);
    if (known && known.version.localeCompare(pkg.version, "en", { numeric: true }) >= 0) continue;
    newest.set(pkg.name, {
      name: pkg.name,
      version: pkg.version,
      synopsis: plainSynopsis(pkg.synopsis ?? ""),
      homepage: /^https?:\/\//.test(pkg.homepage ?? "") ? pkg.homepage : undefined,
      module: moduleOf(pkg.location ?? ""),
    });
  }
  // The file's own order follows Guix's hash tables and changes from one
  // build to the next: sorted, so a refresh only touches what changed.
  return [...newest.values()].toSorted((a, b) => (a.name < b.name ? -1 : 1));
}

/**
 * Downloads Guix's package list and writes one row per package to
 * `cachePath` as NDJSON. See docs/sources.md.
 */
export async function fetchGuix(cachePath: string): Promise<number> {
  const packages = JSON.parse(await fetchText(URL, "Guix packages.json")) as RawPackage[];
  const entries = mapPackages(packages);
  if (entries.length < MIN_ENTRIES) {
    throw new Error(`Guix: only ${entries.length} packages read, below ${MIN_ENTRIES}`);
  }

  writeNdjson(cachePath, entries);
  writeMetadata<GuixFetchMetadata>(cachePath, {
    source: "guix",
    fetchedAt: new Date().toISOString(),
    url: URL,
    entryCount: entries.length,
    rawCount: packages.length,
  });
  return entries.length;
}
