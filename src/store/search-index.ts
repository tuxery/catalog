import type { AppRecord } from "./turso-client";

// What `app`'s free-text search finds and how it ranks, beyond an app's own
// name and description (tuxery/catalog's side of the search; the query and
// the scoring of the words typed live in `app`'s catalog.ts):
//
// - `search_keywords`: words an app should also be found by. Its category
//   and subcategory ("torrent" finds qBittorrent through "Torrents & P2P"),
//   its developer, its packages' names ("vscode"), and the hand-written
//   terms of `config/search-keywords.json` ("photoshop" finds GIMP,
//   "navigateur" finds the web browsers). A term written for one app ranks
//   it high; one written for a whole category only makes its apps findable.
// - `search_prominence`: how likely an app is the one somebody means, 0 to
//   100, whatever they typed. Without it the only order among the matches
//   was "shortest name containing the word first", which put `browsers` and
//   `browserify` above Firefox for "browser".
//
// Both are columns of `apps` (so an incremental publish diffs them like any
// other field) copied into the `apps_fts` search index, where `app` reads
// them: ranking inside the index reads one row per match, ranking through a
// join with `apps` would read two.

/** `meta` key naming the search index's layout, so `app` knows which query it can run (pinned to store-contract.json's `searchIndex`). */
export const SEARCH_INDEX_META_KEY = "searchIndex";

/**
 * The layout written below: 2 adds the `keywords` and `prominence` columns
 * to `apps_fts`. A store without the key is version 1 (id, name,
 * short_description only).
 */
export const SEARCH_INDEX_VERSION = 2;

/** `meta` key of the best-known apps' names, for "did you mean" and suggestions (pinned to store-contract.json's `searchSuggest`). */
export const SEARCH_SUGGEST_META_KEY = "searchSuggest";

/** How many apps `SEARCH_SUGGEST_META_KEY` lists. */
export const SEARCH_SUGGEST_SIZE = 4000;

/**
 * The search index. FTS5 with the `trigram` tokenizer (any substring of 3+
 * characters, see turso-client.ts' publishFull for its history), ignoring
 * diacritics so "editeur" finds "éditeur". `prominence` is carried, not
 * indexed: `app` sorts by it without reading `apps`.
 */
export function appsFtsSql(tableName: string): string {
  return `CREATE VIRTUAL TABLE ${tableName} USING fts5(id, name, short_description, keywords, prominence UNINDEXED, tokenize='trigram remove_diacritics 1', detail='full')`;
}

/** The index's columns, in `appsFtsSql`'s order. */
export const FTS_COLUMNS = "id, name, short_description, keywords, prominence";

/** The same columns read from `apps`: one statement fills or refreshes search rows, keeping `apps`' rowids. */
export const FTS_COLUMNS_FROM_APPS =
  "id, name, short_description, search_keywords, search_prominence";

/** `config/search-keywords.json`, as read by `src/pipeline/search-keywords.ts`. */
export interface SearchKeywordsConfig {
  /** Extra terms for every app of a category, by its label. */
  categories?: Readonly<Record<string, readonly string[]>>;
  /** Extra terms for every app of a subcategory, by `<category> > <subcategory>`. */
  subcategories?: Readonly<Record<string, readonly string[]>>;
  /** Extra terms for one app, by its id. */
  apps?: Readonly<Record<string, readonly string[]>>;
}

/** Separates two keywords: no search word contains it, so no match spans two of them. */
const KEYWORD_SEPARATOR = " | ";

/** Package names kept per app: past the first few they are variants of the same words. */
const MAX_PACKAGE_NAMES = 12;

/** Longest keyword text stored: a search row is read for every match. */
const MAX_KEYWORDS_LENGTH = 600;

function packageNames(app: AppRecord): string[] {
  const names: string[] = [];
  for (const pkg of app.packages) {
    const name = (pkg as { name?: unknown }).name;
    if (typeof name === "string" && name.length > 0) names.push(name);
  }
  return names;
}

/**
 * A category or subcategory shared by more apps than this is no keyword:
 * "Developer Tools" (30,000 apps) says nothing about one of them, and as a
 * keyword it would make every search for "tools" match them all, one row
 * read each. The terms `config/search-keywords.json` gives such a label are
 * dropped with it.
 */
export const MAX_APPS_PER_LABEL = 3000;

/**
 * The labels too broad to be keywords (`MAX_APPS_PER_LABEL`), categories by
 * their label and subcategories by `subcategoryKey`. "To Classify" is one
 * whatever its size: it is the absence of a category.
 */
export function broadLabels(apps: readonly AppRecord[]): Set<string> {
  const counts = new Map<string, number>();
  const count = (key: string): void => void counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const app of apps) {
    if (app.category === undefined) continue;
    count(app.category);
    if (app.subcategory !== undefined) count(subcategoryKey(app.category, app.subcategory));
  }
  const broad = new Set<string>([UNCLASSIFIED_CATEGORY]);
  for (const [key, size] of counts) if (size > MAX_APPS_PER_LABEL) broad.add(key);
  return broad;
}

/** The category of an app nothing could classify (the curator's fallback label). */
const UNCLASSIFIED_CATEGORY = "To Classify";

/** The subcategory's key in `SearchKeywordsConfig.subcategories`. */
export function subcategoryKey(category: string, subcategory: string): string {
  return `${category} > ${subcategory}`;
}

/** A keyword without the characters the keyword text gives a meaning to. */
function cleanTerm(term: string): string {
  return term
    .replaceAll(/[|[\]]/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/**
 * A term written for this very app in `config/search-keywords.json`, as
 * stored: between brackets, so `app` can tell "this app was picked for this
 * term" (GIMP for `[photoshop]`) from a word that only describes where the
 * app sits (every app of Graphics & Design has that label). Pinned to
 * store-contract.json's `searchIndex.pickedKeyword`.
 */
export function pickedKeyword(term: string): string {
  return `[${term}]`;
}

/**
 * The words an app is found by beyond its name and short description, as
 * one string, or `null` when it has none: first the terms picked for it
 * (`pickedKeyword`), then its subcategory and category with their terms
 * (unless too broad, see `broadLabels`),
 * its developer and its packages' names. A developer or package name the
 * id, name or description already contains is left out: it matches there.
 */
export function searchKeywords(
  app: AppRecord,
  config: SearchKeywordsConfig = {},
  /** Labels left out, see `broadLabels`. */
  broad: ReadonlySet<string> = new Set(),
): string | null {
  const own = `${app.id} ${app.name} ${app.shortDescription}`.toLowerCase();
  const terms: string[] = [];
  const seen = new Set<string>();
  const add = (term: string | undefined, options: { picked?: boolean; skipOwn?: boolean } = {}) => {
    const cleaned = term === undefined ? "" : cleanTerm(term);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key) || (options.skipOwn && own.includes(key))) return;
    seen.add(key);
    terms.push(options.picked ? pickedKeyword(cleaned) : cleaned);
  };

  for (const term of config.apps?.[app.id] ?? []) add(term, { picked: true });
  if (app.category !== undefined) {
    const subcategory =
      app.subcategory === undefined ? undefined : subcategoryKey(app.category, app.subcategory);
    if (subcategory !== undefined && !broad.has(subcategory)) {
      add(app.subcategory);
      for (const term of config.subcategories?.[subcategory] ?? []) add(term);
    }
    if (!broad.has(app.category)) {
      add(app.category);
      for (const term of config.categories?.[app.category] ?? []) add(term);
    }
  }
  add(app.developer, { skipOwn: true });
  for (const name of packageNames(app).slice(0, MAX_PACKAGE_NAMES)) add(name, { skipOwn: true });

  let text = "";
  for (const term of terms) {
    const next = text ? `${text}${KEYWORD_SEPARATOR}${term}` : term;
    if (next.length > MAX_KEYWORDS_LENGTH) break;
    text = next;
  }
  return text || null;
}

/**
 * Sources whose packages are desktop apps by construction: a Flatpak, a
 * snap or an AppImage is something a person installs and opens, where a
 * distribution's repository also lists every library and command-line tool.
 */
const DESKTOP_SOURCES = new Set(["flatpak-flathub", "snap-snapcraft", "appimage", "appimagehub"]);

function hasDesktopPackage(app: AppRecord): boolean {
  return app.packages.some((pkg) => {
    const source = (pkg as { source?: unknown }).source;
    return typeof source === "string" && DESKTOP_SOURCES.has(source);
  });
}

/** Ratings at which the rating signal is full: Firefox has ~2,400, a well-known app a few hundred. */
const RATINGS_FOR_FULL_SIGNAL = 1000;

/**
 * How likely an app is the one somebody searching means, 0 to 100. The
 * site is for people who want an app to open, not a library to link, so
 * `popularity` alone can't be it: its top is xz, coreutils and bash (what
 * every system has installed), far above any browser.
 *
 * - up to 40 for `popularity` (0-1, the mean of the sources' usage ranks);
 * - up to 30 for being a desktop app: known to have a window (12), an icon
 *   (8), screenshots (5), a Flatpak, snap or AppImage (5);
 * - up to 25 for the number of user ratings, on a log scale (10 ratings 8,
 *   100 ratings 17, 1,000 or more 25): only apps people open get rated;
 * - 5 for an app of the homepage's must-have row or of a store's own
 *   collection (Flathub verified, Snapcraft featured).
 *
 * Firefox scores 99, Kdenlive 88, Google Chrome 67, xz 40, browserify 18.
 * A whole number: a small move in a usage rank then changes no row.
 */
export function searchProminence(app: AppRecord, mustHaveIds: ReadonlySet<string>): number {
  let score = (app.popularity ?? 0) * 40;
  if (app.kind === "gui") score += 12;
  if (app.iconUrl !== undefined) score += 8;
  if ((app.screenshots?.length ?? 0) > 0) score += 5;
  if (hasDesktopPackage(app)) score += 5;
  const ratings = app.rating?.count ?? 0;
  if (ratings > 0) {
    score += 25 * Math.min(1, Math.log10(1 + ratings) / Math.log10(1 + RATINGS_FOR_FULL_SIGNAL));
  }
  if (mustHaveIds.has(app.id) || (app.storeCollections?.length ?? 0) > 0) score += 5;
  return Math.round(Math.min(100, score));
}

/** One app's search fields, as its two `apps` columns. */
export interface SearchFields {
  keywords: string | null;
  prominence: number;
}

/** How many of them, from the top, also carry their icon: what a suggestion shows beside the name. Past that the list is only compared with typos. */
export const SEARCH_SUGGEST_ICONS = 2000;

/**
 * One app of the list: id, name, the label of where it sits (subcategory,
 * else category, else ""), its icon when it is among the first
 * `SEARCH_SUGGEST_ICONS` and has one, and the terms picked for it in
 * `config/search-keywords.json` when it has some (the icon is then "" for
 * an app without one, so the terms keep their place).
 */
export type SearchSuggestEntry =
  | [string, string, string]
  | [string, string, string, string]
  | [string, string, string, string, string[]];

/**
 * The best-known apps, most prominent first: what `app` compares a search
 * without result against ("firefx": did you mean Firefox?) and what it
 * suggests while somebody types, with an icon and a label for the ones most
 * likely to be shown. Among apps of the same name (a few products share
 * one) only the most prominent is kept.
 *
 * The terms picked for an app go with it: the full search ranks Firefox
 * first for "browser" and GIMP for "photoshop" because the keyword file
 * says so, and a suggestion that only knew the names offered "DB Browser
 * for SQLite" and nothing.
 */
export function computeSearchSuggest(
  apps: readonly AppRecord[],
  prominence: ReadonlyMap<string, number>,
  options: {
    /** How many apps to list. */
    size?: number;
    /** How many of them, from the top, carry their icon. */
    icons?: number;
    /** `SearchKeywordsConfig.apps`: the terms picked for an app, by its id. */
    pickedTerms?: Readonly<Record<string, readonly string[]>>;
  } = {},
): SearchSuggestEntry[] {
  const { size = SEARCH_SUGGEST_SIZE, icons = SEARCH_SUGGEST_ICONS, pickedTerms = {} } = options;
  const ranked = apps.map((app) => ({ app, score: prominence.get(app.id) ?? 0 }));
  // Stable across publishes: ties by id, never by the dataset's order. A
  // fresh array, sorted in place (toSorted() needs ES2023, see turso-client.ts).
  // eslint-disable-next-line unicorn/no-array-sort
  ranked.sort((a, b) => b.score - a.score || (a.app.id < b.app.id ? -1 : 1));
  const names = new Set<string>();
  const out: SearchSuggestEntry[] = [];
  for (const { app } of ranked) {
    const key = app.name.toLowerCase();
    if (names.has(key)) continue;
    names.add(key);
    const label =
      app.category === undefined || app.category === UNCLASSIFIED_CATEGORY
        ? ""
        : (app.subcategory ?? app.category);
    const icon = out.length < icons ? app.iconUrl : undefined;
    const terms = [...new Set((pickedTerms[app.id] ?? []).map(cleanTerm).filter(Boolean))];
    if (terms.length > 0) out.push([app.id, app.name, label, icon ?? "", terms]);
    else if (icon === undefined) out.push([app.id, app.name, label]);
    else out.push([app.id, app.name, label, icon]);
    if (out.length >= size) break;
  }
  return out;
}
