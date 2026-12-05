import {
  debFormalSignals,
  debInstalledSizeBytes,
  parseDeb822Stanzas,
  parseDebtags,
} from "../_shared/deb822";
import { fetchPopconScores } from "./popcon";
import { fetchGunzippedText } from "../_shared/http";
import { writeMetadata } from "../_shared/metadata";
import { writeNdjson } from "../_shared/ndjson";
import type { DebianCacheEntry, DebianFetchMetadata } from "./types";

// Debian publishes one Packages file per suite/component/arch — this
// fetches stable/{main,contrib,non-free,non-free-firmware}/amd64. main is
// enabled out of the box; the other three are license-restricted in some
// way (non-DFSG-free, depends on non-free, or non-free firmware) and need
// enabling first — same organizing principle as Ubuntu's
// main/universe/restricted/multiverse.
const SUITE = "stable";
const COMPONENTS = ["main", "contrib", "non-free", "non-free-firmware"] as const;
type DebianComponent = (typeof COMPONENTS)[number];
const ARCH = "amd64";

function packagesUrl(component: DebianComponent): string {
  // .gz, not the .xz the archive defaults to — Node's built-in zlib can
  // gunzip without an extra dependency; deb.debian.org still publishes both.
  return `https://deb.debian.org/debian/dists/${SUITE}/${component}/binary-${ARCH}/Packages.gz`;
}

// Debtags facets that directly signal a game — the `game::*` facet itself
// (e.g. "game::strategy", "game::board"). The cross-cutting
// `use::gameplaying` tag is deliberately NOT included: it means "can be
// used for playing games" rather than "is a game", and it over-flags
// non-game tools. Verified live 2026-09-04: blender and wings3d — both in
// Debian's `graphics` section — carry `use::gameplaying` with no `game::`
// facet, and were mis-flagged as games by it. Real games still resolve via
// `game::*`, and games-section packages without a `game::*` facet are still
// caught by `looksLikeGamePackage`'s own Section signal downstream. Same
// positive-evidence-only discipline as Flathub/Snapcraft's
// `hasGameCategory` — absence is never treated as "confirmed not a game"
// downstream (see `SourcedPackage.hasGameCategory`'s doc comment).
const GAME_DEBTAG_PATTERN = /^game::/;

/** Whether a stanza's Debtags include a direct game signal. Pure — no I/O. */
export function hasGameDebtag(tags: string[]): boolean {
  return tags.some((tag) => GAME_DEBTAG_PATTERN.test(tag));
}

/**
 * Maps deb822 stanzas (already parsed by `_shared/deb822.ts`) to cache
 * rows. Pure — no I/O — so it's the part covered by tests.
 */
export function parsePackages(text: string, component: string): DebianCacheEntry[] {
  return parseDeb822Stanzas(text)
    .filter((stanza): stanza is typeof stanza & { fields: { Package: string } } =>
      Boolean(stanza.fields.Package),
    )
    .map(({ fields, values }) => ({
      name: fields.Package,
      description: fields.Description ?? "",
      version: fields.Version ?? "unknown",
      homepage: fields.Homepage || undefined,
      component,
      section: fields.Section || undefined,
      installedSizeBytes: debInstalledSizeBytes(fields),
      formal: debFormalSignals(fields),
      hasGameCategory: hasGameDebtag(parseDebtags(values.Tag)),
    }));
}

async function fetchComponent(component: DebianComponent): Promise<DebianCacheEntry[]> {
  const text = await fetchGunzippedText(packagesUrl(component), `Debian component "${component}"`);
  return parsePackages(text, component);
}

/**
 * Downloads Debian's Packages.gz for main + contrib + non-free +
 * non-free-firmware — the same repodata `apt` itself reads — and writes
 * the normalized entries to `cachePath` as NDJSON. See docs/sources.md.
 */
export async function fetchDebian(cachePath: string): Promise<number> {
  const entriesByComponent = await Promise.all(COMPONENTS.map(fetchComponent));
  const popularity = await fetchPopconScores();
  const entries = entriesByComponent
    .flat()
    .map((entry) => Object.assign(entry, { popularity: popularity.get(entry.name) }));

  writeNdjson(cachePath, entries);
  writeMetadata<DebianFetchMetadata>(cachePath, {
    source: "deb-debian",
    fetchedAt: new Date().toISOString(),
    url: COMPONENTS.map(packagesUrl).join(", "),
    entryCount: entries.length,
    suite: SUITE,
    component: COMPONENTS.join("+"),
    arch: ARCH,
  });

  return entries.length;
}
