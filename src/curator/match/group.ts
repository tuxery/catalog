import { unique } from "helpers4/array";
import { unorderedPairKey } from "helpers4/string";
import { createUnionFind, type UnionFind } from "helpers4/structure";
import type { SourcedPackage } from "../../sources";
import { MINIMAL_SUFFIX } from "../../sources/guix/normalize";
import { isGameStoreBuild } from "../../sources/lutris/normalize";
import { packageGithubRepos } from "../../sources/github-stars";
import { isPackagingRepo } from "../enrich/github-stars";
import { looksLikeGamePackage } from "../filter/rules";
import { BUILD_SUFFIX } from "../../sources/slackbuilds/normalize";
import { annotateMembers, dropInTargets, trackNames } from "./families";
import { homepageKey } from "./homepage";
import { packageKey, refKey, standaloneAppId } from "./keys";
import { normalizeName } from "./normalize";
import { loadMatchOverrides, type MatchOverrides } from "./overrides";
import {
  attachPublisherPages,
  chosenPageId,
  isPublisherPage,
  listedPackages,
} from "./publisher-pages";
import type { MatchApartEntry } from "./types";
import { describedAlike, describesTarget, isLocaleRest, isVariantRest } from "./variants";

export interface MatchedApp {
  /** This group's canonical id — see `buildAppId`'s doc comment for how it's picked. */
  id: string;
  packages: SourcedPackage[];
}

/**
 * Unions every package sharing the same `keyFn(pkg)` value to the first
 * one seen with that value — O(n), not O(n²): every tier below is an
 * exact-match lookup, no pairwise scoring anywhere. Skips (leaves
 * ungrouped by this tier) any pair whose union-find keys are
 * deny-listed; doesn't catch every transitive case (if A and B are
 * both, separately, unioned to C, a deny entry between A and B
 * specifically won't undo that indirect connection) — deny entries are
 * meant for clear, direct false positives, not as a general constraint
 * solver.
 */
function unionByExactKey(
  uf: UnionFind<string>,
  packages: SourcedPackage[],
  keyFn: (pkg: SourcedPackage) => string | undefined,
  denyPairs: Set<string>,
): void {
  // One representative per value, more only when a package's group can't
  // join the first one's (`TypedUnionFind`): Gentoo's Dolphin emulator
  // can't join KDE's Dolphin, but still meets the other Dolphin emulators.
  const representativesForValue = new Map<string, string[]>();

  for (const pkg of packages) {
    const value = keyFn(pkg);
    if (!value) continue;

    const pkgKey = packageKey(pkg);
    const representatives = representativesForValue.get(value);

    if (!representatives) {
      representativesForValue.set(value, [pkgKey]);
      continue;
    }

    // A denied pair is treated like an incompatible one: try the value's
    // next group, else start one — never leave the package unjoined while
    // a compatible group shares its key.
    const representative = representatives.find(
      (candidate) =>
        !denyPairs.has(unorderedPairKey(pkgKey, candidate)) &&
        (!("compatible" in uf) || (uf as TypedUnionFind).compatible(pkgKey, candidate)),
    );
    if (!representative) {
      representatives.push(pkgKey);
      continue;
    }
    uf.union(pkgKey, representative);
  }
}

// Tiers 1 and 2 (below) both union purely on one exact string (appId or
// normalized name respectively), with nothing else to disambiguate —
// safe for most names, but a short list of generic, desktop-environment-
// style app names turn out to be reused by multiple genuinely different,
// unrelated projects:
// - `calculator` — GNOME Calculator, KDE Kalk, ExpidusOS Calculator, and
//   elementary's own Calculator: four separate projects sharing one
//   display name.
// - `weather` — GNOME Weather and KDE KWeather (separate projects) plus
//   an unrelated AUR command-line weather-lookup utility.
// - `calendar` — GNOME Calendar, elementary's own Calendar, the classic
//   Unix `calendar` CLI utility, a Vim plugin, an XEmacs mode, and an
//   OCaml library — six unrelated things.
// - `contacts` / `camera` / `music` / `maps` — each pairs GNOME's own app
//   with elementary's separate, independently-built app of the same name
//   (not a rebrand — genuinely different codebases); `maps` also pulls
//   in an unrelated academic "MaRDI4NFDI/maps" research-data package.
// - `notes` — nuttyartist/notes vs. GNOME's own Notes (upstream name
//   Bijiben) — different projects sharing a generic display name.
// - `photos` — KDE's koko image gallery, elementary's own separate
//   Photos app, and an unrelated AUR "photos" package (a C++ interface
//   to PHOTOS, a particle-physics simulation library — nothing to do
//   with a photo gallery).
// - `portfolio` — a file manager (Portfolio) vs. Portfolio Performance
//   (an investment-tracking app) — unrelated software, not even the same
//   category of app.
// - `fuse` — the FUSE filesystem interface/reference implementation, the
//   Fuse ZX Spectrum emulator, and a Perl "Fuse" module — three unrelated
//   projects.
// - `clock` / `mail` — KDE kclock plus an unrelated AUR clock utility and
//   a Haskell time library; elementary's own Mail plus a Ruby email
//   library — same "generic name, multiple real but unrelated matches"
//   pattern (Gentoo's `acct-group`/`acct-user` system accounts also
//   surfaced here, now separately excluded via `filter/rules.ts`'s
//   `GENTOO_NOISE_CATEGORIES` before matching ever sees them).
//
// Blocked from both tiers: bare-appId sources (AUR/Fedora/Debian/...
// literally use the package name as appId), so the same collision is
// reachable there too, not just through normalized names.
//
// - `terminal` / `text editor` / `image viewer` / `video player` /
//   `document viewer` / `screenshot` — GNOME-style role names that distro
//   AppStream feeds and Snap display for unrelated apps (measured
//   2026-10-11: Ptyxis, GNOME Terminal and Pantheon Terminal; Loupe,
//   GPicView and Sugar's image viewer; Evince and Xreader; Showtime and
//   Kylin Video). They chained those into groups of 28 to 51 packages.
//   `terminal` was once left out because void + gentoo's "terminal" is
//   the same GNUstep project; that pair now needs a `match-force.json`
//   entry if it matters.
//
// - `zen` — Flathub's Zen Browser (`app.zen_browser.zen`) vs. an
//   unrelated AUR "zen" ("Reduce your stress with the C language...") —
//   found live investigating a user-reported false negative (Zen Browser
//   itself failing to merge across sources, see `config/match-force.json`):
//   the two projects were merging under this blocked
//   generic word, then the browser's own AUR packages (`zen-browser`,
//   `zen-browser-bin`, ...) were staying separate from it — a false
//   merge and a false split at the same time, from two different bugs.
// - `boxes` — Flathub's GNOME Boxes (`org.gnome.Boxes.desktop`, display
//   name "Boxes") vs. a real, unrelated ASCII-art text tool of the exact
//   same short name (boxes.thomasjensen.com, "textmode box- and comment
//   drawing filter") — verified live: every one of AUR/Fedora/Nixpkgs/
//   Gentoo/Debian/Ubuntu's own "boxes" package is that ASCII tool, none
//   of them GNOME Boxes (which every native distro instead packages as
//   "gnome-boxes", a different normalized name that never collided in
//   the first place). Found live investigating the compat-warnings
//   feature. Same as `zen`, this was a false merge and a false split at
//   once — GNOME Boxes' own Snap/native packages, all named
//   "gnome-boxes", were never part of this cluster and needed their own
//   `config/match-force.json` entry to reunify with Flathub's
//   "Boxes" once the false merge was cut loose.
// - `singularity` / `ace` / `bass` — found live investigating three
//   miscategorized "To Classify" entries surfaced while adding
//   Gentoo-Section-based category inference (`enrich/category-section.ts`):
//   the real HPC container platform (AUR/Fedora/Nixpkgs' "singularity-ce",
//   "singularity-git") merging with an unrelated real game Debian/Ubuntu/
//   Gentoo package as bare "singularity" (Debian/Ubuntu's own Section for
//   it is literally "games") — the "-git" suffix stripping this file's
//   own AUR/Gentoo variant-suffix handling applies made the collision
//   worse, not better, in this one case, normalizing "singularity-git"
//   straight into the unrelated game's own bare name. "ace" collides
//   Gentoo's own Perl ACE framework (`dev-perl` section) with an unrelated
//   Gentoo "games-board" package of the same short name; "bass" collides
//   an AUR/Arch macro assembler with an unrelated Gentoo "games-rpg"
//   package, also of the same short name.
const GENERIC_NAME_BLOCKLIST = new Set([
  "calculator",
  "weather",
  "calendar",
  "contacts",
  "camera",
  "music",
  "maps",
  "notes",
  "photos",
  "portfolio",
  "fuse",
  "clock",
  "mail",
  "zen",
  "boxes",
  "singularity",
  "ace",
  "bass",
  "terminal",
  "text editor",
  "image viewer",
  "video player",
  "document viewer",
  "screenshot",
]);

// Compared with normalized names, so normalized too: `normalizeName` drops
// spaces, and "text editor" as written never equalled any name's
// "texteditor" — the four multi-word entries above had no effect from
// 2026-10-11 until 2026-10-16, which let "Text Editor" chain gedit, GNOME
// Text Editor, deepin-editor and twig into one group.
const GENERIC_NAMES = new Set([...GENERIC_NAME_BLOCKLIST].map((name) => normalizeName(name)));

/**
 * Tier 1's key function — `pkg.appId`, except for `GENERIC_NAME_BLOCKLIST`
 * entries (checked via `normalizeName`, since the bare-package-name
 * sources that hit this tier — AUR, Arch, Fedora, Debian/Ubuntu family,
 * Snapcraft, Alpine, Void, Slackware, Solus, openSUSE, Gentoo, nixpkgs —
 * use the literal, unnormalized package name as `appId`) — same
 * protection Tier 2 already had: `unionByExactKey` on raw `appId` alone
 * had no defense against two of those sources packaging genuinely
 * unrelated software under one of these exact generic words, the same
 * class of collision the blocklist's own comment documents.
 */
function tier1Key(pkg: SourcedPackage): string | undefined {
  if (!pkg.appId) return undefined;
  return GENERIC_NAMES.has(normalizeName(pkg.appId)) ? undefined : pkg.appId;
}

// The blocklist above is curated, one incident at a time. The stores with
// editorial titles also say it themselves: when one store lists two
// different apps under the same name, that name doesn't identify a product
// — Flathub's three "Media Downloader" (com.markopejic.downloader,
// com.warlordsoftwares.media-downloader, io.github.mhogomchungu.media-
// downloader), the Snap Store's three "WhatsApp Desktop", two "Sticky
// Notes" on each. Matching on such a name chained unrelated apps into
// groups of up to 50 packages (2026-10-16: gedit with GNOME Text Editor
// and twig through "Text Editor", ytDownloader with a dozen others). Only
// these stores count: each of their app ids is one product, and their
// names are titles; distro package names follow their own conventions.
// Builds of one product (a track, a flavor, a pre-release) count once.
const TITLED_STORES = new Set<string>([
  "flatpak-flathub",
  "flatpak-appcenter",
  "snap-snapcraft",
  "appimage",
  "gog",
]);

/**
 * Every normalized name a titled store lists two different apps under —
 * see `TITLED_STORES`. Not a tier-2 key for those stores' own packages:
 * their title says nothing about which app they are. Distro packages keep
 * matching on it among themselves (`rsync` is several apps on the Snap
 * Store, still one across Debian, Fedora and Arch).
 */
export function storeGenericNames(packages: SourcedPackage[]): Set<string> {
  // Per store and name: the name, and the distinct app ids listed under it.
  const listings = new Map<string, { name: string; appIds: Set<string> }>();
  for (const pkg of packages) {
    if (!TITLED_STORES.has(pkg.source) || !pkg.appId || isBuildVariant(pkg)) continue;
    const name = normalizeName(pkg.name);
    if (!name) continue;
    const key = `${pkg.source}|${name}`;
    const listing = listings.get(key) ?? { name, appIds: new Set<string>() };
    listing.appIds.add(pkg.appId);
    listings.set(key, listing);
  }
  return new Set(
    [...listings.values()].filter((listing) => listing.appIds.size > 1).map(({ name }) => name),
  );
}

// AUR's own submission guidelines reserve these suffixes for an alternate
// build of the exact same software as the unsuffixed package — not a
// different project, unlike every other name collision this file guards
// against. Two conventions, same effect: `-git`/`-svn`/`-hg`/`-bzr`/`-cvs`
// mark a rolling-release snapshot build (verified live: 8,312 AUR
// name-pairs share a base name this way, e.g. `0xtools`/`0xtools-git`);
// `-bin` marks a prebuilt-binary build instead of building from source
// (verified live: 4,392 pairs, e.g. `zen-browser`/`zen-browser-bin` — the
// real bug report that prompted checking this one).
//
// A release-channel word (`-beta`/`-nightly`/`-alpha`/`-canary`/
// `-unstable`/`-preview`, optionally followed by one of the build-variant
// suffixes above, e.g. `-beta-bin`) is the same "alternate build of the
// same software" shape, just a different axis — verified live: 232 real
// AUR name-pairs share a base this way (e.g. `brave-origin-bin`/
// `brave-origin-beta-bin`/`brave-origin-nightly-bin`, the real bug report
// that prompted checking this one — beta/nightly weren't unioning with
// the stable build at all, staying permanent standalone duplicates while
// `-bin` alone already worked). Deliberately excludes `-dev`, despite
// reading like a channel word too — collides with Debian-style `-dev`
// headers packages, a real, different, well-established meaning.
//
// Gentoo has its own, independent version of this same "-bin" convention
// (its own ebuilds, not shared with AUR's) — a prebuilt-binary ebuild
// alongside a build-from-source one under the same base name, e.g.
// `www-client/firefox-bin` next to `www-client/firefox` (the real bug
// report that prompted checking this one: `firefox-bin` showing up as
// its own standalone "To Classify" entry instead of merging into the
// main Firefox app). Verified live against the real cache: 122 Gentoo
// package names end in `-bin`, 26 have an exact same-category non-`-bin`
// twin to merge with (the rest are standalone binary-only packages with
// no source-built twin, correctly left alone); the `-git`/`-cvs`/`-beta`
// conventions exist too, just far rarer (7/2/3 packages). Same regexes,
// same reasoning, just a second source added to the check below.
const CHANNEL_WORD_SUFFIX =
  /-(beta|nightly|alpha|canary|unstable|preview)(?:-(?:git|svn|hg|bzr|cvs|bin))?$/;
const VARIANT_SUFFIX = /-(git|svn|hg|bzr|cvs|bin)$/;
const SOURCES_WITH_VARIANT_SUFFIXES = new Set(["pacman-aur", "ebuild-gentoo"]);

// Two more single-source conventions of the same "alternate build of the
// same software" shape, checked against the real caches (2026-10-07): AUR's
// `-appimage` (a package that installs the project's upstream AppImage
// instead of building it: 427 names, 223 with an exact same-name twin once
// stripped, e.g. `goldendict-ng-appimage` / `goldendict-ng`), and nixpkgs'
// `-unwrapped` (the raw package a wrapper derivation is built from: 61 names,
// 57 with a twin, e.g. `firefoxpwa-unwrapped` / `firefoxpwa`).
const AUR_APPIMAGE_SUFFIX = /-appimage$/;
const NIX_UNWRAPPED_SUFFIX = /-unwrapped$/;
// Void's multilib convention: `<name>-32bit` is `<name>` built for i686.
// Measured 2026-10-09: 726 published apps were nothing but such a build,
// e.g. `3proxy-32bit`, `AppStream-32bit`.
const VOID_32BIT_SUFFIX = /-32bit$/;
// Homebrew's versioned formulae: `node@22` is an older line of `node`,
// kept installable next to it (152 of the formulae kept on 2026-11-15:
// node@22, openssl@3.0, python@3.12, mariadb@10.6...). Casks are matched
// on their display name, which carries no `@`.
const HOMEBREW_VERSION_SUFFIX = /@[^@]+$/;

/**
 * Strips AUR/Gentoo's own build-variant/channel-word suffix convention
 * (`-git`/`-bin`/`-beta-bin`/...) from a package's name, when that
 * source uses the convention at all — see `tier2Key`'s doc comment for
 * the full reasoning. Exported (not just inlined into `tier2Key`) so
 * anything comparing names *within* an already-formed group (e.g.
 * `enrich/data-confidence.ts`'s name-agreement signal) uses the exact
 * same equivalence the matcher itself used to justify grouping them —
 * without it, `jan`/`jan-bin`/`jan-git` (a real, correctly-merged case)
 * would read as a name conflict, which it isn't.
 */
export function stripVariantSuffix(pkg: Pick<SourcedPackage, "source" | "name">): string {
  if (pkg.source === "nix-nixpkgs") return pkg.name.replace(NIX_UNWRAPPED_SUFFIX, "");
  if (pkg.source === "xbps-void") return pkg.name.replace(VOID_32BIT_SUFFIX, "");
  if (pkg.source === "brew-homebrew") return pkg.name.replace(HOMEBREW_VERSION_SUFFIX, "");
  if (pkg.source === "slackbuilds") return pkg.name.replace(BUILD_SUFFIX, "");
  if (pkg.source === "guix") return pkg.name.replace(MINIMAL_SUFFIX, "");
  if (!SOURCES_WITH_VARIANT_SUFFIXES.has(pkg.source)) return pkg.name;
  const name = pkg.source === "pacman-aur" ? pkg.name.replace(AUR_APPIMAGE_SUFFIX, "") : pkg.name;
  return name.replace(CHANNEL_WORD_SUFFIX, "").replace(VARIANT_SUFFIX, "");
}

/**
 * Tier 2's key function — `normalizeName`, except:
 * - `GENERIC_NAME_BLOCKLIST` entries return `undefined` (skipped by
 *   `unionByExactKey`, same as a package with no name at all) so they
 *   never union on name alone.
 * - AUR/Gentoo packages ending in a channel word (`CHANNEL_WORD_SUFFIX`,
 *   optionally with a build-variant suffix after it) or a bare
 *   build-variant suffix (`VARIANT_SUFFIX`) are keyed on their
 *   suffix-stripped name instead (`stripVariantSuffix`), so e.g.
 *   `0xtools-git`, `zen-browser-bin`, `firefox-bin`, or
 *   `brave-origin-beta-bin` unions with
 *   `0xtools`/`zen-browser`/`firefox`/`brave-origin` (that source's own
 *   bare package, or any other source's) rather than staying a permanent
 *   duplicate.
 */
// AUR names a patched or re-packaged build as "<project>-<what's different>"
// (`pidgin-gnutls`, `firefox-vaapi`, `rssguard-nowebengine-git`), usually
// keeping the project's own description, sometimes with a parenthesised
// note appended. Name prefix alone is far too loose (`firefox-sync` is a
// tmpfs script, not Firefox), so a package unions with the project named
// by one of its hyphen-prefixes only when the two descriptions also agree:
// identical, or one is the start of the other (both at least 25 chars, so
// "A tool" can't qualify). Measured on the real caches (2026-10-07): 610
// single-package AUR entries match on identical descriptions, 1,059 more
// on the prefix form; hand-checked samples of both were almost all true
// variants (`bleachbit-cli`, `android-studio-system`, `firefox-pure`,
// `firefox-vaapi`).
const MIN_DESCRIPTION_LENGTH = 25;
const MIN_BASE_NAME_LENGTH = 3;

function normalizeDescription(text: string | undefined): string {
  return (text ?? "")
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function descriptionsAgree(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= MIN_DESCRIPTION_LENGTH && long.startsWith(short);
}

/** Tier 2c: AUR variants of a project, matched by name prefix + description. */
function unionDescribedVariants(
  uf: UnionFind<string>,
  packages: SourcedPackage[],
  denyPairs: Set<string>,
): void {
  const byName = new Map<string, SourcedPackage[]>();
  for (const pkg of packages) {
    const name = normalizeName(stripVariantSuffix(pkg));
    if (GENERIC_NAMES.has(name)) continue;
    const list = byName.get(name) ?? [];
    list.push(pkg);
    byName.set(name, list);
  }

  for (const pkg of packages) {
    // `gog-<title>` wrappers have their own tier, and sequels often reuse the
    // prequel's blurb (`gog-invented-saga-2-...` is not a variant of `gog-invented-saga`).
    if (pkg.source !== "pacman-aur" || pkg.name.startsWith("gog-")) continue;
    const description = normalizeDescription(pkg.description);
    if (description.length < MIN_DESCRIPTION_LENGTH) continue;

    const parts = stripVariantSuffix(pkg).toLowerCase().split("-");
    const pkgKey = packageKey(pkg);
    search: for (let cut = parts.length - 1; cut >= 1; cut -= 1) {
      // A fork or shim keeps the project's blurb as often as a build does
      // (goldendict-ng-appimage reuses goldendict's), so the name has to
      // say "build" too — and a shorter base only adds tokens to the rest.
      if (!isVariantRest(parts.slice(cut))) break;
      const base = normalizeName(parts.slice(0, cut).join("-"));
      if (base.length < MIN_BASE_NAME_LENGTH) break;
      for (const candidate of byName.get(base) ?? []) {
        if (candidate === pkg) continue;
        if (!descriptionsAgree(description, normalizeDescription(candidate.description))) continue;
        const candidateKey = packageKey(candidate);
        if (denyPairs.has(unorderedPairKey(pkgKey, candidateKey))) continue;
        uf.union(pkgKey, candidateKey);
        break search;
      }
    }
  }
}

/**
 * Tier 2b: AUR's `gog-<title>` wrappers (community packages around a GOG.com
 * installer, ~150 of them) against a game store's own listing of the same
 * title: the `gog` source's, and Lutris's, which lists the same games with
 * their GOG installers. Scoped to exactly those sources: a blanket "strip a
 * vendor prefix" rule would be far too broad, but a `gog-` AUR package that
 * normalizes onto a game title in one of them is that game by construction,
 * and no other source is keyed here, so nothing else can collide with it.
 */
function gogWrapperKey(pkg: SourcedPackage): string | undefined {
  if (pkg.source === "gog" || pkg.source === "lutris") return normalizeName(pkg.name);
  if (pkg.source === "pacman-aur" && pkg.name.startsWith("gog-")) {
    return normalizeName(stripVariantSuffix({ ...pkg, name: pkg.name.slice("gog-".length) }));
  }
  return undefined;
}

/**
 * Tier 2d: AUR/Arch drop-in builds — a package declaring `provides` and
 * `conflicts` on X, named `X-<build difference>` (see `dropInTargets`),
 * unions with X itself on either repo, when its description is about X
 * too (`describesTarget`). Measured 2026-10-08: 3,223 such
 * packages beyond the plain `-git`/`-bin` ones tier 2 already folds, e.g.
 * `firefox-globalmenu`, `firefox-vrr`, `7zip-zstd`, `alacritty-sixel-git`.
 */
function unionDropInBuilds(
  uf: UnionFind<string>,
  packages: SourcedPackage[],
  denyPairs: Set<string>,
): void {
  const pacmanByName = new Map<string, SourcedPackage[]>();
  for (const pkg of packages) {
    if (pkg.source !== "pacman-aur" && pkg.source !== "pacman-arch") continue;
    const list = pacmanByName.get(pkg.name) ?? [];
    list.push(pkg);
    pacmanByName.set(pkg.name, list);
  }

  for (const pkg of packages) {
    if (pkg.source !== "pacman-aur" && pkg.source !== "pacman-arch") continue;
    const pkgKey = packageKey(pkg);
    for (const target of dropInTargets(pkg, stripVariantSuffix(pkg))) {
      for (const candidate of pacmanByName.get(target) ?? []) {
        if (!describesTarget(pkg.description, target, candidate.description)) continue;
        const candidateKey = packageKey(candidate);
        if (denyPairs.has(unorderedPairKey(pkgKey, candidateKey))) continue;
        uf.union(pkgKey, candidateKey);
      }
    }
  }
}

/**
 * Tier 2e: AUR packages named `<project>-<language code>...` (after their
 * `-bin`/`-git`/... build suffix) are that project built for other
 * languages — Betterbird ships `betterbird-de-bin`, `-fr-bin`, `-ja-bin`,
 * ... (8 standalone cards, measured 2026-10-09). Only a series of at least
 * two such packages for the same project counts: a lone two-letter
 * suffix is far more often something else (`emulationstation-de`, the
 * Desktop Edition fork; `hyperledger-fabric-ca`, its certificate
 * authority), and a short project name pairs up by chance (`git-it`, a
 * Git tutorial, and `git-sv`, a versioning tool) — so the series' members
 * must also describe themselves alike. Unions with the project's own
 * packages (any source) when one is named exactly `<project>`.
 */
const MIN_LOCALE_BASE_LENGTH = 4;

function unionLocaleBuilds(
  uf: UnionFind<string>,
  packages: SourcedPackage[],
  denyPairs: Set<string>,
): void {
  const byName = new Map<string, SourcedPackage>();
  for (const pkg of packages) {
    const name = normalizeName(stripVariantSuffix(pkg));
    if (!GENERIC_NAMES.has(name) && !byName.has(name)) byName.set(name, pkg);
  }

  const seriesByBase = new Map<string, SourcedPackage[]>();
  for (const pkg of packages) {
    if (pkg.source !== "pacman-aur") continue;
    const parts = stripVariantSuffix(pkg).toLowerCase().split("-");
    for (let cut = parts.length - 1; cut >= 1; cut--) {
      if (!isLocaleRest(parts.slice(cut))) break;
      const base = normalizeName(parts.slice(0, cut).join("-"));
      if (base.length < MIN_LOCALE_BASE_LENGTH || !byName.has(base)) continue;
      seriesByBase.set(base, [...(seriesByBase.get(base) ?? []), pkg]);
      break;
    }
  }

  for (const [base, candidates] of seriesByBase) {
    // Builds of one project describe themselves alike; `linux-id` (a FIDO
    // token) and `linux-sk` (a kernel) only share a name shape.
    const series = candidates.filter((pkg) =>
      candidates.some(
        (other) =>
          other !== pkg && describedAlike(pkg.description, other.description, base.split("-")),
      ),
    );
    // Languages, not packages: `trilium-cn` and `trilium-cn-bin` are one.
    const languages = new Set(series.map((pkg) => stripVariantSuffix(pkg).toLowerCase()));
    if (languages.size < 2) continue;
    const target = byName.get(base);
    if (!target) continue;
    const targetKey = packageKey(target);
    for (const pkg of series) {
      const pkgKey = packageKey(pkg);
      if (pkgKey !== targetKey && !denyPairs.has(unorderedPairKey(pkgKey, targetKey))) {
        uf.union(pkgKey, targetKey);
      }
    }
  }
}

// A project homepage carried by more packages than this is a portal or an
// umbrella page (a whole desktop's, a language's package index), where a
// shared name proves nothing.
const MAX_PACKAGES_PER_HOMEPAGE = 40;

/** The names a package can be known by: its own (build suffix stripped) and, for a store id, the id's last segment (`com.openwall.John` -> `john`). */
function nameStems(pkg: SourcedPackage): string[] {
  const stems = [normalizeName(stripVariantSuffix(pkg))];
  if (
    (pkg.source === "flatpak-flathub" ||
      pkg.source === "flatpak-appcenter" ||
      pkg.source === "appimage") &&
    pkg.appId
  ) {
    stems.push(normalizeName(pkg.appId.split(/[./]/).at(-1) ?? ""));
  }
  return unique(stems).filter((stem) => stem.length >= 3 && !GENERIC_NAMES.has(stem));
}

/**
 * Tier 2f: packages pointing at the same project homepage
 * (`homepageKey`: `openwall.com/john`, `github.com/owner/repo`) under the
 * same normalized name — Flathub's reverse-DNS id or display name never
 * meets the distributions' package names otherwise. Exact names only:
 * stripping words like `-desktop` or `-client` also matched different
 * products of one project (`atuin`, a CLI, and Atuin Desktop). Measured
 * 2026-10-09: 472 matches joining 969 groups (RMG, John the Ripper,
 * Surfshark, Galaxy Buds Client, Apache Directory Studio, ...).
 */
function unionSameProjectHomepage(
  uf: UnionFind<string>,
  packages: SourcedPackage[],
  denyPairs: Set<string>,
): void {
  const keyOf = new Map<SourcedPackage, string>();
  const packagesPerKey = new Map<string, number>();
  for (const pkg of packages) {
    const key = homepageKey(pkg.homepage);
    if (!key) continue;
    keyOf.set(pkg, key);
    packagesPerKey.set(key, (packagesPerKey.get(key) ?? 0) + 1);
  }

  const firstByStem = new Map<string, SourcedPackage>();
  for (const [pkg, key] of keyOf) {
    if ((packagesPerKey.get(key) ?? 0) > MAX_PACKAGES_PER_HOMEPAGE) continue;
    for (const stem of nameStems(pkg)) {
      const bucket = `${key}|${stem}`;
      const first = firstByStem.get(bucket);
      if (!first) {
        firstByStem.set(bucket, pkg);
        continue;
      }
      const pkgKey = packageKey(pkg);
      const firstKey = packageKey(first);
      if (!denyPairs.has(unorderedPairKey(pkgKey, firstKey))) uf.union(firstKey, pkgKey);
    }
  }
}

/** GitHub's current `owner/repo` for a former one, both lowercased — see `GithubStarsCacheEntry.canonical`. */
export type CanonicalRepos = ReadonlyMap<string, string>;

/** The GitHub repositories a package says its app is developed in, under their current name, a store's packaging repositories left out. */
function claimedRepos(pkg: SourcedPackage, canonical: CanonicalRepos): string[] {
  const repos = packageGithubRepos(pkg);
  if ((pkg.source === "appimage" || pkg.source === "github-releases") && pkg.appId) {
    repos.push(pkg.appId.toLowerCase());
  }
  return unique(repos.map((repo) => canonical.get(repo) ?? repo)).filter(
    (repo) => !isPackagingRepo(repo),
  );
}

const MIN_OWNER_LENGTH = 4;

/** Whether two names are one, or one with something added (`xdm`, `xdman`), once normalized. */
function namesOverlap(a: string, b: string): boolean {
  const [short = "", long = ""] = [normalizeName(a), normalizeName(b)].toSorted(
    (x, y) => x.length - y.length,
  );
  return short.length >= MIN_BASE_NAME_LENGTH && long.includes(short);
}

/** The words of a repository's own name, which say nothing when a description repeats them. */
function repoWords(repo: string): string[] {
  const name = repo.split("/")[1] ?? "";
  return [name, ...name.split(/[^a-z\d]+/)];
}

/**
 * Whether a group sharing a GitHub repository's name is about that
 * repository though none of its packages points to it: they point to no
 * repository at all, with a description about the same thing or a
 * homepage named after the owner (`sparrowwallet/sparrow`,
 * sparrowwallet.com); or to another one with the same description.
 */
function isAboutRepo(
  pkg: SourcedPackage,
  group: readonly SourcedPackage[],
  canonical: CanonicalRepos,
): boolean {
  const repo = (pkg.appId ?? "").toLowerCase();
  const description = normalizeDescription(pkg.description);
  if (group.some((member) => claimedRepos(member, canonical).length > 0)) {
    return (
      description.length >= MIN_DESCRIPTION_LENGTH &&
      group.some((member) =>
        descriptionsAgree(description, normalizeDescription(member.description)),
      )
    );
  }
  const owner = normalizeName(repo.split("/")[0] ?? "");
  return group.some(
    (member) =>
      describedAlike(pkg.description, member.description, repoWords(repo)) ||
      (owner.length >= MIN_OWNER_LENGTH && normalizeName(member.homepage ?? "").includes(owner)),
  );
}

function add(map: Map<string, SourcedPackage[]>, key: string, pkg: SourcedPackage): void {
  const list = map.get(key);
  if (list) list.push(pkg);
  else map.set(key, [pkg]);
}

/**
 * Tier 2g: GitHub repositories, after everything else and never on their
 * name alone. Anyone can name a repository `code`, `wayland` or `crystal`:
 * joined on the bare name like a distribution's package, about 100 of the
 * 2,024 repositories that met an existing app on 2026-12-29 were another
 * project (modrinth/code in VS Code, FerroxLabs/wayland in Wayland,
 * stravu/crystal in the Crystal language). A repository joins, in order:
 *
 * 1. the only group whose packages point to it, whatever its name there
 *    (hydralauncher/hydra and AUR's hydra-launcher), when the names overlap
 *    or the descriptions are alike: a package can also be a side tool of
 *    the repository it links to;
 * 2. a group of that name with some evidence it is the same project
 *    (`isAboutRepo`).
 */
function unionGithubRepos(
  uf: UnionFind<string>,
  packages: SourcedPackage[],
  generic: ReadonlySet<string>,
  denyPairs: Set<string>,
  canonical: CanonicalRepos,
): void {
  const repos = packages.filter((pkg) => pkg.source === "github-releases");
  if (repos.length === 0) return;
  const names = new Set(repos.map((pkg) => normalizeName(pkg.name)));
  const ids = new Set(repos.map((pkg) => (pkg.appId ?? "").toLowerCase()));

  const named = new Map<string, SourcedPackage[]>();
  const claiming = new Map<string, SourcedPackage[]>();
  const members = new Map<string, SourcedPackage[]>();
  for (const pkg of packages) {
    add(members, uf.find(packageKey(pkg)), pkg);
    const name = normalizeName(stripVariantSuffix(pkg));
    if (names.has(name)) add(named, name, pkg);
    if (pkg.source === "github-releases") continue;
    for (const repo of claimedRepos(pkg, canonical)) if (ids.has(repo)) add(claiming, repo, pkg);
  }

  for (const pkg of repos) {
    const pkgKey = packageKey(pkg);
    const own = uf.find(pkgKey);
    // Already with its app, through its homepage (tier 2f).
    if ((members.get(own) ?? []).some((member) => member.source !== "github-releases")) continue;
    const allowed = (other: SourcedPackage) =>
      !denyPairs.has(unorderedPairKey(pkgKey, packageKey(other)));

    const repo = (pkg.appId ?? "").toLowerCase();
    const claimers = claiming.get(repo) ?? [];
    const claimer = claimers.find(
      (member) =>
        allowed(member) &&
        (namesOverlap(pkg.name, member.name) ||
          describedAlike(pkg.description, member.description, repoWords(repo))),
    );
    if (claimer && new Set(claimers.map((member) => uf.find(packageKey(member)))).size === 1) {
      uf.union(packageKey(claimer), pkgKey);
      continue;
    }

    const name = normalizeName(pkg.name);
    if (GENERIC_NAMES.has(name) || generic.has(name)) continue;
    const target = (named.get(name) ?? []).find((member) => {
      const root = uf.find(packageKey(member));
      if (member === pkg || root === own || !allowed(member)) return false;
      const group = members.get(root) ?? [];
      return (
        group.some((other) => claimedRepos(other, canonical).includes(repo)) ||
        isAboutRepo(pkg, group, canonical)
      );
    });
    if (target) uf.union(packageKey(target), pkgKey);
  }
}

/**
 * Tier 0b: curated tracks (`config/match-tracks.json`) — every package
 * whose build-suffix-stripped name is one of a track's names joins the
 * product's group, on any source.
 */
function unionCuratedTracks(
  uf: UnionFind<string>,
  packages: SourcedPackage[],
  tracks: NonNullable<MatchOverrides["tracks"]>,
): void {
  const productByTrackName = new Map<string, string>();
  for (const entry of tracks) {
    for (const name of entry.names) productByTrackName.set(name.toLowerCase(), entry.product);
  }
  const anchorByProduct = new Map<string, string>();
  for (const pkg of packages) {
    const name = stripVariantSuffix(pkg).toLowerCase();
    if (tracks.some((entry) => entry.product === name) && !anchorByProduct.has(name)) {
      anchorByProduct.set(name, packageKey(pkg));
    }
  }
  for (const pkg of packages) {
    const product = productByTrackName.get(stripVariantSuffix(pkg).toLowerCase());
    const anchor = product ? anchorByProduct.get(product) : undefined;
    if (anchor) uf.union(anchor, packageKey(pkg));
  }
}

/**
 * Tier 1b's key — the AppStream component id, without the legacy
 * `.desktop` suffix some feeds still carry (`org.gnome.Boxes.desktop`).
 * Reverse-DNS and chosen upstream, so unlike a display name it doesn't
 * collide between unrelated apps: Flathub's `org.gnome.Calendar` ("Calendar")
 * and Arch's `gnome-calendar` meet here, where tier 2 can't — "Calendar" is
 * far too generic a name to merge on. Measured 2026-10-09: see the PR.
 */
function appstreamKey(pkg: SourcedPackage): string | undefined {
  return pkg.appstreamId?.replace(/\.desktop$/, "");
}

/**
 * Package keys described by more than one AppStream component: a
 * distribution package can ship several apps (`hugin` and its two tools,
 * `crispy-doom` with Doom, Heretic and Hexen — 15 to 107 such packages
 * per distribution feed, measured 2026-10-09). All its components share
 * the package's own union-find node, so keying them on their AppStream
 * ids would merge every one of those apps' Flathub listings together;
 * tier 1b leaves them out.
 */
function packagesWithSeveralAppstreamIds(packages: SourcedPackage[]): Set<string> {
  const idsByKey = new Map<string, Set<string>>();
  for (const pkg of packages) {
    const id = appstreamKey(pkg);
    if (!id) continue;
    const key = packageKey(pkg);
    const ids = idsByKey.get(key) ?? new Set<string>();
    ids.add(id);
    idsByKey.set(key, ids);
  }
  return new Set([...idsByKey].filter(([, ids]) => ids.size > 1).map(([key]) => key));
}

/**
 * Which side of the app/game divide a package's own upstream metadata puts
 * it on, when it says so unambiguously — `undefined` for most packages.
 * Exact-name matching joins homonyms across that divide (KDE's Dolphin and
 * Gentoo's Dolphin emulator, GNOME Web's `epiphany` and Debian's Boulder
 * Dash clone, the Tesseract OCR engine and the Tesseract shooter), and
 * those two sides contradicting each other is the tell. Kept narrow on
 * purpose, since tools around games carry game sections too:
 *
 * - game: a GOG.com listing; a Lutris record with an IGDB genre or bought
 *   on a games-only storefront (Lutris' Discord or TeamSpeak installers are
 *   neither); a Gentoo `games-*` category
 *   other than emulators, utilities, servers, engines and toys; an AppStream
 *   or Flathub component in a game genre (`ArcadeGame`, `RolePlaying`, ...)
 *   or in `Game` alone. `Game` next to `Utility` is a tool around games
 *   (AntiMicroX): neither side. Debian's `games` section is left out: it
 *   also holds toys and launchers, and counting it split real products
 *   (wxLauncher, Granule, Flare) more than it fixed (measured 2026-10-11).
 * - app: an AppStream or Flathub component not flagged as a game, whose
 *   categories carry nothing game-, emulator-, education- or
 *   simulation-like (educational games often only say `Education`, Speed
 *   Dreams only `Simulation`).
 */
type TypeSide = "app" | "game";

const APPSTREAM_TYPED_SOURCES = /^(flatpak-flathub|flatpak-appcenter|.+-appstream)$/;
const GENTOO_NOT_A_GAME = new Set([
  "games-emulation",
  "games-util",
  "games-server",
  "games-engines",
  "games-misc",
]);
// AppStream's game genres (freedesktop menu spec), `Game` itself excluded.
const GAME_GENRE = /^(?!Game$).+Game$|^RolePlaying$|^Shooter$/;
// Toolkit and desktop tags say nothing about what the app is.
const TOOLKIT_CATEGORY = /^(Qt|GTK|KDE|GNOME|COSMIC|Java|Motif|X-.+)$/;
// Categories a game can carry without `Game` (educational games, Speed
// Dreams' lone "Simulation"), and emulators: never evidence of an app.
const NEUTRAL_CATEGORY = /game|^(Emulator|Education|Amusement|Simulation|Sports)$/i;

function appstreamSide(pkg: SourcedPackage): TypeSide | undefined {
  const categories = (pkg.categories ?? []).filter((category) => !TOOLKIT_CATEGORY.test(category));
  if (categories.length === 0 || categories.includes("Emulator")) return undefined;
  if (categories.some((category) => GAME_GENRE.test(category))) return "game";
  if (categories.every((category) => category === "Game")) return "game";
  if (pkg.hasGameCategory) return undefined;
  return categories.some((category) => NEUTRAL_CATEGORY.test(category)) ? undefined : "app";
}

function typeSide(pkg: SourcedPackage): TypeSide | undefined {
  if (pkg.source === "gog") return "game";
  if (pkg.source === "lutris") {
    const genre = (pkg.categories ?? []).length > 0;
    return genre || isGameStoreBuild(pkg.flavors?.[0], pkg.appId ?? "") ? "game" : undefined;
  }
  if (pkg.source === "ebuild-gentoo") {
    const section = pkg.section ?? "";
    return section.startsWith("games-") && !GENTOO_NOT_A_GAME.has(section) ? "game" : undefined;
  }
  // A menu entry under `Game`, tools for games left out (see its normalize.ts).
  if (pkg.source === "slackbuilds") return pkg.hasGameCategory ? "game" : undefined;
  if (pkg.source === "snap-snapcraft") {
    // Snapcraft has no game genres (games only carry `hasGameCategory`), so
    // its categories only ever say "app".
    return appstreamSide(pkg) === "app" ? "app" : undefined;
  }
  return APPSTREAM_TYPED_SOURCES.test(pkg.source) ? appstreamSide(pkg) : undefined;
}

/** The label a contradicting one would clash with ("type:app" ↔ "type:game", "apart:3:a" ↔ "apart:3:b"). */
function opposite(label: string): string {
  if (label === "type:app") return "type:game";
  if (label === "type:game") return "type:app";
  return `${label.slice(0, -1)}${label.endsWith(":a") ? "b" : "a"}`;
}

/** A union-find whose `union` refuses to join groups `guardUnions` keeps apart. */
interface TypedUnionFind extends UnionFind<string> {
  /** Whether `a` and `b`'s groups may merge. */
  compatible(a: string, b: string): boolean;
}

/**
 * Wraps `uf` so that every later union keeps apart what must not meet:
 * the app/game divide (`typeSide`), and the curated homonyms of
 * `config/match-apart.json`. The matching tiers key on bare names and
 * package names, and two groups carrying contradicting labels must be
 * homonyms, whatever tier found them. Curated force-merges (tier 0) run
 * before this and stay free to join anything.
 */
function guardUnions(
  uf: UnionFind<string>,
  packages: SourcedPackage[],
  apart: readonly MatchApartEntry[],
): TypedUnionFind {
  // Labels per package key: "type:app", "type:game", "apart:<entry>:a|b".
  const curated = new Map<string, string[]>();
  apart.forEach((entry, index) => {
    for (const [side, refs] of [
      ["a", entry.a],
      ["b", entry.b],
    ] as const) {
      for (const ref of refs) {
        const key = refKey(ref);
        curated.set(key, [...(curated.get(key) ?? []), `apart:${index}:${side}`]);
      }
    }
  });
  const labels = new Map<string, Set<string>>();
  const labelsOf = (key: string): Set<string> => labels.get(uf.find(key)) ?? new Set();
  for (const pkg of packages) {
    const key = packageKey(pkg);
    const side = typeSide(pkg);
    const own = [...(side ? [`type:${side}`] : []), ...(curated.get(key) ?? [])];
    if (own.length > 0) labels.set(uf.find(key), new Set([...labelsOf(key), ...own]));
  }
  const merged = (a: string, b: string) => new Set([...labelsOf(a), ...labelsOf(b)]);
  // Only a clash *between* the two groups counts: a group a curated
  // force-merge built across the divide (INSTEAD's Snap says app, its
  // AppStream entry says game) can still take in more of its packages.
  const compatible = (a: string, b: string): boolean => {
    const ours = labelsOf(a);
    const theirs = labelsOf(b);
    for (const label of ours) {
      const other = opposite(label);
      // Already on both sides of that divide: nothing new to protect.
      if (ours.has(other) || theirs.has(label)) continue;
      if (theirs.has(other)) return false;
    }
    return true;
  };
  return {
    ...uf,
    compatible,
    union: (a, b) => {
      if (!compatible(a, b)) return;
      const both = merged(a, b);
      uf.union(a, b);
      labels.set(uf.find(a), both);
    },
  };
}

/** A store-generic name together with the package's project homepage, for the pass after tier 2. */
function genericNameHomepageKey(
  pkg: SourcedPackage,
  generic: ReadonlySet<string>,
): string | undefined {
  const normalized = normalizeName(stripVariantSuffix(pkg));
  if (!generic.has(normalized) || GENERIC_NAMES.has(normalized)) return undefined;
  const homepage = homepageKey(pkg.homepage);
  return homepage ? `${normalized}|${homepage}` : undefined;
}

// What a package's own description says when it is a game: the word, a genre,
// or the store its files come from. Not "game saves" (Hoard, a backup tool).
const GAME_WORDS =
  /\b(video ?games?|games?(?! sav)|fangame|gog|humble|\w*rpg|mmo|fps|rts|rogue-?li[kt]e|role[- ]playing|shooter|platformer|puzzler?|sudoku|arcade|adventure|visual novel|beat [’']em up|minecraft)\b/i;

/**
 * Whether anything about `pkg` says it is the game called `title`: its store
 * or repository's section, its description, or that title in it when it has
 * several words ("Quake 4 Engine", where one word would prove nothing).
 */
function looksLikeGame(pkg: SourcedPackage, title: string): boolean {
  return (
    pkg.hasGameCategory === true ||
    typeSide(pkg) === "game" ||
    looksLikeGamePackage(pkg.source, pkg.section, pkg.name) ||
    GAME_WORDS.test(pkg.description) ||
    (/\S\s+\S/.test(title.trim()) && normalizeName(pkg.description).includes(normalizeName(title)))
  );
}

/**
 * The names Lutris gives a game that no other package of that name backs.
 * A game's title is often an everyday word, and so is a tool's name: joined
 * on it alone, 34 of the 379 pages Lutris shared with another source on
 * 2026-12-29 were two products (SOMA, a horror game, a CAD tool and a radio
 * player; Volt, a game and an API client). A Lutris game keeps its
 * own page unless one package of that name `looksLikeGame`; its installers
 * still join each other. The names some other package backs join as before:
 * when an unrelated one shares them too (NightSky the game, nightsky the
 * star renderer), it takes a `match-apart.json` entry.
 */
export function lutrisOnlyNames(packages: readonly SourcedPackage[]): Set<string> {
  const games = new Map(
    packages
      .filter((pkg) => pkg.source === "lutris" && typeSide(pkg) === "game")
      .map((pkg) => [normalizeName(pkg.name), pkg.name]),
  );
  const backed = new Set<string>();
  for (const pkg of packages) {
    if (pkg.source === "lutris") continue;
    const name = normalizeName(stripVariantSuffix(pkg));
    const title = games.get(name);
    if (title !== undefined && !backed.has(name) && looksLikeGame(pkg, title)) backed.add(name);
  }
  return new Set([...games.keys()].filter((name) => !backed.has(name)));
}

function tier2Key(
  pkg: SourcedPackage,
  generic: ReadonlySet<string>,
  lutrisOnly: ReadonlySet<string>,
): string | undefined {
  const normalized = normalizeName(stripVariantSuffix(pkg));
  if (GENERIC_NAMES.has(normalized)) return undefined;
  if (pkg.source === "lutris" && lutrisOnly.has(normalized)) return `lutris:${normalized}`;
  // A repository's name alone proves nothing: tier 2g asks for more.
  if (pkg.source === "github-releases") return undefined;
  return TITLED_STORES.has(pkg.source) && generic.has(normalized) ? undefined : normalized;
}

// How a package is shipped rather than what was built: AUR's `-bin`/
// `-appimage`, nixpkgs' `-unwrapped`. An AUR `-bin` package often is the
// only package of an app and has named its group for a long time.
const PACKAGING_FLAVORS = new Set(["bin", "appimage", "unwrapped"]);

/**
 * Whether a package is a build of its product rather than the product
 * itself: a track or a build-difference flavor (`thunar-extended`,
 * `pulseaudio-dummy`, `firefox-esr`). Risk and packaging flavors don't
 * count — a snap published on `edge`
 * or AUR's `-git`/`-bin` package is still the product's own listing, and
 * has named groups that way since long before tracks and flavors existed.
 */
export function isBuildVariant(pkg: SourcedPackage): boolean {
  return (
    Boolean(pkg.track) || Boolean(pkg.flavors?.some((flavor) => !PACKAGING_FLAVORS.has(flavor)))
  );
}

/** The package whose id names a tier's group — see `buildAppId`. */
function pickNaming(candidates: SourcedPackage[], idOf: (pkg: SourcedPackage) => string) {
  const plain = candidates.filter((pkg) => !isBuildVariant(pkg));
  const pool = plain.length > 0 ? plain : candidates;
  // `com.vscodium.codium` over `com.vscodium.codium-insiders`: an id
  // another candidate's id extends names the product, not a build of it.
  return (
    pool.find((pkg) =>
      pool.some(
        (other) =>
          other !== pkg &&
          /^[-._]/.test(idOf(other).slice(idOf(pkg).length)) &&
          idOf(other).startsWith(idOf(pkg)),
      ),
    ) ?? pool[0]
  );
}

/**
 * Picks a group's canonical id from its member packages — prefers
 * whichever naming convention is already globally unique on its own,
 * so most apps don't need an invented `source:` prefix at all:
 *
 * 1. Snap — Snapcraft enforces store-wide unique names at publish time
 *    (verified live against the full 202,983-app catalog: 0
 *    collisions across every snap-snapcraft package, and 0 collisions
 *    against every Flatpak id too). Preferred first over Flatpak
 *    despite Flatpak's reverse-DNS id being the more "correct" Linux-
 *    desktop convention (D-Bus/AppStream/GSettings all use it) — the
 *    515 apps carrying both are disproportionately the best-known,
 *    most-shared ones (an app on both major stores is usually a
 *    mature, popular one), so this is exactly where a short id
 *    (`firefox`) over a dotted one (`org.mozilla.firefox`) matters
 *    most for UX, sharing, and SEO (shorter URLs, no special
 *    characters to percent-encode in search-result snippets).
 * 2. Flatpak — reverse-DNS appId, unique by domain-ownership
 *    convention (verified live: 0 collisions). `flatpak-flathub`
 *    preferred over `flatpak-appcenter` when a group somehow carries
 *    both with *different* appIds (verified live: 35 real cases, e.g.
 *    a renamed or independently-submitted app) — same ranking
 *    `SOURCE_PRIORITY` (enrich/index.ts) already gives flathub over
 *    appcenter for display data, kept consistent here even though the
 *    id and the display-data representative are picked independently
 *    and can differ.
 * 3. Everything else — `source:appId` (or `source:name` with no
 *    appId), the only tier that isn't globally unique on its own, so
 *    it needs the source prefix. Any `/` already in the appId itself
 *    (GitHub Releases/AppImage's `owner/repo`, Gentoo's
 *    `category/name`) is normalized to `:` too, rather than mixing
 *    two separator characters in one id — verified live that `:`
 *    never occurs naturally in any real appId/name anywhere in the
 *    catalog, so it's safe to reuse as the one and only separator.
 *
 * `members` is in the same order `groupPackages` encountered them, so
 * the tier-3 fallback keeps the previous "first package that formed
 * the group" behavior — the only difference from before is that it's
 * now explicitly the *last* resort instead of always winning.
 */
function buildAppId(members: SourcedPackage[], taken: ReadonlySet<string> = new Set()): string {
  for (const source of ["snap-snapcraft", "flatpak-flathub", "flatpak-appcenter"]) {
    const naming = pickNaming(
      members.filter((pkg) => pkg.source === source && (pkg.appId ?? pkg.name)),
      standaloneAppId,
    );
    if (naming) return freeAppId(naming, taken);
  }

  const first = members.find((pkg) => !isBuildVariant(pkg)) ?? members[0];
  if (!first) throw new Error("buildAppId: a group had no member packages");
  return freeAppId(first, taken);
}

/**
 * `pkg`'s `standaloneAppId`, unless a publisher page asked for that very
 * id (`taken`): the page keeps it and this group takes the long
 * `source:appId` form. Only a snap's bare name can meet one — a chosen id
 * has no `:` and no `.` (`PAGE_ID_PATTERN`).
 */
function freeAppId(pkg: SourcedPackage, taken: ReadonlySet<string>): string {
  const id = standaloneAppId(pkg);
  return taken.has(id) ? packageKey(pkg).replaceAll("/", ":") : id;
}

/**
 * Groups packages from possibly different sources into unified apps.
 * Three tiers, cheapest first:
 *
 * 0. Manual overrides (`config/match-force.json`) — forced,
 *    ignoring deny (explicit human intent beats everything).
 * 1. Exact `appId` match — e.g. Snapcraft/Debian/AUR/Arch/Fedora all use
 *    the bare package name as appId, so "firefox" unions across all of
 *    them for free. Skips `GENERIC_NAME_BLOCKLIST` entries (via
 *    `tier1Key`) — see its comment for why bare-appId sources need the
 *    same protection Tier 2 has.
 * 2. Exact normalized-name match — bridges sources with human-readable
 *    names (Flathub's "Firefox", AppImage's "GIMP") to the appId-based
 *    groups above. Skips `GENERIC_NAME_BLOCKLIST` entries — see its
 *    comment for the real cross-source false-merges that motivated it.
 *    Also folds AUR's `-git`/`-svn`/`-hg`/`-bzr`/`-cvs`/`-bin` build-variant
 *    packaging convention into the same key as its unsuffixed twin — see
 *    `tier2Key`'s comment.
 *
 * No fuzzy/scored tier: with `score.ts`'s current weights (name 0.5,
 * appId 0.35, icon 0.15) and a 0.75 threshold, any pair reaching
 * threshold necessarily has an exact appId or exact name match — the
 * best a pair WITHOUT either can score is 0.5 (near-1 name similarity)
 * + 0.15 (icon match) = 0.65, always under threshold. So a scored tier
 * on top of tiers 1-2 could never fire a match tiers 1-2 didn't already
 * find — this was just as true of the single-tier scan this replaced,
 * it only became obvious once the tiers were split apart. `scoreMatch`
 * stays exported from this package for when weights/threshold get
 * revisited (tracked on the Tuxery GitHub Project), just not wired in
 * here until then.
 */
export function groupPackages(
  allPackages: SourcedPackage[],
  overrides: MatchOverrides = loadMatchOverrides(),
  canonicalRepos: CanonicalRepos = new Map(),
): MatchedApp[] {
  // Publisher pages stay out of every tier: they join a group by the
  // packages they name, once the groups are made (`attachPublisherPages`).
  const pages = allPackages.filter(isPublisherPage);
  const packages =
    pages.length > 0 ? allPackages.filter((pkg) => !isPublisherPage(pkg)) : allPackages;
  const uf = createUnionFind<string>();
  for (const pkg of packages) uf.find(packageKey(pkg));

  // Tier 0: manual overrides.
  for (const entry of overrides.force) {
    const destinationKey = `${entry.destination.source}:${entry.destination.appId}`;
    for (const ref of entry.sources) {
      uf.union(destinationKey, `${ref.source}:${ref.appId}`);
    }
  }

  // Tier 0b: curated tracks (Firefox ESR, LibreOffice Still, ...).
  unionCuratedTracks(uf, packages, overrides.tracks ?? []);

  // From here on, no union crosses the app/game divide (see `typeSide`) or
  // joins curated homonyms (config/match-apart.json).
  const typed = guardUnions(uf, packages, overrides.apart ?? []);

  // Tier 1: exact appId match.
  unionByExactKey(typed, packages, tier1Key, overrides.denyPairs);

  // Tier 1b: same AppStream component id (Flathub's org.gnome.Calendar and
  // the distributions' AppStream entry for their gnome-calendar package).
  const ambiguous = packagesWithSeveralAppstreamIds(packages);
  unionByExactKey(
    typed,
    packages,
    (pkg) => (ambiguous.has(packageKey(pkg)) ? undefined : appstreamKey(pkg)),
    overrides.denyPairs,
  );

  // Tier 2: exact normalized-name match. Components of a multi-app package
  // stay out: they're named after the app they are ("Mines", "Map"), but
  // share the package's node, so one generic-name hit would pull in the
  // package's every other app (sgt-puzzles' 40 puzzles into GNOME Mines).
  // Not on a name a titled store gives two different apps
  // (`storeGenericNames`) for that store's own packages...
  // A Lutris game stays out of a name only unrelated software shares
  // (`lutrisOnlyNames`).
  const generic = storeGenericNames(packages);
  const lutrisOnly = lutrisOnlyNames(packages);
  unionByExactKey(
    typed,
    packages,
    (pkg) => (ambiguous.has(packageKey(pkg)) ? undefined : tier2Key(pkg, generic, lutrisOnly)),
    overrides.denyPairs,
  );
  // ...unless the two also point at the same project homepage: Flathub's
  // Wine is the distributions' wine (winehq.org) though the Snap Store has
  // other "Wine" apps, while the Snap Store's "Text Editor" (twig) stays
  // apart from GNOME Text Editor. Tier 2f does it for other names, but
  // skips homepages carrying many packages, as winehq.org does.
  unionByExactKey(
    typed,
    packages,
    (pkg) => (ambiguous.has(packageKey(pkg)) ? undefined : genericNameHomepageKey(pkg, generic)),
    overrides.denyPairs,
  );

  // Tier 2b: AUR's gog-* wrappers onto the matching GOG.com or Lutris listing.
  unionByExactKey(typed, packages, gogWrapperKey, overrides.denyPairs);

  // Tier 2c: AUR variants (`<project>-<difference>`) of a project whose description they share.
  unionDescribedVariants(typed, packages, overrides.denyPairs);

  // Tier 2e: AUR builds that only differ by language (`betterbird-de-bin`).
  unionLocaleBuilds(typed, packages, overrides.denyPairs);

  // Tier 2f: same project homepage, same name once normalized (Flathub's
  // com.openwall.John and AUR's john-git, both at openwall.com/john).
  unionSameProjectHomepage(typed, packages, overrides.denyPairs);

  // Tier 2d: AUR/Arch drop-in builds (`provides`+`conflicts` on the project they're named after).
  unionDropInBuilds(typed, packages, overrides.denyPairs);

  // Tier 2g: GitHub repositories named like an app, with evidence they are it.
  unionGithubRepos(typed, packages, generic, overrides.denyPairs, canonicalRepos);

  // Collect final groups — id is picked from every member at once (see
  // `buildAppId`), not just the first package seen for each root, since
  // the choice depends on which sources the *whole* group carries.
  const membersByRoot = new Map<string, SourcedPackage[]>();

  for (const pkg of packages) {
    const root = uf.find(packageKey(pkg));
    const members = membersByRoot.get(root) ?? [];
    members.push(pkg);
    membersByRoot.set(root, members);
  }

  // Each member's track/risk/flavors relative to the rest of its group —
  // before picking the id, which prefers the default build.
  const tracksByName = trackNames(overrides.tracks ?? []);
  const annotated = [...membersByRoot.values()].map((members) =>
    annotateMembers(members, stripVariantSuffix, tracksByName),
  );
  if (pages.length === 0) {
    return annotated.map((members) => ({ id: buildAppId(members), packages: members }));
  }

  // An id a page asks for wins, and no other group may take it.
  const { groups } = attachPublisherPages(annotated, pages);
  const chosen = groups.map(chosenPageId);
  const taken = new Set(chosen.filter((id) => id !== undefined));
  return groups.map((members, index) => ({
    id: chosen[index] ?? buildAppId(listedPackages(members), taken),
    packages: members,
  }));
}
