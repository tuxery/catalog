import { findMap, meanBy, sum, sumBy, unique } from "helpers4/array";
import {
  PROJECT_LINK_TYPES,
  type PackageSourceId,
  type ProjectLinks,
  type SourcedPackage,
  type StoreCollectionTag,
} from "../../sources";
import { looksLikeGamePackage, looksLikeGuiPackage } from "../filter/rules";
import { isBuildVariant, type MatchedApp } from "../match/group";
import { packageKey, standaloneAppId } from "../match/keys";
import { loadMatchOverrides, type MatchOverrides } from "../match/overrides";
import { isPublisherPage, listedPackages } from "../match/publisher-pages";
import {
  isAppStoreFrontend,
  loadAppStoreFrontends,
  type AppStoreFrontendEntry,
} from "./app-store-frontend";
import {
  APP_CATEGORY_LABEL_VALUES,
  GAME_CATEGORY_LABEL_VALUES,
  isGameAdjacentToolCategory,
  pickCategory,
  TO_CLASSIFY,
  type ContentType,
  type HiddenType,
} from "./category";
import { ageBracket } from "./age-bracket";
import { computeDataConfidence, forceMatchedKeys } from "./data-confidence";
import {
  pickAgeRating,
  pickLanguages,
  pickLastUpdated,
  pickLicense,
  pickReleases,
  pickRichField,
  pickScreenshots,
} from "./field-priority";
import { loadCategoryRules, matchCategoryRule, type CategoryRuleEntry } from "./category-rules";
import {
  loadCategoryRefinements,
  refineCategory,
  type CategoryRefinementEntry,
} from "./category-refinements";
import { loadSubcategories, pickSubcategory, type Subcategories } from "./subcategory";
import {
  loadGameCategoryRules,
  matchGameCategoryRule,
  type GameCategoryRuleEntry,
} from "./game-category-rules";
import {
  categoryFromAurKeywords,
  gameGenreFromAurKeywords,
  hasAurKeywordGameEvidence,
} from "./category-keywords";
import {
  categoryFromDebianSection,
  categoryFromGentooSection,
  categoryFromNixScope,
  categoryFromOpenSuseGroup,
  categoryFromSlackBuildsOrGuix,
  categoryFromSlackwareSeries,
  categoryFromSolusPartOf,
  gameGenreFromGentooSection,
  gameGenreFromSolusSection,
} from "./category-section";
import {
  loadDescriptionCategoryRules,
  matchDescriptionCategoryRule,
  type DescriptionCategoryRuleEntry,
} from "./description-category-rules";
import {
  loadDescriptionGameCategoryRules,
  matchDescriptionGameCategoryRule,
  type DescriptionGameCategoryRuleEntry,
} from "./description-game-category-rules";
import { getCompatWarnings, loadCompatWarnings, type CompatWarningEntry } from "./compat-warnings";
import { applySuites, loadSuiteOverrides, type SuiteOverrideEntry } from "./suite";
import {
  HIDE_CONFIDENCE,
  llmClassificationMap,
  loadLlmClassifications,
  type LlmClassification,
  type LlmClassificationEntry,
} from "./llm-classifications";
import type { CatalogApp } from "./types";

/** The key GitHub stars take among `aggregatePopularity`'s sources: not a package source, so it can't clash with one. */
const GITHUB_STARS_SOURCE = "github-stars";

/**
 * Preference order for picking the "representative" package a
 * `MatchedApp` group's display fields (name, description, homepage) are
 * drawn from — Flathub/Snapcraft tend to have the most human-readable
 * metadata (proper app names, real summaries), native distro packages the
 * least (terse descriptions, packager-style names). A group with none of
 * these sources is named by `pickMostShared`.
 */
const SOURCE_PRIORITY: PackageSourceId[] = [
  "flatpak-flathub",
  "snap-snapcraft",
  "appimage",
  // Display-quality names ("Brave Origin", "Google Chrome") from the vendor
  // itself, ahead of the AppStream feeds and any packager-style name.
  "vendor-repos",
  "rpm-opensuse-appstream",
  "deb-debian-appstream",
  "deb-ubuntu-appstream",
  "rpm-fedora-appstream",
  "pacman-arch-appstream",
  // Game stores' own titles ("Stardew Valley", "Hotline Miami"), ahead of
  // the packager-style names the AUR and Gentoo give the same games
  // (`gog-stardew-valley`, `hotlinemiami`).
  "gog",
  "lutris",
];

function pickByPriority(packages: SourcedPackage[]): SourcedPackage {
  for (const source of SOURCE_PRIORITY) {
    const match = packages.find((pkg) => pkg.source === source);
    if (match) return match;
  }
  return pickMostShared(packages);
}

/**
 * The package carrying the name most sources use, for a group no
 * `SOURCE_PRIORITY` source is in. Array order used to decide, and the AUR
 * comes first in it: Waybar was shown as "waybar-active-last" and mako as
 * its fork "mako-boi-git". Only the product's own packages vote (no track,
 * risk or flavor) while there are any, one vote per source; a tie keeps
 * array order. Among the winners, one with a homepage goes first.
 */
function pickMostShared(packages: SourcedPackage[]): SourcedPackage {
  const plain = packages.filter((pkg) => !pkg.track && !pkg.risk && !pkg.flavors?.length);
  const defaults = packages.filter((pkg) => !isBuildVariant(pkg));
  const pool = [plain, defaults, packages].find((candidates) => candidates.length > 0) ?? [];
  const sourcesByName = new Map<string, Set<PackageSourceId>>();
  for (const pkg of pool) {
    const key = pkg.name.toLowerCase();
    sourcesByName.set(key, (sourcesByName.get(key) ?? new Set()).add(pkg.source));
  }
  const votes = (pkg: SourcedPackage) => sourcesByName.get(pkg.name.toLowerCase())?.size ?? 0;
  const most = Math.max(...pool.map(votes));
  const winner = pool.find((pkg) => votes(pkg) === most);
  if (!winner) throw new Error("enrichApps: a MatchedApp group had no packages");
  return pool.find((pkg) => pkg.name === winner.name && pkg.homepage) ?? winner;
}

/**
 * Picks the description independently of the name/homepage
 * representative: a priority source with a blank description (e.g.
 * AppImage's feed frequently has none) shouldn't win over a lower-priority
 * source that actually has one, for the same app.
 */
function pickDescription(packages: SourcedPackage[]): string {
  const withDescription = packages.filter((pkg) => pkg.description);
  return pickByPriority(withDescription.length > 0 ? withDescription : packages).description;
}

/**
 * Picks a field from whichever member package actually has it, not
 * strictly the group's `SOURCE_PRIORITY` representative — a source
 * carrying real data for a given field (e.g. AppCenter's `license`)
 * might not itself be in `SOURCE_PRIORITY` at all (AppCenter isn't),
 * so a Snapcraft+AppCenter group's representative would otherwise never
 * see it. Falls back to `undefined` when no member package has the
 * field, same positive-evidence-only discipline as everything else in
 * this file — never guessed.
 */
function pickField<T>(
  packages: SourcedPackage[],
  getField: (pkg: SourcedPackage) => T | undefined,
): T | undefined {
  const withField = packages.filter((pkg) => getField(pkg) !== undefined);
  if (withField.length === 0) return undefined;
  return getField(pickByPriority(withField));
}

/**
 * Positive-evidence-only GUI signal: Fedora/openSUSE's direct
 * `hasDesktopFile`, or Debian/Ubuntu's weaker Section-based heuristic
 * (`looksLikeGuiPackage`, scoped to those two sources only — see that
 * function's doc comment for why other sources' `section` values don't
 * apply). Never "cli" by default; see `CatalogApp.kind`'s doc comment.
 */
function hasGuiEvidence(pkg: SourcedPackage): boolean {
  if (pkg.hasDesktopFile) return true;
  if (pkg.source === "deb-debian" || pkg.source === "deb-ubuntu") {
    return looksLikeGuiPackage(pkg.name, pkg.section);
  }
  return false;
}

/**
 * Positive-evidence-only game signal: Flathub/AppCenter's direct
 * `hasGameCategory`, or `looksLikeGamePackage`'s Section/name-based
 * heuristic (see that function's doc comment for which sources it
 * applies to). Never assumed "app" by default; see `CatalogApp.contentType`'s
 * doc comment.
 */
function hasGameEvidence(pkg: SourcedPackage): boolean {
  if (pkg.hasGameCategory) return true;
  if (hasAurKeywordGameEvidence(pkg)) return true;
  return looksLikeGamePackage(pkg.source, pkg.section, pkg.name);
}

// Exact package-name evidence for well-known real games that no other
// signal in this file ever catches: no upstream category, no AUR/Gentoo
// games-* section/keyword, and a description that names its own franchise
// without the genre-word-in-apposition shape `looksLikeGameDescription`
// requires (Dungeon Crawl Stone Soup's own "-tiles"/"-console" variants
// say "Roguelike RPG (Console Version)"/"Dungeon Crawl (tiles)", never
// "roguelike game" or "RPG game"). A real family (2 of Stone Soup's own 5
// packaged variants), not a one-off, but still too heterogeneous in
// phrasing to generalize by description text alone — same reasoning as
// `GAME_ADJACENT_TOOL_EXACT_NAMES`'s literal-name fallback, just for the
// opposite direction (missing positive evidence, not a false positive).
// Verified live (2026-09-04): these are the only catalog packages with
// either exact name, zero collision risk.
// Debian Jr.'s own "junior-games-*" tasksel bundles (blends.debian.org),
// carried on Debian/Ubuntu as `section: "metapackages"` — outside
// DEB_FAMILY_GAME_SECTIONS (that's the real "games" section, not this
// blend's own bucket) and, unlike most `junior-games-*` siblings (whose
// "Adventure"/"Card"/"Simulation"/... descriptions match a recognized
// genre word), "Network"/"Text" aren't in GAME_DESCRIPTION_PATTERNS'
// genre-word list. Regression found live reviewing the `use::gameplaying`
// removal above (2026-09-05): both used to pass only via that now-removed
// debtag, so they'd otherwise silently drop out of the games catalog.
const DEBIAN_JR_GAME_LITERAL_EVIDENCE = new Set(["junior-games-net", "junior-games-text"]);

const GAME_NAME_LITERAL_EVIDENCE = new Set([
  "stone-soup-tiles-git",
  "stone-soup-tiles",
  "stone-soup-console",
  ...DEBIAN_JR_GAME_LITERAL_EVIDENCE,
]);

function hasGameNameEvidence(pkg: SourcedPackage): boolean {
  return GAME_NAME_LITERAL_EVIDENCE.has(pkg.name.toLowerCase());
}

// The same "tool for a game, not a game" phrases already verified live
// as description-category-rules.json entries (System Tools: emulators,
// Minecraft/general game launchers, mod launchers/managers, modpacks) —
// duplicated here as raw patterns rather than cross-referencing the JSON
// file by category label, since `isGameAdjacentToolDescription` needs to
// run before `pickCategoryLabel` even sees whether the app is a game, at a
// point where reusing the loaded rule list by name would be more
// indirection than three small regexes are worth. Keep these two in sync
// if either changes: a phrase added here should almost always get the
// matching description-category-rules.json entry too (and vice versa),
// since the whole point is that once a game-tagged package is
// reclassified as an app, the SAME phrase resolves it to a real category
// immediately rather than landing back in "To Classify".
const GAME_ADJACENT_TOOL_DESCRIPTION_PATTERNS: RegExp[] = [
  /^(?!.*\b(?:vst3?|lv2|clap)\b).*\bemulat/i,
  /\bminecraft\b.*\blaunch|\blaunch\w*\b.*\bminecraft\b/i,
  // Minecraft-adjacent tooling that rides a Game tag (Flathub's own
  // over-broad Game categories — Cubiomes Viewer, MCA Selector, ...):
  // seed finders, chunk/map managers, viewers, editors. Sampled live
  // against the games "To Classify" pool (2026-09-03).
  /\bminecraft\b.*\b(viewers?|finders?|editors?|managers?|selectors?|seeds?|chunks?|skins?|servers?)\b/i,
  // Game-streaming clients/servers (Moonlight, Sunshine — "GameStream
  // client", "Stream games and other applications from another PC"), and
  // video recording/streaming tools whose only game flag is a stray
  // store-category on one group member (OBS Studio's unofficial snap
  // carries hasGameCategory=true against 12 category-less members).
  /\bgame ?stream(ing)?\b|\bstream(ing)?\b.{0,20}\bgames?\b/i,
  // Widened to also catch "recordings" (Pineapple Steam Recording
  // Exporter: "Export Steam game recordings to MP4 videos" rode the
  // singular/"-ing"-only pattern, missing the plural noun form) — verified
  // live against the whole games "To Classify" pool (2026-09-04): 1 real
  // match, zero unrelated collisions among already-genred real games.
  /\blive stream(ing)?\b|\brecord(?:s|ing|ings)?\b.{0,20}\b(videos?|screen)s?\b/i,
  /\bgame launcher\b/i,
  /\bmod (launcher|manager)\b/i,
  // Plural widened live (FTB Electron App: "Explore and manage FTB
  // modpacks!" rode the singular-only pattern).
  /\bmodpacks?\b/i,
  // Bare "launcher"/"generator"/"assistant"/"client" — unlike description-
  // category-rules.json's app-side rules, these are safe as BARE words
  // here specifically because this check only ever runs on a package
  // already suspected to be a game (hasGameEvidence already true); the
  // apps-side ambiguity (a desktop launcher, an AI platform launcher)
  // doesn't apply to a pool that's already game-flagged. Verified live
  // against the games "To Classify" pool (2026-09-03): "launcher" 21/21
  // real tools; "generator" 11/12 (one acceptable edge case, a Minetest
  // map-generator *mod*); "assistant" 2/2; "client" added for the
  // game-flagged GOG/streaming clients (minigalaxy, Moonlight). Widened to
  // "launchers?" (2026-09-04, ProtonPlus: "tools for Linux game
  // launchers" rode the singular-only form) — verified live: every
  // already-genred real game matching the plural (Unreal Tournament 2004
  // Launcher, Prism Launcher, OpenRSC, PokeMMO Installer, ...) carries a
  // real upstream genre category, so `hasKnownGameGenre` already shields
  // them regardless of this description check; zero actual regressions.
  /\blaunchers?\b/i,
  /\bgenerator\b/i,
  /\bassistant\b/i,
  /\bclient\b/i,
  // "Engine for Games" (Box2D: "A 2D Physics Engine for Games", soloud:
  // "portable audio engine for games") — the reversed-order counterpart to
  // description-category-rules.json's existing "game engines?" phrase,
  // which only matches "game engine" in that word order. Deliberately NOT
  // a blanket "game engine(s)" pattern here despite that JSON rule already
  // existing: verified live against the whole games "To Classify" pool
  // (2026-09-04) that "game engine" alone has 13 real regressions among
  // already-genred real games that describe themselves as their own
  // engine (minetest, darkplaces, Redot, ZQuest Classic, Commander
  // Genius, ...) with no upstream genre category to shield them — solarus/
  // Suika3/godot-classic (which DO say "game engine") are instead caught
  // via `GAME_ADJACENT_TOOL_EXACT_NAMES`/the godot-prefix pattern below,
  // never via this broader phrase.
  /\bengine for games?\b/i,
  // "Steam integration" helpers (linux-steam-integration: "Helper for
  // enabling better Steam integration on Linux") — verified live: 1 real
  // match, zero regressions.
  /\bsteam integration\b/i,
  // A randomizer *platform* for other games (Randovania), not a game
  // itself — verified live: 1 real match, zero regressions (no real game
  // describes itself with the bare noun "randomizer").
  /\brandomizer\b/i,
  // One-off literal proper nouns/acronyms for apps with no real
  // generalizable family and no other safe signal — each verified live
  // against the whole games "To Classify" pool AND the already-genred
  // real-games pool (2026-09-04): exactly 1 match apiece, zero collisions.
  /\bhomestuck\b/i, // The Unofficial Homestuck Collection (a webcomic/media archive/reader, not a game)
  /\beddn\b/i, // E:D Market Connector (Elite Dangerous Data Network companion uploader)
  /\bpokecrystal\b/i, // Polished Map++ (a Pokémon Crystal ROM-hack map/tileset editor)
  /magicseteditor/i, // MagicSetEditor family (a Magic: the Gathering custom-card design tool; no word boundary since names glue it as one CamelCase token)
  /\bambient lighting\b/i, // Firefly Luciferin (screen-ambient-lighting sync software, unrelated to gameplay despite the Game tag)
];

// Package names that start with "godot-" — Godot Engine's own build-variant/
// distro-packaging convention (godot-classic, godot-common, godot-mono-bin,
// godot-mono-beta-bin, godot-mono-git, ...), the same family
// `config/category-rules.json`'s existing "godot-*" rule already resolves
// to Developer Tools once the app isn't a game. Verified live against the whole
// games "To Classify" pool AND the already-genred real-games pool
// (2026-09-04): every "godot-" prefixed member across both pools is a real
// build/binding variant of the engine itself, zero unrelated collisions.
const GAME_ADJACENT_TOOL_NAME_PREFIX_PATTERNS: RegExp[] = [/^godot-/i];

// Exact package-name matches for well-known "tool for a game, not a game"
// one-offs/families whose description doesn't share a safe generalizable
// phrase — classic BSD/AUR joke-program toys riding AUR/Gentoo/Debian's
// "games" section purely by packaging convention, never actually
// interactive (fortune, cowsay, lolcat, nyancat, bb, bsod, cmatrix,
// pipes.sh, sl, xcowsay/xteddy/xpenguins/xfishtank/xcruiser/xdesktopwaves,
// doge, funny-manpages/asr-manpages, wtf, qstat, sex, sound-of-sorting,
// planarity, macopix, tdfsb, gBhed); Steam/game-launch helper daemons and
// scripts (gamemode, lsfg-vk, steamtinkerlaunch, steamcmd, scummvm-tools,
// mupen64plus-ui-console); gbml, a real Steam-game backup utility riding
// the same AUR games section despite not being a joke at all; a joystick
// test utility (sdljoytest); two programming-language runtimes mistagged
// via the same AUR/Gentoo "games" convention (alan, elixir); and a
// standalone chat-log monitor for a specific game (intelpy). Exact literal
// names rather than a broad regex since each is either a true one-off or a
// family too heterogeneous in phrasing to safely generalize by description
// text alone — surfaced by the ~59-app games "To Classify" review
// (2026-09-04); verified live that no other app anywhere in the catalog
// (game-tagged or not) carries any of these exact package names.
const GAME_ADJACENT_TOOL_EXACT_NAMES = new Set([
  "gamemode",
  "gamemode-git",
  "lsfg-vk",
  "lsfg-vk-bin",
  "lsfg-vk-git",
  "lsfg-vk-ui",
  "steamtinkerlaunch",
  "steamtinkerlaunch-git",
  "steamcmd",
  "scummvm-tools",
  "mupen64plus-ui-console",
  "gbml",
  "gbml-git",
  "sdljoytest",
  "alan",
  "elixir",
  "elixir-git",
  "solarus",
  "suika3",
  "game-data-packager",
  "intelpy",
  "fortune",
  "fortune-mod",
  "lolcat",
  "lolcat++",
  "lolcat++-bin",
  "bb",
  "bsod",
  "cmatrix",
  "cmatrix-git",
  "cowsay",
  "cowsay-bin",
  "nyancat",
  "nyancat-git",
  "pipes.sh",
  "pipes-sh",
  "sl",
  "sl-git",
  "xcowsay",
  "xteddy",
  "xpenguins",
  "xfishtank",
  "xcruiser",
  "doge",
  "funny-manpages",
  "funny-manpages-git",
  "asr-manpages",
  "wtf",
  "qstat",
  "qstat-git",
  "sex",
  "sound-of-sorting",
  "sound-of-sorting-git",
  "planarity",
  "macopix",
  "tdfsb",
  "xdesktopwaves",
  "gbhed",
]);

// "editor"/"manager" have exactly two real counter-examples each
// (minetest-solar-plains-invector, pacman4console — both genuinely games
// with an editor/manager feature mentioned in passing), so they're kept
// out of the blanket list above and instead scoped to skip these two
// exact names, rather than dropping two otherwise-clean 15/13 and 3/1
// signals entirely.
const GAME_ADJACENT_TOOL_DESCRIPTION_NAME_EXCEPTIONS = new Set([
  "minetest-solar-plains-invector",
  "pacman4console",
]);

const GAME_ADJACENT_TOOL_DESCRIPTION_NAME_SCOPED_PATTERNS: RegExp[] = [
  /\beditor\b/i,
  /\bmanager\b/i,
];

// Positive game evidence from the description text itself — the
// description-based counterpart to `hasGameEvidence`'s per-package
// signals, for the many real games whose packages carry no game
// evidence at all: Flathub/Snap apps that don't tag themselves Game in
// their AppStream, AUR builds with no genre convention in the name.
// Genre-word-in-apposition patterns only ("A simple tetris game", "A
// 2D RPG shooter game", "Classic online F1 manager game"), plus the
// "a game about X" self-description shape — each sampled live against
// the real apps "To Classify" pool (2026-09-03) before trusting.
// Deliberately NOT evidence: bare "game" (describes tools-for-games as
// often as games — "Play your favorite anime game", "asset manager for
// Eve-Online"), "gameplay"/"games" plurals (word-boundary excludes
// both), and "FPS"/genre words without "game" ("3D robot simulator" is
// Webots, a robotics-research tool, not a game).
const GAME_DESCRIPTION_PATTERNS: RegExp[] = [
  /\b(action|adventure|arcade|board|card|casino|dice|educational|family|fighting|horror|idle|logic|match-3|memory|party|pinball|platform|platformer|puzzle|racing|roguelike|rogue-like|rpg|sandbox|shooter|shooting|simulation|simulator|sports|stealth|strategy|survival|tower.?defense|trivia|tycoon|word|manager|zombie|snake|tetris|bricks?|blocks?|breakout|quiz|farm|city.?building|pet|tic.?tac.?toe) games?\b/i,
  /\bgame (based|inspired|clone)\b/i,
  /\ba game about\b/i,
];

/**
 * True when an app's own display description (or one of its member
 * packages' names) reads as a game by the genre-in-apposition patterns
 * above — positive game evidence for packages whose sources carry none,
 * the same class of signal as `hasGameEvidence`, just from text. The
 * `isGameAdjacentToolDescription` strip below still wins over this, so a
 * "game launcher"/"mod manager" description that trips the genre-word
 * pattern ("Launcher for the open-source game Unitystation" has no
 * genre-word apposition anyway) can never become a game.
 */
function looksLikeGameDescription(shortDescription: string, names: string[]): boolean {
  if (GAME_DESCRIPTION_PATTERNS.some((pattern) => pattern.test(shortDescription))) return true;
  return names.some((name) => GAME_DESCRIPTION_PATTERNS.some((pattern) => pattern.test(name)));
}

/**
 * True when a game-tagged package's own `shortDescription` OR display
 * name uses one of the phrases already known to describe a tool *for*
 * games rather than a game — the description/name-text counterpart to
 * `isGameAdjacentToolCategory`'s categories-based check, for the many
 * packages with no secondary freedesktop category at all (a bare "Game"
 * Main Category, or no categories field whatsoever) that still describe
 * themselves unambiguously as a launcher/emulator/mod-manager. The name
 * is checked too (not just the description) because several real titles
 * put it right in the name instead — "An Anime Game Launcher"'s own
 * description is just "Play your favorite anime game on Linux", no
 * launcher-ish word at all, found live sampling the games "To Classify"
 * pool (2026-09-03). `names` (every member package's own name) is also
 * consulted for the name-scoped "editor"/"manager" patterns' two known
 * exceptions.
 */
function isGameAdjacentToolDescription(shortDescription: string, names: string[]): boolean {
  if (GAME_ADJACENT_TOOL_DESCRIPTION_PATTERNS.some((pattern) => pattern.test(shortDescription))) {
    return true;
  }
  if (names.some((name) => GAME_ADJACENT_TOOL_DESCRIPTION_NAME_EXCEPTIONS.has(name))) {
    return false;
  }
  if (
    names.some((name) =>
      GAME_ADJACENT_TOOL_DESCRIPTION_PATTERNS.some((pattern) => pattern.test(name)),
    )
  ) {
    return true;
  }
  if (
    names.some((name) =>
      GAME_ADJACENT_TOOL_NAME_PREFIX_PATTERNS.some((pattern) => pattern.test(name)),
    )
  ) {
    return true;
  }
  if (names.some((name) => GAME_ADJACENT_TOOL_EXACT_NAMES.has(name.toLowerCase()))) {
    return true;
  }
  return GAME_ADJACENT_TOOL_DESCRIPTION_NAME_SCOPED_PATTERNS.some((pattern) =>
    pattern.test(shortDescription),
  );
}

// A launcher that installs and manages many instances of a game (Minecraft's
// Prism Launcher and MultiMC), or that a store packages as a package
// manager, is a tool even when it carries the genres of the game it
// launches: Flathub gives Prism Launcher ActionGame, AdventureGame and
// Simulation next to PackageManager. Deliberately not the bare
// "launcher" of `GAME_ADJACENT_TOOL_DESCRIPTION_PATTERNS`: a game's own
// launcher ("Launcher for OpenRSC Servers", the Doom and ScummVM launcher
// scripts of game data packages, "RuneScape Game Client") is that game.
// Measured 2026-11-17: these two signals match 2 of the 5,946 games
// (Prism Launcher, MultiMC).
const GAME_LAUNCHER_CATEGORIES = new Set(["PackageManager", "LauncherStore"]);
const GAME_LAUNCHER_DESCRIPTION =
  /\b(custom|alternative|third[- ]party|multi[- ]instance)\b[\w ]{0,20}\blaunchers?\b[\w ]{0,10}\bminecraft\b|\b(custom|alternative|third[- ]party|multi[- ]instance) minecraft launchers?\b/i;

/** True when a package carrying game genres is a launcher for a game rather than the game (see above). Pure. */
export function isGameLauncherDespiteGenre(
  categories: string[],
  shortDescription: string,
  packages: readonly SourcedPackage[],
): boolean {
  if (categories.includes("Game") && categories.some((c) => GAME_LAUNCHER_CATEGORIES.has(c))) {
    return true;
  }
  return [shortDescription, ...packages.map((pkg) => pkg.name)].some((text) =>
    GAME_LAUNCHER_DESCRIPTION.test(text),
  );
}

// Two more kinds of tool that carry the genres of the games they serve,
// which the genre would otherwise keep a game:
// - an emulator or game interpreter, when its store says so twice: the
//   freedesktop Emulator key and a description that emulates or
//   interprets (MAME "multi-purpose emulation framework", Supermodel,
//   ScummVM "Interpreter for numerous adventure games", TIC-80 "Fantasy
//   computer"). The key alone isn't enough: OpenTTD carries it too.
// - a description that names itself an editor, a server or a modpack
//   installer for a game ("Ruleset editor for the Freeciv game", "Server
//   component for the Freeciv game", "Editor for the Ultima VII game
//   engine Exult"). Not a bare "installer": Lutris's install scripts
//   ("An installer for the GOG version of the game") are the game.
// Measured 2026-11-17: 6 games by the first (MAME, Supermodel, ScummVM,
// TIC-80, PokeMMO and its installer), 13 by the second (the Freeciv
// editor, server and modpack installers, Exult Studio, dedicated servers
// for Project Zomboid, Palworld, Freeminer, CheckiO's and Hex's clients).
const EMULATOR_DESCRIPTION = /\bemulat\w*|\binterpreter\b|\bfantasy (computer|console)\b/i;
const GAME_TOOL_DESCRIPTION =
  /^\s*(an? |the )?([\w+.-]+ ){0,3}(ruleset |level |map |scenario |save |mod |modpack |dedicated )?(editors?|servers?|server component|modpack installers?|tools?|utilit(y|ies))\b( and [\w ]{1,20})?\s+(for|of) (the |a |an )?([\w:.' +-]{1,30} )?(game|games|engine)\b/i;

/**
 * True when a product carrying game genres is an emulator, an editor or a
 * server for games rather than a game (see above). The Emulator key is
 * looked for on every member: ScummVM's Flathub metainfo, the one whose
 * keys win, leaves it out where Arch's and Fedora's carry it. Pure.
 */
export function isGameToolDespiteGenre(
  packages: readonly SourcedPackage[],
  shortDescription: string,
): boolean {
  if (
    packages.some((pkg) => pkg.categories?.includes("Emulator")) &&
    EMULATOR_DESCRIPTION.test(shortDescription)
  ) {
    return true;
  }
  return GAME_TOOL_DESCRIPTION.test(shortDescription);
}

/**
 * Where a tool `isGameToolDespiteGenre` took out of the games lands when
 * its own keys only give it a generic category: with the gaming tools,
 * where Flathub and GNOME Software list emulators (MAME's Emulator key
 * alone reads System Tools, Freeciv's server and ruleset editor have no
 * app key at all).
 */
const GENERIC_TOOL_CATEGORIES = new Set(["System Tools", "Utilities", TO_CLASSIFY]);

// Debian's Debtags file a few non-games under its `game::` facet:
// `game::toys` holds XaoS, a fractal zoomer, and `game::typing` the touch
// typing tutors (KTouch, Klavaro). When that tag is a product's only game
// evidence and the AppStream keys its store gave it name no game at all
// (XaoS: Education, Science, Math, Graphics), the keys win. Measured
// 2026-11-17: exactly those 3 products.
const GAME_KEY = /^Game$|Game$|^(Shooter|RolePlaying|Simulation|Emulator)$|^X-/;

/** True when `pkg`'s only game evidence is Debian's or Ubuntu's `game::` debtag. Pure. */
function hasDebtagOnlyGameEvidence(pkg: SourcedPackage): boolean {
  return (
    (pkg.source === "deb-debian" || pkg.source === "deb-ubuntu") &&
    pkg.hasGameCategory === true &&
    !hasAurKeywordGameEvidence(pkg) &&
    !looksLikeGamePackage(pkg.source, pkg.section, pkg.name)
  );
}

/**
 * Picks a category label via `pickField`, then maps it through
 * `pickCategory`'s type-scoped taxonomy. When no member package has any
 * upstream category data at all:
 * - For a game, falls back in order to `gameGenreFromGentooSection` (see
 *   `category-section.ts` — Gentoo's own `games-*` subcategory, e.g.
 *   games-arcade/games-rpg/games-board, already used to *detect* a game
 *   via `looksLikeGamePackage`, specific enough on several values to also
 *   predict a `categories-games.json` genre), then `gameCategoryRules`
 *   (see `game-category-rules.ts` — a name-pattern signal hand-curated
 *   from each game's own description, for well-known titles no upstream
 *   source tags with a genre at all), then `descriptionGameCategoryRules`
 *   (see `description-game-category-rules.ts` — the game-genre mirror of
 *   `descriptionCategoryRules` below, for games whose description names
 *   its own genre but whose title isn't well-known enough for a dedicated
 *   `gameCategoryRules` entry), first on its short description, then on
 *   the first sentence of its long one: many games (itch.io and Snap
 *   uploads) carry only a title as their short description, and a game's
 *   opening sentence says its genre ("Griddle is a picture logic puzzle
 *   game"). Apps don't get that second try: hand-checked on the "To
 *   Classify" apps (2026-11-18), an opening sentence named the right
 *   category only about two times in three.
 * - For an app, falls back in order to `categoryRules` (see
 *   `category-rules.ts` — a name-pattern signal for well-known product
 *   families no upstream source classifies, e.g. Wine/Proton compatibility
 *   tools), then `categoryFromAurKeywords`/`categoryFromDebianSection`/
 *   `categoryFromGentooSection`/`categoryFromOpenSuseGroup`/
 *   `categoryFromSolusPartOf`/`categoryFromSlackwareSeries`/
 *   `categoryFromNixScope` (the AUR's packager keywords, Debian/Ubuntu's
 *   Section field, Gentoo's top-level category, openSUSE/RPM Fusion's
 *   `<rpm:group>` value, Solus's own `PartOf` value, Slackware's package
 *   series, and nixpkgs' attribute-path prefix — each source's own
 *   package-classification field, for the values already known to
 *   reliably predict a specific category), then
 *   `descriptionCategoryRules` (see `description-category-rules.ts` — a
 *   hand-curated, sampled-and-verified keyword-phrase signal against the
 *   app's own `shortDescription`, the last and least precise resort
 *   before giving up).
 * Either path finally gives up to `TO_CLASSIFY`.
 */
/** The first sentence of `text` (up to 300 characters), empty when there is none. */
function firstSentence(text: string | undefined): string {
  if (!text) return "";
  return (text.trim().split(/(?<=[.!?])\s|\n/, 1)[0] ?? "").slice(0, 300);
}

function pickCategoryLabel(
  packages: SourcedPackage[],
  type: ContentType,
  categoryRules: CategoryRuleEntry[],
  gameCategoryRules: GameCategoryRuleEntry[],
  descriptionCategoryRules: DescriptionCategoryRuleEntry[],
  descriptionGameCategoryRules: DescriptionGameCategoryRuleEntry[],
  shortDescription: string,
  longDescription?: string,
): string {
  const categories = pickField(packages, (pkg) =>
    pkg.categories && pkg.categories.length > 0 ? pkg.categories : undefined,
  );
  const picked = pickCategory(categories ?? [], type);
  if (picked !== TO_CLASSIFY) return picked;

  if (type === "game") {
    const sectionGenre = findMap(
      packages,
      (pkg) =>
        gameGenreFromAurKeywords(pkg) ??
        gameGenreFromGentooSection(pkg) ??
        gameGenreFromSolusSection(pkg),
    );
    if (sectionGenre) return sectionGenre;
    const names = packages.map((pkg) => pkg.name);
    const nameGenre = matchGameCategoryRule(names, gameCategoryRules);
    if (nameGenre) return nameGenre;
    return (
      matchDescriptionGameCategoryRule(shortDescription, descriptionGameCategoryRules) ??
      matchDescriptionGameCategoryRule(
        firstSentence(longDescription),
        descriptionGameCategoryRules,
      ) ??
      TO_CLASSIFY
    );
  }

  // Guix and SlackBuilds.org name a program after its language
  // (`python3-offlineimap`), which the rules read as a developer's library:
  // their names only count when no other source has the app.
  const named = packages.filter((pkg) => pkg.source !== "guix" && pkg.source !== "slackbuilds");
  const names = (named.length > 0 ? named : packages).map((pkg) => pkg.name);
  const nameMatch = matchCategoryRule(names, categoryRules);
  if (nameMatch) return nameMatch;

  const sectionMatch = findMap(
    packages,
    (pkg) =>
      categoryFromAurKeywords(pkg) ??
      categoryFromDebianSection(pkg) ??
      categoryFromGentooSection(pkg) ??
      categoryFromOpenSuseGroup(pkg) ??
      categoryFromSolusPartOf(pkg) ??
      categoryFromSlackwareSeries(pkg) ??
      categoryFromNixScope(pkg),
  );
  if (sectionMatch) return sectionMatch;

  return matchDescriptionCategoryRule(shortDescription, descriptionCategoryRules) ?? TO_CLASSIFY;
}

/** Each link type from the best-ranked source that has it (`FIELD_PRIORITY.links`) — `undefined` when no package has any. */
function pickLinks(packages: SourcedPackage[]): ProjectLinks | undefined {
  const links: ProjectLinks = {};
  for (const type of PROJECT_LINK_TYPES) {
    const href = pickRichField("links", packages, (pkg) => pkg.links?.[type]);
    if (href) links[type] = href;
  }
  return Object.keys(links).length > 0 ? links : undefined;
}

/**
 * One package per store listing (`source:appId`). Store-level figures —
 * Flathub's rating and install counts — belong to the listing, and a
 * listing can hold several packages (one per branch or version:
 * `org.winehq.Wine` has nine), each carrying the same figures. Adding
 * them up counts the same votes and installs once per package.
 */
function distinctListings(packages: SourcedPackage[]): SourcedPackage[] {
  const listings = new Map<string, SourcedPackage>();
  for (const pkg of packages) {
    const key = packageKey(pkg);
    const kept = listings.get(key);
    // Flathub's beta rows share the stable listing's key but carry none of
    // its stats, so a later beta row must not replace the stable one.
    if (!kept || (kept.risk && !pkg.risk)) listings.set(key, pkg);
  }
  return [...listings.values()];
}

/** Sources whose `rating` is GNOME's ODRS pool for the app, not votes of their own. */
const ODRS_RATED_SOURCES: ReadonlySet<string> = new Set(["flatpak-flathub", "flatpak-appcenter"]);

/**
 * Combines every member package's own rating into one count-weighted
 * average — unlike `pickField`, which picks a single source's value,
 * ratings from independent sources (e.g. a game sold on both GOG and
 * packaged on Flathub) are genuinely different votes on the same app and
 * should all count, not just the highest-priority source's. `undefined`
 * when no member package has a rating at all — never a synthetic 0.
 * Per-source figures stay readable on `CatalogApp.packages[].rating` for
 * a "ratings by source" breakdown. Flathub and AppCenter both carry
 * ODRS's rating, the same votes, so it counts once: the listing with the
 * most votes.
 */
function aggregateRating(
  packages: SourcedPackage[],
): { average: number; count: number } | undefined {
  const withVotes = distinctListings(packages).filter(
    (pkg): pkg is SourcedPackage & { rating: { average: number; count: number } } =>
      Boolean(pkg.rating && pkg.rating.count > 0),
  );
  const odrs = withVotes.filter((pkg) => ODRS_RATED_SOURCES.has(pkg.source));
  const odrsKept = odrs.reduce<(typeof odrs)[number] | undefined>(
    (best, pkg) => (!best || pkg.rating.count > best.rating.count ? pkg : best),
    undefined,
  );
  const rated = [
    ...withVotes.filter((pkg) => !ODRS_RATED_SOURCES.has(pkg.source)),
    ...(odrsKept ? [odrsKept] : []),
  ];
  if (rated.length === 0) return undefined;

  const count = sumBy(rated, (pkg) => pkg.rating.count);
  const weightedSum = sumBy(rated, (pkg) => pkg.rating.average * pkg.rating.count);
  return { average: weightedSum / count, count };
}

/** How many sources' scores make up an app's popularity, see `aggregatePopularity`. */
const POPULARITY_SOURCES = 3;
/** What a source with no score counts for: no evidence either way, the middle of a percentile. */
const POPULARITY_NO_EVIDENCE = 0.5;

/**
 * One app-level popularity score from its member packages' own scores
 * (each a 0-1 percentile within its source) and, when it has one, its
 * GitHub repository's stars (`githubScore`, a percentile among the
 * catalog's apps, see `github-stars.ts`), which counts as one more
 * source: the mean of its best `POPULARITY_SOURCES` sources, each source
 * counted once at its best package, and a missing source counted as
 * `POPULARITY_NO_EVIDENCE`.
 *
 * A plain mean of every scored package ranked the wrong apps first:
 * percentiles saturate near 1 at the top of every source, so an app
 * scored by the AUR alone (0.99) beat Firefox (0.69, pulled down by
 * Debian's little-installed non-ESR package). Here one source can lift
 * an app to 0.83 at most, and only apps popular in several places reach
 * the top. `undefined` when no source scores the app at all.
 */
export function aggregatePopularity(
  packages: SourcedPackage[],
  githubScore?: number,
): number | undefined {
  const bestBySource = new Map<string, number>();
  for (const pkg of packages) {
    if (pkg.popularity === undefined) continue;
    bestBySource.set(pkg.source, Math.max(bestBySource.get(pkg.source) ?? 0, pkg.popularity));
  }
  if (githubScore !== undefined) bestBySource.set(GITHUB_STARS_SOURCE, githubScore);
  if (bestBySource.size === 0) return undefined;

  const best = [...bestBySource.values()].toSorted((a, b) => b - a).slice(0, POPULARITY_SOURCES);
  while (best.length < POPULARITY_SOURCES) best.push(POPULARITY_NO_EVIDENCE);
  return meanBy(best, (score) => score);
}

/**
 * The union of every member package's store-collection tags, deduplicated
 * — an app verified on Flathub AND featured on Snapcraft carries both.
 * `undefined` when no member package has any (never an empty array).
 */
function aggregateStoreCollections(packages: SourcedPackage[]): StoreCollectionTag[] | undefined {
  const tags = unique(packages.flatMap((pkg) => pkg.storeCollections ?? []));
  return tags.length > 0 ? tags : undefined;
}

/**
 * Sums a numeric field across every member package that has one — unlike
 * `aggregatePopularity` (0-1 percentile scores, not additive
 * across sources), install counts from independent sources genuinely add
 * up — once per store listing, see `distinctListings`. `undefined` when no
 * member package reports the field at all, never a synthetic 0.
 */
function sumField(
  packages: SourcedPackage[],
  getField: (pkg: SourcedPackage) => number | undefined,
): number | undefined {
  const values = distinctListings(packages)
    .map(getField)
    .filter((value): value is number => value !== undefined);
  return values.length > 0 ? sum(values) : undefined;
}

/**
 * True when the group's own upstream store metadata — the AppStream /
 * store categories carried by Flathub, AppCenter, the distro *-appstream
 * feeds, Snapcraft, GOG, Lutris — maps to a known app category or game
 * genre. Maintainer-curated, so it outranks the LLM; anything decided
 * without it (name/section/description heuristics) does not.
 */
export function hasUpstreamCategory(packages: SourcedPackage[]): boolean {
  const categories = pickCategories(packages);
  return (
    pickCategory(categories, "app") !== TO_CLASSIFY ||
    pickCategory(categories, "game") !== TO_CLASSIFY
  );
}

/**
 * True when a member package is formally an application: it ships a
 * `.desktop` file, or its AppStream component is a desktop or console
 * application. Stronger than a store category, which add-ons and data
 * packs carry too.
 */
export function hasApplicationEvidence(packages: readonly SourcedPackage[]): boolean {
  return packages.some(
    (pkg) =>
      pkg.hasDesktopFile === true ||
      pkg.formal?.componentType === "desktop-application" ||
      pkg.formal?.componentType === "console-application",
  );
}

/** The highest-priority member package's non-empty upstream `categories`, if any. */
function pickCategories(packages: SourcedPackage[]): string[] {
  return (
    pickField(packages, (pkg) =>
      pkg.categories && pkg.categories.length > 0 ? pkg.categories : undefined,
    ) ?? []
  );
}

/**
 * Merges an app's LLM classification (if any, low-confidence ones already
 * dropped by `llmClassificationMap`) into its deterministic result, by
 * precedence: upstream store categories > LLM > in-house heuristics.
 *
 * - `library`/`other` at `HIDE_CONFIDENCE` hide the app (`excluded`)
 *   wherever its type came from — a library isn't a better app because a
 *   store tagged it. Below that, the deterministic result stands. A
 *   verdict the group only inherited from a member package
 *   (`classificationFor`) was given on that package's own text, so it
 *   doesn't hide a group that carries formal evidence of being an
 *   application (`hasApplicationEvidence`).
 * - `app`/`game` set the type unless upstream metadata already decided it
 *   (or the deterministic pass left the app in "To Classify", where the
 *   LLM is the only signal). The category then comes from the
 *   deterministic rules *for that type* when they have one, the LLM's own
 *   otherwise — so a rule-based category survives a type the LLM confirms.
 */
function applyLlmClassification(
  verdict: GroupClassification | undefined,
  upstream: boolean,
  applicationEvidence: boolean,
  heuristicType: ContentType,
  deterministicCategory: string,
  pickLabel: (type: ContentType) => string,
): { type: ContentType; category: string; excluded?: HiddenType } {
  const deterministic = { type: heuristicType, category: deterministicCategory };
  if (verdict === undefined) return deterministic;
  const { llm, inherited } = verdict;
  if (llm.type === "library" || llm.type === "other") {
    return llm.confidence === HIDE_CONFIDENCE && !(inherited && applicationEvidence)
      ? { ...deterministic, excluded: llm.type }
      : deterministic;
  }
  if (upstream && deterministicCategory !== TO_CLASSIFY) return deterministic;
  const ruleCategory = llm.type === heuristicType ? deterministicCategory : pickLabel(llm.type);
  return {
    type: llm.type,
    category: ruleCategory !== TO_CLASSIFY ? ruleCategory : (llm.category ?? TO_CLASSIFY),
  };
}

/** A group's LLM verdict, and whether it was given for the group itself or for one of its member packages. */
interface GroupClassification {
  llm: LlmClassification;
  inherited: boolean;
}

/**
 * The LLM verdict for a group: keyed by its own id, else by the id one of
 * its default builds would have named it with alone (`standaloneAppId`) —
 * a group that grew (product families folding builds and tracks into it)
 * or picked a different naming package keeps the verdict its product
 * already had, without re-running `classify-llm`. Build variants are
 * skipped: `pulseaudio-dummy`'s own "other" verdict must not hide
 * PulseAudio.
 *
 * Among the members' verdicts an `app` or `game` one wins over `library`
 * and `other`, whatever the package order: a product ships data and
 * library packages next to its program (`musescore3-common`, "Shared
 * files for MuseScore"), and their verdicts describe those packages, not
 * the product.
 */
function classificationFor(
  app: MatchedApp,
  llmByAppId: Map<string, LlmClassification>,
): GroupClassification | undefined {
  const own = llmByAppId.get(app.id);
  if (own) return { llm: own, inherited: false };
  const fromMembers = app.packages
    .filter((pkg) => !isBuildVariant(pkg))
    .map((pkg) => llmByAppId.get(standaloneAppId(pkg)))
    .filter((entry) => entry !== undefined);
  const llm =
    fromMembers.find((entry) => entry.type === "app" || entry.type === "game") ?? fromMembers[0];
  return llm ? { llm, inherited: true } : undefined;
}

/** Turns grouped packages into the display-ready `CatalogApp` records the website reads — see `types.ts` for what's populated today vs. tracked as roadmap. */
/**
 * The type and category a product's publisher pages state, the publisher's
 * own page first. Both or neither: a category only means something within
 * its type's list. Throws on a label that list doesn't have, which a page
 * must never invent.
 */
function statedClassification(
  pages: SourcedPackage[],
): { type: ContentType; category: string } | undefined {
  const page = pages.find((pkg) => pkg.page?.type && pkg.page.category)?.page;
  if (!page?.type || !page.category) return undefined;
  const labels: readonly string[] =
    page.type === "game" ? GAME_CATEGORY_LABEL_VALUES : APP_CATEGORY_LABEL_VALUES;
  if (!labels.includes(page.category)) {
    throw new Error(
      `publisher page: "${page.category}" is not one of Tuxery's ${page.type} categories`,
    );
  }
  return { type: page.type, category: page.category };
}

export function enrichApps(
  matched: MatchedApp[],
  suiteOverrides: SuiteOverrideEntry[] = loadSuiteOverrides(),
  appStoreFrontends: AppStoreFrontendEntry[] = loadAppStoreFrontends(),
  compatWarnings: CompatWarningEntry[] = loadCompatWarnings(),
  categoryRules: CategoryRuleEntry[] = loadCategoryRules(),
  gameCategoryRules: GameCategoryRuleEntry[] = loadGameCategoryRules(),
  descriptionCategoryRules: DescriptionCategoryRuleEntry[] = loadDescriptionCategoryRules(),
  descriptionGameCategoryRules: DescriptionGameCategoryRuleEntry[] = loadDescriptionGameCategoryRules(),
  llmClassifications: LlmClassificationEntry[] = loadLlmClassifications(),
  matchOverrides: MatchOverrides = loadMatchOverrides(),
  categoryRefinements: CategoryRefinementEntry[] = loadCategoryRefinements(),
  subcategories: Subcategories = loadSubcategories(),
): CatalogApp[] {
  const llmByAppId = llmClassificationMap(llmClassifications);
  const forceKeys = forceMatchedKeys(matchOverrides);

  const apps: CatalogApp[] = matched.map((app) => {
    // What a publisher page states comes first; everything it leaves out
    // is picked as before, among the packages the other sources list.
    const pages = app.packages.filter(isPublisherPage);
    const listed = listedPackages(app.packages);
    const representative = pickByPriority(listed);
    const name = pages.find((pkg) => pkg.page?.named)?.name ?? representative.name;
    const shortDescription =
      pages.find((pkg) => pkg.description)?.description ?? pickDescription(listed);
    const homepage = pages.find((pkg) => pkg.homepage)?.homepage ?? representative.homepage;
    const stated = statedClassification(pages);
    const longDescription = pickRichField(
      "longDescription",
      app.packages,
      (pkg) => pkg.longDescription,
    );
    const warnings = getCompatWarnings(app.packages, compatWarnings);
    const categories = pickCategories(app.packages);
    const hasKnownGameGenre = pickCategory(categories, "game") !== TO_CLASSIFY;
    const debtagIsNotEnough =
      categories.length > 0 && !categories.some((category) => GAME_KEY.test(category));
    const gameBeforeTools =
      (app.packages.some(
        (pkg) => hasGameEvidence(pkg) && !(debtagIsNotEnough && hasDebtagOnlyGameEvidence(pkg)),
      ) ||
        app.packages.some(hasGameNameEvidence) ||
        looksLikeGameDescription(
          shortDescription,
          app.packages.map((pkg) => pkg.name),
        )) &&
      !isGameAdjacentToolCategory(categories) &&
      !isGameLauncherDespiteGenre(categories, shortDescription, app.packages) &&
      (hasKnownGameGenre ||
        !isGameAdjacentToolDescription(
          shortDescription,
          app.packages.map((pkg) => pkg.name),
        ));
    // A game by every other signal, but an emulator, editor or server for games.
    const gameTool = gameBeforeTools && isGameToolDespiteGenre(app.packages, shortDescription);
    const heuristicType: ContentType = gameBeforeTools && !gameTool ? "game" : "app";

    const pickLabel = (type: ContentType): string =>
      pickCategoryLabel(
        app.packages,
        type,
        categoryRules,
        gameCategoryRules,
        descriptionCategoryRules,
        descriptionGameCategoryRules,
        shortDescription,
        longDescription,
      );
    const deterministicCategory = pickLabel(heuristicType);
    const verdict = classificationFor(app, llmByAppId);
    const classified = applyLlmClassification(
      verdict,
      hasUpstreamCategory(app.packages),
      hasApplicationEvidence(app.packages),
      heuristicType,
      deterministicCategory,
      pickLabel,
    );
    // A page that says what it is isn't left to the rules or to the LLM,
    // and is never hidden as a library.
    const type = stated?.type ?? classified.type;
    const excluded = stated ? undefined : classified.excluded;
    // Below everything else, the LLM's own category included: "network" also
    // holds chat clients and download managers.
    const broad =
      type === "app" && classified.category === TO_CLASSIFY
        ? (findMap(app.packages, categoryFromSlackBuildsOrGuix) ?? TO_CLASSIFY)
        : classified.category;
    const refined = refineCategory(
      type,
      broad,
      {
        name,
        shortDescription,
        llmReason: verdict?.llm.reason,
        keys: app.packages.flatMap((pkg) => pkg.categories ?? []),
      },
      categoryRefinements,
    );
    const category =
      stated?.category ??
      (type === "app" && gameTool && GENERIC_TOOL_CATEGORIES.has(refined)
        ? "Gaming Tools"
        : refined);
    const subcategory = pickSubcategory(
      {
        type,
        category,
        name,
        shortDescription,
        longDescription,
        llmReason: verdict?.llm.reason,
        packages: app.packages,
      },
      subcategories,
    );

    const ageRating = pickAgeRating(app.packages);
    return {
      id: app.id,
      name,
      shortDescription,
      homepage,
      links: pickLinks(app.packages),
      ...pickReleases(app.packages),
      packages: app.packages,
      kind: app.packages.some(hasGuiEvidence) ? "gui" : undefined,
      contentType: type === "game" ? "game" : undefined,
      excluded,
      appStoreFrontend: isAppStoreFrontend(app.packages, appStoreFrontends) ? true : undefined,
      category,
      subcategory,
      iconUrl: pickRichField("iconUrl", app.packages, (pkg) => pkg.iconUrl),
      approxSizeBytes: pickRichField("approxSizeBytes", app.packages, (pkg) => pkg.approxSizeBytes),
      ...pickLicense(app.packages),
      developer: pickRichField("developer", app.packages, (pkg) => pkg.developer),
      publisher: pickRichField("publisher", app.packages, (pkg) => pkg.publisher),
      longDescription,
      ...pickScreenshots(app.packages),
      videos: pickRichField("videos", app.packages, (pkg) => pkg.videos),
      ageRating,
      ageBracket: ageBracket(ageRating?.value),
      brandColors: pickRichField("brandColors", app.packages, (pkg) => pkg.brandColors),
      kudos: pickRichField("kudos", app.packages, (pkg) => pkg.kudos),
      requirements: pickRichField("requirements", app.packages, (pkg) => pkg.requirements),
      permissions: pickRichField("permissions", app.packages, (pkg) => pkg.permissions),
      languages: pickLanguages(app.packages),
      lastUpdated: pickLastUpdated(app.packages),
      installsTotal: sumField(app.packages, (pkg) => pkg.installsTotal),
      installsLast7Days: sumField(app.packages, (pkg) => pkg.installsLast7Days),
      compatibilityWarnings: warnings.length > 0 ? warnings : undefined,
      rating: aggregateRating(app.packages),
      popularity: aggregatePopularity(app.packages),
      storeCollections: aggregateStoreCollections(app.packages),
      // Sources disagreeing with the publisher is what a page is for, not a doubt on the merge.
      dataConfidence: computeDataConfidence(listed, forceKeys),
    };
  });

  // Cross-app, so it has to run over the fully-built array rather than
  // per-app inside the map above — a component needs to look up its
  // already-enriched main app (and vice versa) by id.
  applySuites(apps, suiteOverrides);

  applyCompanionInheritance(apps);

  return apps;
}

// Build-variant and companion-package naming conventions, stripped to
// recover the base app's name: AUR/PPA binary rebuilds (`*-bin`),
// VCS/checkout build variants (`*-git`/`*-hg`/`*-svn`/`*-bzr`/`*-cvs`/
// `*-darcs`), AppImage repackages (`*-appimage`), and the
// companion-suffix conventions from filter/rules.ts's
// GUI_SECTION_EXCLUDE_PATTERNS (`*-data`/`*-common`/`*-plugins?`/
// `*-server`/`*-icons?` — 0ad-data next to 0ad, ardour-lv2-plugins next
// to ardour, bzflag-server next to bzflag). Conservative by construction:
// exactly ONE suffix is stripped, the remainder must match another
// app's name EXACTLY (case-insensitively), and only apps that resolved
// through some real signal serve as bases — the same same-name-same-app
// assumption the matching engine itself makes across sources
// (match-deny.json exists for the known collisions).
const COMPANION_SUFFIXES = [
  "-data",
  "-common",
  "-plugins",
  "-plugin",
  "-server",
  "-icons",
  "-bin",
  "-git",
  "-hg",
  "-svn",
  "-bzr",
  "-cvs",
  "-darcs",
  "-appimage",
];

/**
 * Fills the last "To Classify" gap that no per-package signal can ever
 * cover: companion/build-variant packages whose own metadata is silent
 * (nwchem-data rides section "science" but is excluded from
 * section-based category assignment by the companion-suffix gate; an
 * AUR `*-bin`/`*-git` rebuild carries nothing but a name and
 * description). Each is the same upstream app as its base — so it
 * inherits the base's category (and contentType when the base is a
 * game), never guessing one. Verified live against the real pool
 * (2026-09-03): 633 resolvable apps, every sampled pair a genuine
 * base/variant of the same project (audacity-plugins -> Audacity,
 * code-server -> code, bitwarden-server -> Bitwarden, deadbolt-bin ->
 * DEADBOLT, ...).
 */
export function applyCompanionInheritance(apps: CatalogApp[]): void {
  const classifiedByName = new Map<string, CatalogApp>();
  for (const app of apps) {
    if (app.category !== TO_CLASSIFY) classifiedByName.set(app.name.toLowerCase(), app);
  }
  for (const app of apps) {
    if (app.category !== TO_CLASSIFY) continue;
    const lower = app.name.toLowerCase();
    const suffix = COMPANION_SUFFIXES.find(
      (candidate) => lower.endsWith(candidate) && lower.length > candidate.length + 2,
    );
    if (!suffix) continue;
    const base = classifiedByName.get(lower.slice(0, -suffix.length));
    if (!base) continue;
    app.category = base.category;
    if (base.contentType === "game") app.contentType = "game";
  }
}
