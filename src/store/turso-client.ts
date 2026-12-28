import { chunk } from "helpers4/array";
import { retry } from "helpers4/promise";
import { createClient, type Client } from "@libsql/client";
import {
  beginPublish,
  deleteStaleMeta,
  endPublish,
  inspectLiveStore,
  publishIncremental,
  upsertMetaInBatches,
  type PublishReport,
} from "./incremental";
import { packageOwners, updateAliases, type AliasReport } from "./id-aliases";
import {
  appsFtsSql,
  broadLabels,
  computeSearchSuggest,
  FTS_COLUMNS,
  FTS_COLUMNS_FROM_APPS,
  SEARCH_INDEX_META_KEY,
  SEARCH_INDEX_VERSION,
  SEARCH_SUGGEST_META_KEY,
  searchKeywords,
  searchProminence,
  type SearchFields,
  type SearchKeywordsConfig,
} from "./search-index";

export type { PublishReport } from "./incremental";

/**
 * A published app record — structurally compatible with the curator module's
 * `CatalogApp`, kept local so this package has no dependency on curator's
 * types (mirrors the app/catalog split already used elsewhere: no shared
 * import, callers just need to match the shape).
 */
export interface AppRecord {
  id: string;
  name: string;
  shortDescription: string;
  longDescription?: string;
  homepage?: string;
  /** "gui" when at least one source package has positive evidence of a launchable GUI app — see `CatalogApp.kind`'s doc comment for how narrow this signal still is. */
  kind?: "gui";
  /** "game" when at least one source package has positive evidence of being a game — see `CatalogApp.contentType`'s doc comment. */
  contentType?: "game";
  /** `true` for known app-store/package-manager frontends (GNOME Software, KDE Discover, ...) — see `CatalogApp.appStoreFrontend`'s doc comment. */
  appStoreFrontend?: boolean;
  category?: string;
  /** See `CatalogApp.subcategory`. Never contains ":" (it ends a meta key). */
  subcategory?: string;
  developer?: string;
  publisher?: string;
  license?: string;
  /** See `CatalogApp.licenseSpdx`. */
  licenseSpdx?: string;
  /** See `CatalogApp.licenseKind`. */
  licenseKind?: "free" | "proprietary";
  iconUrl?: string;
  approxSizeBytes?: number;
  changelog?: string;
  requirements?: string;
  /** The most recent release date across member packages, when at least one has one — see `CatalogApp.lastUpdated`'s doc comment. */
  lastUpdated?: string;
  rating?: { average: number; count: number };
  /** Trending/popularity signal (0-1), when at least one source has one — see `CatalogApp.popularity`'s doc comment. */
  popularity?: number;
  aiFeatures?: boolean;
  inAppPurchases?: boolean;
  gdprCompliant?: boolean;
  ageRating?: { system: string; value: string };
  /** See `CatalogApp.ageBracket`: 3, 7, 12, 16 or 18, absent when unrated. */
  ageBracket?: number;
  languages?: string[];
  screenshots?: string[];
  /** See `CatalogApp.screenshotsOrigin`. */
  screenshotsOrigin?: { source: string } | { page: string; automatic?: true };
  /** See `CatalogApp.links`. */
  links?: Record<string, string>;
  /** See `CatalogApp.releases`. */
  releases?: Array<{ version: string; date?: string }>;
  videos?: string[];
  reviews?: Array<{ author: string; text: string; rating: number }>;
  features?: string[];
  permissions?: string[];
  editorialTags?: string[];
  /** Upstream store collections this app appears in (Flathub's verified/recently-added/recently-updated, Snapcraft's featured) — see `CatalogApp.storeCollections`'s doc comment. Distinct from `editorialTags` above (Tuxery's own manual curation). */
  storeCollections?: string[];
  /** Lifetime + last-7-day install counts (Flathub's own stats API today) — see `CatalogApp.installsTotal`/`installsLast7Days` doc comments. */
  installsTotal?: number;
  installsLast7Days?: number;
  /** Software-suite membership (a bundled "main" app plus its separately-installable "component" apps) — see `CatalogApp.suite`'s doc comment. */
  suite?: {
    id: string;
    name: string;
    role: "main" | "component";
    components?: { id: string; name: string }[];
    mainApp?: { id: string; name: string };
  };
  /** Known packaging-format compatibility issues, each scoped to the one source it affects — see `CatalogApp.compatibilityWarnings`'s doc comment. */
  compatibilityWarnings?: {
    source: string;
    severity: "warning" | "info";
    issue: string;
    fix?: string;
  }[];
  /** Deterministic data-confidence signals (name/license agreement across sources, a manual match-force verification) — see `CatalogApp.dataConfidence`'s doc comment. Always present, same "empty signals, not an absent field" discipline. */
  dataConfidence: {
    score: number;
    signals: Array<{ signal: string; delta: number; detail: string }>;
  };
  packages: unknown[];
  /** Companions listed on this product's page, capped per kind, and their full counts per kind — see `CatalogApp.companions`/`companionCounts`. */
  companions?: unknown[];
  companionCounts?: Record<string, number>;
  /** Forks, successors, wrappers, ... both directions — see `CatalogApp.relations`. */
  relations?: unknown[];
  /** Brand colors per color scheme (`#rrggbb`) — see `CatalogApp.brandColors`. */
  brandColors?: { light?: string; dark?: string };
  /** AppStream kudos as stated — see `CatalogApp.kudos`. */
  kudos?: string[];
}

/** Same shape as the pipeline's `BuildInfo`, local like `AppRecord`. */
export interface BuildInfo {
  catalog?: { commit: string; date: string };
  sources?: { oldest: string; newest: string };
}

export interface TursoDataset {
  generatedAt: string;
  /** Written to `meta.buildInfo` as JSON for the site's footer. Absent on a dataset built before it existed. */
  buildInfo?: BuildInfo;
  /** Written to `meta.sourceTerms` as JSON: `config/source-terms.json`, rendered by `app`'s per-source pages. */
  sourceTerms?: unknown;
  /**
   * The homepage's must-have apps in display order
   * (`config/home-must-have.json`), published as the `MUST_HAVE_LISTING`
   * listing; ids the dataset doesn't list are left out.
   */
  mustHaveIds?: readonly string[];
  /**
   * Extra words apps are found by (`config/search-keywords.json`), folded
   * into each app's `search_keywords`: see search-index.ts.
   */
  searchKeywords?: SearchKeywordsConfig;
  apps: AppRecord[];
}

export interface TursoConfig {
  /** A `libsql://...` URL for the real hosted DB, `http://127.0.0.1:8080` for a local `turso dev` server, or `file:...` for a local file (Node only). */
  url: string;
  authToken?: string;
}

export interface PublishOptions {
  /** Rebuild every table and index even when an incremental publish could run (`pnpm seed --full`). */
  full?: boolean;
  /**
   * Throw, before writing anything, when an incremental publish can't run
   * and `full` wasn't asked for. A full publish writes ~17 rows per app
   * (~1.7M for 100k apps) against a 10M monthly quota: on 2026-10-12 two of
   * them ran unasked (preview and prod had older columns) and blocked
   * writes for the rest of the month. `pnpm seed --preview`/`--prod` set
   * this; a local publish doesn't.
   */
  refuseFull?: boolean;
}

export interface TursoClient {
  /**
   * Incremental when the live store's schema matches this code's (see
   * incremental.ts), full otherwise or with `options.full`.
   */
  publish(dataset: TursoDataset, options?: PublishOptions): Promise<PublishReport>;
}

const BATCH_SIZE = 500;

const INSERT_COLUMNS = [
  "id",
  "name",
  "short_description",
  "long_description",
  "homepage",
  "kind",
  "content_type",
  "app_store_frontend",
  "category",
  "developer",
  "publisher",
  "license",
  "license_spdx",
  "license_kind",
  "icon_url",
  "approx_size_bytes",
  "changelog",
  "requirements",
  "last_updated",
  "rating_average",
  "rating_count",
  "popularity",
  "ai_features",
  "in_app_purchases",
  "gdpr_compliant",
  "age_rating_system",
  "age_rating_value",
  "languages_json",
  "screenshots_json",
  "links_json",
  "releases_json",
  "videos_json",
  "reviews_json",
  "features_json",
  "permissions_json",
  "editorial_tags_json",
  "store_collections_json",
  "installs_total",
  "installs_last_7_days",
  "suite_json",
  "compat_warnings_json",
  "data_confidence_json",
  "packages_json",
  "companions_json",
  "companion_counts_json",
  "relations_json",
  // Appended: a column added later is added in place by an incremental
  // publish (see incremental.ts), which needs it after the existing ones.
  "brand_colors_json",
  "kudos_json",
  "age_bracket",
  "subcategory",
  "screenshots_origin_json",
  "search_keywords",
  "search_prominence",
];

function appsTableSql(tableName: string): string {
  return `
    CREATE TABLE ${tableName} (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_description TEXT NOT NULL,
      long_description TEXT,
      homepage TEXT,
      kind TEXT,
      content_type TEXT,
      app_store_frontend INTEGER,
      category TEXT,
      developer TEXT,
      publisher TEXT,
      license TEXT,
      license_spdx TEXT,
      license_kind TEXT,
      icon_url TEXT,
      approx_size_bytes INTEGER,
      changelog TEXT,
      requirements TEXT,
      last_updated TEXT,
      rating_average REAL,
      rating_count INTEGER,
      popularity REAL,
      ai_features INTEGER,
      in_app_purchases INTEGER,
      gdpr_compliant INTEGER,
      age_rating_system TEXT,
      age_rating_value TEXT,
      languages_json TEXT,
      screenshots_json TEXT,
      links_json TEXT,
      releases_json TEXT,
      videos_json TEXT,
      reviews_json TEXT,
      features_json TEXT,
      permissions_json TEXT,
      editorial_tags_json TEXT,
      store_collections_json TEXT,
      installs_total INTEGER,
      installs_last_7_days INTEGER,
      suite_json TEXT,
      compat_warnings_json TEXT,
      data_confidence_json TEXT NOT NULL,
      packages_json TEXT NOT NULL,
      companions_json TEXT,
      companion_counts_json TEXT,
      relations_json TEXT,
      brand_colors_json TEXT,
      kudos_json TEXT,
      age_bracket INTEGER,
      subcategory TEXT,
      screenshots_origin_json TEXT,
      search_keywords TEXT,
      search_prominence INTEGER
    )
  `;
}

// Every column `app`'s catalog.ts filters or sorts by at request time —
// without these, SQLite/libSQL has no way to satisfy any of
// browseApps/getCategories/getTrendingApps/getNewApps/
// getDownloadTrendingApps/getAppsByCategory except by scanning the ENTIRE
// `apps` table (168k+ rows) on every single call, since the table
// otherwise has no index beyond the implicit one on `id`. Real incident,
// found live 2026-09-03: this exact gap burned through Turso's 500M-row
// monthly read quota in 3 days across prod+dev — a single homepage load
// fires ~13 of these queries (getTrendingApps x2, getNewApps,
// getDownloadTrendingApps, getCategories x2, getAppsByCategory x7), each
// a full-table scan, so a few dozen page loads a day was enough. Indexed
// on the finished `apps` table right after the atomic rename swap below
// (not per-row during the bulk insert — building an index once over
// finished data is far cheaper than maintaining it across
// `INSERT_COLUMNS.length` rows one at a time), and specifically AFTER
// the swap rather than on `apps_next` before it: index names are global
// to the whole database in SQLite, not scoped per table, so building
// them on `apps_next` while the previous run's same-named indexes are
// still attached to the live `apps` table collides ("index ... already
// exists") on every publish after the first — real failure, found live
// 2026-09-03 when CI's second publish to preview hit exactly this.
// Building them after `apps_old` (carrying the stale names) is dropped
// in the same swap batch frees the names up first. Composite
// `(content_type, category)` covers
// `getCategories`'s `WHERE content_type = ? GROUP BY category` and
// `browseApps`'s combined content_type+category filter directly; the
// single-column ones cover every other WHERE/ORDER BY column on its own.
// Deliberately NOT indexing `packages_json` (the `source` filter's
// `LIKE '%"source":"..."%'` can't use a b-tree index at all with a
// leading wildcard) — that filter is scoped to the much lower-traffic
// `/sources/[id]/` pages, not the homepage hot path that caused this.
const APPS_INDEXES_SQL = [
  `CREATE INDEX idx_apps_category ON apps(category)`,
  `CREATE INDEX idx_apps_content_type ON apps(content_type)`,
  `CREATE INDEX idx_apps_content_type_category ON apps(content_type, category)`,
  `CREATE INDEX idx_apps_popularity ON apps(popularity)`,
  `CREATE INDEX idx_apps_last_updated ON apps(last_updated)`,
  `CREATE INDEX idx_apps_installs_last_7_days ON apps(installs_last_7_days)`,
  // browseApps's unfiltered default listing (`ORDER BY name ASC`, no
  // WHERE at all) had no index to satisfy that sort with — real cost,
  // found live via the Turso dashboard's query stats 2026-09-04: a single
  // unfiltered browse page paid a full ~168k-row scan-and-sort. Same class
  // of gap as the original six, just missed the first time because `name`
  // never appears in a WHERE clause, only ORDER BY.
  `CREATE INDEX idx_apps_name ON apps(name)`,
  // `kind` never got one of the original six either — `browseApps`'s
  // `interfaceFilter: "gui"` (`WHERE kind = 'gui'`) has been a full scan
  // since day one, just lower-traffic than the homepage queries that
  // triggered the 2026-09-03 incident so it didn't show up in that
  // investigation.
  `CREATE INDEX idx_apps_kind ON apps(kind)`,
  // Composites for getTrendingApps/getNewApps/getDownloadTrendingApps's
  // exact `WHERE <col> IS NOT NULL [AND content_type = ?] ORDER BY <col>
  // DESC` shape — without these, a typeFilter'd trending query resolves
  // the content_type half via idx_apps_content_type but still pays for a
  // temp B-tree sort on the filtered rows (verified live via EXPLAIN
  // QUERY PLAN, 2026-09-03, right after applying the six indexes above
  // directly to prod: already a massive improvement over a full scan,
  // but not fully index-order for these three). Free to add — pure DDL,
  // no runtime cost beyond a slightly larger table on disk, and this
  // repo just got burned once on "good enough" leaving read amplification
  // on the table, so closing the gap all the way rather than leaving it
  // partial.
  `CREATE INDEX idx_apps_content_type_popularity ON apps(content_type, popularity)`,
  `CREATE INDEX idx_apps_content_type_last_updated ON apps(content_type, last_updated)`,
  `CREATE INDEX idx_apps_content_type_installs_last_7_days ON apps(content_type, installs_last_7_days)`,
  // `getAppsByCategory`'s `WHERE category = ? ORDER BY popularity ... DESC`
  // shape — `idx_apps_category` alone resolves the filter but still pays
  // for a temp B-tree sort of every row in that category before LIMIT can
  // trim it. Found live in Turso's own query stats after the read quota
  // was fully exhausted 2026-09-11: this exact query averaged ~1,940 rows
  // read per call (one category's worth) across 177 calls — the single
  // biggest per-call gap left after the 2026-09-03/04 index rounds, which
  // covered every other WHERE/ORDER BY combination but missed this one
  // since `category` and `popularity` never appeared together before.
  `CREATE INDEX idx_apps_category_popularity ON apps(category, popularity)`,
  // `browseApps`'s category listing (`WHERE [content_type IS NULL / = 'game'
  // AND] category = ? ORDER BY name ASC|DESC LIMIT 30 OFFSET ?`): the count
  // is precomputed, but the page itself is still a live query, and with no
  // `name` in a category index it sorted the whole category in a temp
  // B-tree (Developer Tools: ~26k rows) for every page. Top read cost in
  // `turso db inspect prod --queries` on 2026-10-11 (~380k rows read).
  `CREATE INDEX idx_apps_category_name ON apps(category, name)`,
  `CREATE INDEX idx_apps_content_type_category_name ON apps(content_type, category, name)`,
  // No index for `/browse`'s "free software only" filter (`license_kind =
  // 'free'`): over half the apps are free, so walking the name indexes above
  // and skipping the others reads about twice a page's rows, while each
  // index costs ~100k rows written per publish (`pnpm seed --measure`,
  // 2026-10-11).
];

interface CategoryCount {
  category: string;
  count: number;
}

/**
 * Counts apps per category, highest first — mirrors `app`'s `getCategories`
 * SQL (`GROUP BY category ORDER BY count DESC`) exactly, computed here in
 * memory from the same `dataset.apps` already being written, rather than
 * making `app` re-derive it with a live `COUNT(*)` query. That query was
 * effectively a full-table scan under `typeFilter: "app"` (`WHERE
 * content_type IS NULL` matches nearly the entire catalog, so the index
 * barely narrows it) — found live in Turso's query stats as the single
 * largest read cost by far once the quota was fully exhausted 2026-09-11:
 * ~165,600 rows read per call, 4.14M rows for just 25 calls in one sample
 * window. `getStats` already reads its totals from `meta` instead of
 * `COUNT(*)`-ing `apps` at request time (see its own doc comment) —
 * `getCategories` just never got the same treatment when it was added.
 */
function countByCategory(apps: AppRecord[]): CategoryCount[] {
  const counts = new Map<string, number>();
  for (const app of apps) {
    const category = app.category ?? "";
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  const result = [...counts.entries()].map(([category, count]) => ({ category, count }));
  // A freshly built local array, not aliased anywhere else — safe to sort
  // in place. `toSorted()` (no-array-sort's suggested fix) needs ES2023,
  // this repo targets ES2022 (tsconfig.json's `lib`).
  // eslint-disable-next-line unicorn/no-array-sort
  result.sort((a, b) => b.count - a.count);
  return result;
}

// `app`'s `TRENDING_PAGE_SIZE`/`CATEGORY_PREVIEW_SIZE` (src/catalog.ts): both
// sides are pinned to `listingSizes` in store-contract.json
// (store-contract.spec.ts here), the two repos sharing no package.
const TRENDING_PAGE_SIZE = 60;
const CATEGORY_PREVIEW_SIZE = 12;

/** The homepage's hand-picked row (`TursoDataset.mustHaveIds`), `app`'s `MUST_HAVE`: pinned to store-contract.json's `mustHaveListing`. */
export const MUST_HAVE_LISTING = "mustHave";

/** The homepage's "Games for the whole family" row: pinned to store-contract.json's `familyGamesListing`. */
export const FAMILY_GAMES_LISTING = "familyGames";

/** Its length: the 16 cards the homepage row shows, and a few to spare. */
const FAMILY_GAMES_SIZE = 24;

type ListingTypeFilter = "all" | "game" | "app";

// icon_url only, not screenshots too — real bug in `app`'s side (the
// previous home of this filter, before these listings moved here), found
// live once the homepage's Trending row split into per-type (games/apps)
// rows: `AppCard` has no `screenshots` prop and never renders one, so a
// screenshot-only app admitted by a broader "has *some* visual asset"
// filter rendered as a bare placeholder-icon card anyway — the exact
// thing the filter was supposed to prevent. Verified live: 1,386 of the
// 21,844 popularity-scored apps have a real icon (mostly AUR's own
// usage-frequency signal, a source with no icon data at all) — still
// comfortably enough for every trending bucket and every homepage
// category row.
function hasVisualAsset(app: AppRecord): boolean {
  return app.iconUrl !== undefined;
}

function matchesTypeFilter(app: AppRecord, typeFilter: ListingTypeFilter): boolean {
  if (typeFilter === "game") return app.contentType === "game";
  if (typeFilter === "app") return app.contentType !== "game";
  return true;
}

function hasPackageFromSource(app: AppRecord, source: string): boolean {
  return app.packages.some((pkg) => (pkg as { source?: unknown }).source === source);
}

/** Every category actually present in this dataset — no import of curator's closed label lists needed, and self-maintaining if that list ever changes. */
function distinctCategories(apps: AppRecord[]): string[] {
  return [
    ...new Set(
      apps
        .map((app) => app.category)
        .filter((category): category is string => category !== undefined),
    ),
  ];
}

/** Every source actually present in this dataset's packages — same "derive from data, don't import/duplicate the enum" reasoning as `distinctCategories`. */
function distinctSources(apps: AppRecord[]): string[] {
  const sources = new Set<string>();
  for (const app of apps) {
    for (const pkg of app.packages) {
      const source = (pkg as { source?: unknown }).source;
      if (typeof source === "string") sources.add(source);
    }
  }
  return [...sources];
}

function sortInPlace<T>(items: T[], compare: (a: T, b: T) => number): T[] {
  // A freshly filtered array (Array#filter always returns a new one, never
  // aliased elsewhere), safe to sort in place — toSorted() needs ES2023,
  // this repo targets ES2022 (same reasoning as `countByCategory` above).
  // eslint-disable-next-line unicorn/no-array-sort
  items.sort(compare);
  return items;
}

function topIds(
  apps: AppRecord[],
  predicate: (app: AppRecord) => boolean,
  compare: (a: AppRecord, b: AppRecord) => number,
  limit: number,
): string[] {
  return sortInPlace(apps.filter(predicate), compare)
    .slice(0, limit)
    .map((app) => app.id);
}

function byPopularityDesc(a: AppRecord, b: AppRecord): number {
  return (b.popularity ?? 0) - (a.popularity ?? 0);
}

function byLastUpdatedDesc(a: AppRecord, b: AppRecord): number {
  const aValue = a.lastUpdated ?? "";
  const bValue = b.lastUpdated ?? "";
  return aValue === bValue ? 0 : aValue < bValue ? 1 : -1;
}

/**
 * When `source` last updated `app`, as a timestamp: the newest date among
 * that source's packages, the project's own release date (`lastUpdated`,
 * AppStream's newest `<release>`) or else the package's build or upload
 * date (`builtAt`: an RPM or Arch build, a snap revision, an AUR upload).
 * Dates in the future (a packager's typo) are ignored. Pure.
 */
export function sourceUpdatedAt(app: AppRecord, source: string, now: number): number | undefined {
  let newest: number | undefined;
  for (const pkg of app.packages as {
    source?: unknown;
    lastUpdated?: unknown;
    builtAt?: unknown;
  }[]) {
    if (pkg.source !== source) continue;
    const raw = pkg.lastUpdated ?? pkg.builtAt;
    const time = typeof raw === "string" ? Date.parse(raw) : Number.NaN;
    if (Number.isNaN(time) || time > now) continue;
    if (newest === undefined || time > newest) newest = time;
  }
  return newest;
}

function byInstallsLast7DaysDesc(a: AppRecord, b: AppRecord): number {
  return (b.installsLast7Days ?? 0) - (a.installsLast7Days ?? 0);
}

// Mirrors app's `getAppsByCategory` ORDER BY `popularity IS NULL, popularity
// DESC, name ASC` — unscored apps sort last rather than being excluded, so
// every category still shows something even with zero scored apps in it.
function byCategoryPreviewOrder(a: AppRecord, b: AppRecord): number {
  const aScored = a.popularity !== undefined;
  const bScored = b.popularity !== undefined;
  if (aScored !== bScored) return aScored ? -1 : 1;
  if (aScored && bScored && a.popularity !== b.popularity) {
    return (b.popularity as number) - (a.popularity as number);
  }
  return a.name === b.name ? 0 : a.name < b.name ? -1 : 1;
}

/**
 * Precomputes every bounded "listing" query `app`'s catalog.ts used to run
 * live at request time — trending/new/download-trending (3 `typeFilter`
 * variants each), per-category previews (one per real category, ~27
 * today), per-source trending and recently updated (one each per
 * source actually present in this dataset, ~25 today, see
 * `sourceUpdatedAt`), the homepage's hand-picked must-haves
 * (`mustHaveIds`, in their own order, icon or not), and its games rated
 * for all ages (bracket 3, docs/age-ratings.md), most popular first. Each has a small, closed parameter space that
 * only changes when this dataset republishes (manual, infrequent) — the
 * same "precompute once here instead of aggregating live on every
 * request" fix as `countByCategory` above, extended to the rest of the
 * homepage's query set once `getCategories` (by far the largest cost)
 * proved the pattern live in Turso's query stats 2026-09-11. Second
 * largest cost in that same report, `getAppsByCategory`, is included here
 * too — `idx_apps_category_popularity` above already fixed its per-call
 * cost, but eliminating it outright is strictly better than reducing it.
 *
 * Stores an ordered array of app ids per key, not full `AppSummary`
 * objects — the parts of `AppSummary` derived from the full `packages`
 * array (`ratingsBySource`/`channels`/`verifiedSources`) stay in `app`'s
 * own `toSummary()`, not duplicated here across repos. `app` resolves
 * whichever ids this returns via a small, bounded `SELECT ... WHERE id IN
 * (...)` — a PK lookup, already cheap regardless of table size, same as
 * the existing `getAppsByIds`.
 */
function computeListingIds(
  apps: AppRecord[],
  mustHaveIds: readonly string[] = [],
): Record<string, string[]> {
  const typeFilters: ListingTypeFilter[] = ["all", "game", "app"];
  const ids: Record<string, string[]> = {};

  const listed = new Set(apps.map((app) => app.id));
  ids[MUST_HAVE_LISTING] = [...new Set(mustHaveIds)].filter((id) => listed.has(id));
  ids[FAMILY_GAMES_LISTING] = topIds(
    apps,
    (app) => app.contentType === "game" && app.ageBracket === 3 && hasVisualAsset(app),
    byCategoryPreviewOrder,
    FAMILY_GAMES_SIZE,
  );

  for (const typeFilter of typeFilters) {
    ids[`trending:${typeFilter}`] = topIds(
      apps,
      (app) =>
        app.popularity !== undefined && hasVisualAsset(app) && matchesTypeFilter(app, typeFilter),
      byPopularityDesc,
      TRENDING_PAGE_SIZE,
    );
    ids[`newApps:${typeFilter}`] = topIds(
      apps,
      (app) =>
        app.lastUpdated !== undefined && hasVisualAsset(app) && matchesTypeFilter(app, typeFilter),
      byLastUpdatedDesc,
      TRENDING_PAGE_SIZE,
    );
    ids[`downloadTrending:${typeFilter}`] = topIds(
      apps,
      (app) =>
        app.installsLast7Days !== undefined &&
        hasVisualAsset(app) &&
        matchesTypeFilter(app, typeFilter),
      byInstallsLast7DaysDesc,
      TRENDING_PAGE_SIZE,
    );
  }

  for (const category of distinctCategories(apps)) {
    ids[`categoryPreview:${category}`] = topIds(
      apps,
      (app) => app.category === category && hasVisualAsset(app),
      byCategoryPreviewOrder,
      CATEGORY_PREVIEW_SIZE,
    );
  }

  const now = Date.now();
  for (const source of distinctSources(apps)) {
    const updatedAt = new Map<string, number>();
    for (const app of apps) {
      const time = hasVisualAsset(app) ? sourceUpdatedAt(app, source, now) : undefined;
      if (time !== undefined) updatedAt.set(app.id, time);
    }
    ids[`recentlyUpdatedBySource:${source}`] = topIds(
      apps,
      (app) => updatedAt.has(app.id),
      (a, b) => (updatedAt.get(b.id) ?? 0) - (updatedAt.get(a.id) ?? 0),
      TRENDING_PAGE_SIZE,
    );
    ids[`trendingBySource:${source}`] = topIds(
      apps,
      (app) =>
        app.popularity !== undefined && hasVisualAsset(app) && hasPackageFromSource(app, source),
      byPopularityDesc,
      TRENDING_PAGE_SIZE,
    );
  }

  return ids;
}

/**
 * Every listing above, pre-rendered as the summary rows `app` would
 * otherwise fetch with `SELECT <SUMMARY_COLUMNS> FROM apps WHERE id IN
 * (...)` — stored under `listingRows:<listing key>` so a homepage row, the
 * /apps and /games trending grids or a source's trending row cost one
 * `meta` row read instead of one row per app (60 for a trending list).
 * Column names are `app`'s `SUMMARY_COLUMNS` (src/catalog.ts), both pinned to
 * store-contract.json's `summaryColumns`,
 * so `app` runs each row through its existing `toSummary()` unchanged —
 * the summary logic (ratings by source, builds, verified sources) stays
 * in `app` only. `packages_json` is cut down to the package fields
 * that logic reads: the popular apps these lists hold carry the largest
 * package lists in the dataset (~200 KB of `packages_json` for one
 * 60-app trending list, measured on the 2026-10-01 dataset), almost all
 * of it fields a card never shows.
 */
function toListingRow(app: AppRecord): Record<string, unknown> {
  return {
    id: app.id,
    name: app.name,
    short_description: app.shortDescription,
    icon_url: app.iconUrl ?? null,
    kind: app.kind ?? null,
    content_type: app.contentType ?? null,
    category: app.category ?? null,
    rating_average: app.rating?.average ?? null,
    rating_count: app.rating?.count ?? null,
    packages_json: JSON.stringify(app.packages.map(toListingPackage)),
  };
}

function toListingPackage(pkg: unknown): Record<string, unknown> {
  const { source, track, risk, flavors, rating, storeCollections } = pkg as {
    source?: unknown;
    track?: unknown;
    risk?: unknown;
    flavors?: unknown;
    rating?: unknown;
    storeCollections?: unknown;
  };
  const verified = Array.isArray(storeCollections) && storeCollections.includes("verified");
  return {
    source,
    ...(track === undefined ? {} : { track }),
    ...(risk === undefined ? {} : { risk }),
    ...(flavors === undefined ? {} : { flavors }),
    ...(rating === undefined ? {} : { rating }),
    ...(verified ? { storeCollections: ["verified"] } : {}),
  };
}

function computeListingRows(
  apps: AppRecord[],
  listingIds: Record<string, string[]>,
): Array<[string, string]> {
  const byId = new Map(apps.map((app) => [app.id, app]));
  return Object.entries(listingIds).map(([key, ids]): [string, string] => [
    `listingRows:${key}`,
    JSON.stringify(
      ids.flatMap((id) => {
        const app = byId.get(id);
        return app ? [toListingRow(app)] : [];
      }),
    ),
  ]);
}

// --- Browse: precomputed counts and per-source id lists ---------------
//
// `app`'s `browseApps` (the /browse page, no free-text query) paid two live
// scans per uncached page: a `COUNT(*)` under whatever filters are active,
// and — for the `source` filter, `packages_json LIKE '%"source":"X"%'`,
// leading wildcard, no index can help — the page listing itself, ~337k rows
// read per request (docs/turso-quota.md, tuxery/catalog#22 and #23).
// Filter dimensions here are closed sets (3 interface x 3 type x ~84
// categories x 30 sources), so everything is computed once at publish time
// from `dataset.apps` already in memory, and the request reads `meta`.
//
// Keys live under a *generation* (derived from the dataset's
// `generatedAt`) so a publish is atomic and can't leave stale answers: the
// bulk rows of the new generation are written first, invisible until the
// one `browseKeys` row — written inside the swap transaction, with the new
// `apps` table — points `app` at them; the previous generation is deleted
// afterwards. Without that, an upsert-only scheme would leave a count for a
// combination that dropped to zero (and `app` reads "no such key" as 0).
// A pre-generation dataset has no `browseKeys` row; `app` then falls back
// to its live queries, so neither repo has to deploy first.

/** Key of the one row that tells `app` which generation of browse keys is current, and how the id lists are chunked. */
const BROWSE_KEYS_META_KEY = "browseKeys";

/** Ids per `sourceIds:` chunk row (~11 KB each at ~22 bytes per id). Stored in `browseKeys`, so `app` never needs a mirrored constant. */
const SOURCE_IDS_CHUNK_SIZE = 500;

type InterfaceFilterValue = "all" | "gui" | "cli";

/** Format pinned by store-contract.json, which `app`'s `browse-keys.ts` follows too — both sides must agree on the exact string. `source`/`category` are `*` when the filter isn't set; the category comes last because it's the only part that may itself contain ":". */
function countKey(
  generation: string,
  interfaceFilter: InterfaceFilterValue,
  typeFilter: ListingTypeFilter,
  source: string,
  category: string,
): string {
  return `count:${generation}:${interfaceFilter}:${typeFilter}:${source}:${category}`;
}

/**
 * Same combination as `countKey`, counting only free-software apps
 * (`licenseKind: "free"`) — `/browse`'s "free software only" filter. A
 * separate prefix rather than a new segment, so `count:` keys and the app
 * code reading them stay as they are; `browseKeys.freeCounts` tells `app`
 * these exist. Format pinned by store-contract.json, like `app`'s `browse-keys.ts`.
 */
function freeCountKey(
  generation: string,
  interfaceFilter: InterfaceFilterValue,
  typeFilter: ListingTypeFilter,
  source: string,
  category: string,
): string {
  return `countFree:${generation}:${interfaceFilter}:${typeFilter}:${source}:${category}`;
}

/**
 * The "suitable for" ages `/browse` filters by: an app counts toward every
 * one at or above its `ageBracket` (`age_bracket <= ?` in `app`'s SQL). 18
 * isn't one, "suitable for adults" being every rated app. Pinned by
 * store-contract.json's `ageBrackets.filters`.
 */
export const AGE_FILTERS = [3, 7, 12, 16] as const;

/**
 * Same combination as `countKey` under a "suitable for" age (`AGE_FILTERS`),
 * all apps or free software only (`license`: `*` or `free`) — `/browse`'s
 * age filter, on its own or with "free software only". Unrated apps never
 * count: no rating isn't all ages. Written only when the source or the
 * category is unset: with both set, ~31k more keys (34.7k instead of 3.8k
 * on 2026-11-17's dataset) for a combination nobody links to, which `app`
 * counts live instead (one category's rows at most, through
 * `idx_apps_category`). `browseKeys.ageFilter` tells `app` these exist.
 * Format pinned by store-contract.json, like `app`'s `browse-keys.ts`.
 */
function ageCountKey(
  generation: string,
  age: number,
  license: "*" | "free",
  interfaceFilter: InterfaceFilterValue,
  typeFilter: ListingTypeFilter,
  source: string,
  category: string,
): string {
  return `countAge:${generation}:${age}:${license}:${interfaceFilter}:${typeFilter}:${source}:${category}`;
}

function sourcesOf(app: AppRecord): string[] {
  const sources = new Set<string>();
  for (const pkg of app.packages) {
    const source = (pkg as { source?: unknown }).source;
    if (typeof source === "string") sources.add(source);
  }
  return [...sources];
}

/**
 * Exact result count of every filter combination `browseApps` can build
 * from its bounded dimensions (interface, type, source, category — each
 * either unset or one value), non-empty combinations only: a missing key
 * means 0. One pass over the apps; each app bumps the 2 x 2 x 2 x
 * (1 + its sources) combinations it belongs to. ~4.1k keys on today's
 * 174k apps. `kind` is only ever "gui" or unset, so "cli" is "not gui"
 * (same equivalence `app`'s SQL relies on); an app without a category
 * only counts toward category-less combinations. A rated app also bumps
 * the same combinations under each "suitable for" age it meets
 * (`ageCountKey`), twice when it is free software.
 */
function computeBrowseCounts(apps: AppRecord[], generation: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const app of apps) {
    const interfaces: InterfaceFilterValue[] = ["all", app.kind === "gui" ? "gui" : "cli"];
    const types: ListingTypeFilter[] = ["all", app.contentType === "game" ? "game" : "app"];
    const sources = ["*", ...sourcesOf(app)];
    const categories = app.category === undefined ? ["*"] : ["*", app.category];
    const keyFns = app.licenseKind === "free" ? [countKey, freeCountKey] : [countKey];
    const licenses: Array<"*" | "free"> = app.licenseKind === "free" ? ["*", "free"] : ["*"];
    const bracket = app.ageBracket;
    const ages = bracket === undefined ? [] : AGE_FILTERS.filter((age) => bracket <= age);
    const bump = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const interfaceFilter of interfaces) {
      for (const typeFilter of types) {
        for (const source of sources) {
          for (const category of categories) {
            for (const keyFn of keyFns) {
              bump(keyFn(generation, interfaceFilter, typeFilter, source, category));
            }
            // A source and a category together: counted live (see `ageCountKey`).
            const ageKeyed = source === "*" || category === "*";
            for (const age of ageKeyed ? ages : []) {
              for (const license of licenses) {
                bump(
                  ageCountKey(
                    generation,
                    age,
                    license,
                    interfaceFilter,
                    typeFilter,
                    source,
                    category,
                  ),
                );
              }
            }
          }
        }
      }
    }
  }
  return counts;
}

/**
 * Orders by `name` exactly as SQLite's `ORDER BY name ASC` does — BINARY
 * collation, i.e. UTF-8 byte order, which differs from JavaScript's
 * UTF-16 code-unit comparison for characters outside the BMP (emoji
 * names) — with `id` as the tie-break SQL leaves undefined (21 names are
 * shared by several apps today), so the order is at least stable.
 */
function byNameAscThenId(a: { id: string; name: Buffer }, b: { id: string; name: Buffer }): number {
  return Buffer.compare(a.name, b.name) || Buffer.compare(Buffer.from(a.id), Buffer.from(b.id));
}

/**
 * For each source, the ids of every app with a package from it, in
 * `name ASC` order, cut into `SOURCE_IDS_CHUNK_SIZE`-id chunk rows
 * (`sourceIds:<generation>:<source>:<chunk>`). Ascending only: `name
 * DESC` is the same list read from the end, which `app` does itself
 * (needs the total, from the counts above), so the sort dimension doesn't
 * double the rows. `relevance` with no query is `name ASC` too.
 */
function computeSourceIdChunks(apps: AppRecord[], generation: string): Map<string, string[]> {
  const sorted = apps.map((app) => ({ id: app.id, name: Buffer.from(app.name), app }));
  // eslint-disable-next-line unicorn/no-array-sort
  sorted.sort(byNameAscThenId);

  const idsBySource = new Map<string, string[]>();
  for (const { id, app } of sorted) {
    for (const source of sourcesOf(app)) {
      const ids = idsBySource.get(source);
      if (ids) ids.push(id);
      else idsBySource.set(source, [id]);
    }
  }

  const chunks = new Map<string, string[]>();
  for (const [source, ids] of idsBySource) {
    chunk(ids, SOURCE_IDS_CHUNK_SIZE).forEach((part, index) => {
      chunks.set(`sourceIds:${generation}:${source}:${index}`, part);
    });
  }
  return chunks;
}

/** Format pinned by store-contract.json, like `app`'s `browse-keys.ts`. */
function ageIdsChunkKey(
  generation: string,
  age: number,
  typeFilter: ListingTypeFilter,
  index: number,
): string {
  return `ageIds:${generation}:${age}:${typeFilter}:${index}`;
}

/**
 * For each "suitable for" age (`AGE_FILTERS`), all types, games and
 * apps, the ids of the rated apps that meet it, in `name ASC` order and
 * chunked like `sourceIds:` (`ageIdsChunkKey`): `/browse/?age=7`, with
 * or without a type, reads its page from here. Live, that page walks
 * `idx_apps_name` skipping the ~97% unrated apps (7,052 rows read for
 * page 50, 2026-11-17), or sorts every game for a games page (6,324),
 * and an `age_bracket` index would force a full publish. ~28k ids, ~60
 * rows.
 */
function computeAgeIdChunks(apps: AppRecord[], generation: string): Map<string, string[]> {
  const sorted = apps
    .filter((app) => app.ageBracket !== undefined)
    .map((app) => ({ id: app.id, name: Buffer.from(app.name), app }));
  // eslint-disable-next-line unicorn/no-array-sort
  sorted.sort(byNameAscThenId);

  const lists = new Map<string, { age: number; typeFilter: ListingTypeFilter; ids: string[] }>();
  for (const { id, app } of sorted) {
    const bracket = app.ageBracket ?? Infinity;
    const types: ListingTypeFilter[] = ["all", app.contentType === "game" ? "game" : "app"];
    for (const age of AGE_FILTERS.filter((filter) => bracket <= filter)) {
      for (const typeFilter of types) {
        const listKey = `${age}:${typeFilter}`;
        const list = lists.get(listKey);
        if (list) list.ids.push(id);
        else lists.set(listKey, { age, typeFilter, ids: [id] });
      }
    }
  }

  const chunks = new Map<string, string[]>();
  for (const { age, typeFilter, ids } of lists.values()) {
    chunk(ids, SOURCE_IDS_CHUNK_SIZE).forEach((part, index) => {
      chunks.set(ageIdsChunkKey(generation, age, typeFilter, index), part);
    });
  }
  return chunks;
}

interface SubcategoryCount {
  category: string;
  subcategory: string;
  count: number;
}

/**
 * Apps per subcategory, grouped by category (in `countByCategory`'s
 * order, largest first) and largest first inside each: the chips a
 * category page shows and the lists `/categories` links to. Apps with no
 * subcategory aren't counted here; their category's own count has them.
 */
function countBySubcategory(apps: AppRecord[]): SubcategoryCount[] {
  const categoryOrder = new Map(
    countByCategory(apps).map(({ category }, index) => [category, index]),
  );
  const counts = new Map<string, SubcategoryCount>();
  for (const app of apps) {
    if (app.category === undefined || app.subcategory === undefined) continue;
    const key = `${app.category}:${app.subcategory}`;
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { category: app.category, subcategory: app.subcategory, count: 1 });
  }
  const result = [...counts.values()];
  // eslint-disable-next-line unicorn/no-array-sort
  result.sort(
    (a, b) =>
      (categoryOrder.get(a.category) ?? 0) - (categoryOrder.get(b.category) ?? 0) ||
      b.count - a.count ||
      a.subcategory.localeCompare(b.subcategory),
  );
  return result;
}

/**
 * Format pinned by store-contract.json, like `app`'s `browse-keys.ts`:
 * the result count of a subcategory under the other `/browse` filters
 * but source (`*` when unset). Labels never contain ":", so the category
 * and the subcategory can both close the key.
 */
export function subcategoryCountKey(
  generation: string,
  interfaceFilter: InterfaceFilterValue,
  typeFilter: ListingTypeFilter,
  license: "*" | "free",
  age: number | "*",
  category: string,
  subcategory: string,
): string {
  return `countSub:${generation}:${interfaceFilter}:${typeFilter}:${license}:${age}:${category}:${subcategory}`;
}

/**
 * Every `subcategoryCountKey` with a non-zero count. A source filter
 * together with a subcategory is counted live in `app` (one category's
 * rows at most), as an age filter with a source and a category is: per
 * source it would be ~45k more keys for links nobody follows. ~9k keys
 * on the 2026-11-18 dataset.
 */
function computeSubcategoryCounts(apps: AppRecord[], generation: string): Map<string, number> {
  const counts = new Map<string, number>();
  const bump = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const app of apps) {
    if (app.category === undefined || app.subcategory === undefined) continue;
    const interfaces: InterfaceFilterValue[] = ["all", app.kind === "gui" ? "gui" : "cli"];
    const types: ListingTypeFilter[] = ["all", app.contentType === "game" ? "game" : "app"];
    const licenses: Array<"*" | "free"> = app.licenseKind === "free" ? ["*", "free"] : ["*"];
    const bracket = app.ageBracket;
    const ages: Array<number | "*"> = [
      "*",
      ...(bracket === undefined ? [] : AGE_FILTERS.filter((age) => bracket <= age)),
    ];
    for (const interfaceFilter of interfaces) {
      for (const typeFilter of types) {
        for (const license of licenses) {
          for (const age of ages) {
            bump(
              subcategoryCountKey(
                generation,
                interfaceFilter,
                typeFilter,
                license,
                age,
                app.category,
                app.subcategory,
              ),
            );
          }
        }
      }
    }
  }
  return counts;
}

/** Format pinned by store-contract.json, like `app`'s `browse-keys.ts`. */
export function subcategoryIdsChunkKey(
  generation: string,
  index: number,
  category: string,
  subcategory: string,
): string {
  return `subcategoryIds:${generation}:${index}:${category}:${subcategory}`;
}

/**
 * For each subcategory, the ids of its apps in `byPopularFirst` order,
 * chunked like `categoryIds:` (`subcategoryIdsChunkKey`): a subcategory
 * page with no other filter reads its page from here. `apps` has no
 * subcategory index (adding one would force a full publish), so this is
 * what keeps that page from walking its whole category.
 */
function computeSubcategoryIdChunks(apps: AppRecord[], generation: string): Map<string, string[]> {
  const sorted = apps
    .filter((app) => app.category !== undefined && app.subcategory !== undefined)
    .map((app) => ({ id: app.id, name: Buffer.from(app.name), app }));
  // eslint-disable-next-line unicorn/no-array-sort
  sorted.sort(byPopularFirst);

  const lists = new Map<string, { category: string; subcategory: string; ids: string[] }>();
  for (const { id, app } of sorted) {
    const category = app.category as string;
    const subcategory = app.subcategory as string;
    const listKey = `${category}:${subcategory}`;
    const list = lists.get(listKey);
    if (list) list.ids.push(id);
    else lists.set(listKey, { category, subcategory, ids: [id] });
  }

  const chunks = new Map<string, string[]>();
  for (const { category, subcategory, ids } of lists.values()) {
    chunk(ids, SOURCE_IDS_CHUNK_SIZE).forEach((part, index) => {
      chunks.set(subcategoryIdsChunkKey(generation, index, category, subcategory), part);
    });
  }
  return chunks;
}

/**
 * The default ("popular first") order of a category page, as tiers: apps
 * with an icon and a popularity score first (most popular first), then
 * apps with an icon (A-Z), then apps with a score but no icon (most
 * popular first), then the rest (A-Z). The icon rule is the trending
 * lists' (`hasVisualAsset`): without it, the score's AUR and popcon
 * percentiles put command-line packages (`perl`, `binutils`) ahead of the
 * category's real apps. Exported for its test.
 */
export function byPopularFirst(
  a: { id: string; name: Buffer; app: AppRecord },
  b: { id: string; name: Buffer; app: AppRecord },
): number {
  const tier = (app: AppRecord) =>
    (hasVisualAsset(app) ? 0 : 2) + (app.popularity === undefined ? 1 : 0);
  return (
    tier(a.app) - tier(b.app) ||
    (b.app.popularity ?? 0) - (a.app.popularity ?? 0) ||
    byNameAscThenId(a, b)
  );
}

/** Format pinned by store-contract.json, like `app`'s `browse-keys.ts`. The category goes last: it may itself contain ":". */
export function categoryIdsChunkKey(generation: string, index: number, category: string): string {
  return `categoryIds:${generation}:${index}:${category}`;
}

/**
 * For each category, the ids of its apps in `byPopularFirst` order, cut
 * into `SOURCE_IDS_CHUNK_SIZE`-id chunk rows (`categoryIdsChunkKey`): a
 * category page with no query and no other filter reads its page from
 * here instead of sorting the category live. One list per category (an
 * app has at most one), so about one chunk row per 500 categorized apps.
 */
function computeCategoryIdChunks(apps: AppRecord[], generation: string): Map<string, string[]> {
  const sorted = apps
    .filter((app) => app.category !== undefined)
    .map((app) => ({ id: app.id, name: Buffer.from(app.name), app }));
  // eslint-disable-next-line unicorn/no-array-sort
  sorted.sort(byPopularFirst);

  const idsByCategory = new Map<string, string[]>();
  for (const { id, app } of sorted) {
    const category = app.category as string;
    const ids = idsByCategory.get(category);
    if (ids) ids.push(id);
    else idsByCategory.set(category, [id]);
  }

  const chunks = new Map<string, string[]>();
  for (const [category, ids] of idsByCategory) {
    chunk(ids, SOURCE_IDS_CHUNK_SIZE).forEach((part, index) => {
      chunks.set(categoryIdsChunkKey(generation, index, category), part);
    });
  }
  return chunks;
}

const INDEX_RETRY_ATTEMPTS = 3;
const INDEX_RETRY_BASE_DELAY_MS = 500;

/**
 * Real failure, found live 2026-09-04 (preview, `workflow_dispatch` run
 * 33927189488): the swap batch above committed cleanly (verified after
 * the fact — `SELECT name FROM sqlite_master` showed the old `apps_old`
 * and every one of its indexes genuinely gone, nothing orphaned), yet the
 * very next statement — `CREATE INDEX idx_apps_category ON apps(category)`,
 * the first in `APPS_INDEXES_SQL` — failed with "index ... already
 * exists" anyway. `db.batch()` and `db.execute()` are separate HTTP round
 * trips against Turso's hosted hrana endpoint; the most likely explanation
 * is a brief read-your-writes lag between the batch's commit and the
 * schema view the next request sees, not a genuine name collision — the
 * 2026-09-03 fix for this same error message was only ever verified
 * against a local `file:` SQLite (fully synchronous, so it can't
 * reproduce an HTTP consistency gap like this). One retry with a short
 * backoff is enough for the schema to catch up; only re-throws (rather
 * than masking a real, non-transient collision) after every attempt sees
 * the same "already exists" error.
 */
async function createIndexWithRetry(db: Client, indexSql: string): Promise<void> {
  await retry(() => db.execute(indexSql), {
    attempts: INDEX_RETRY_ATTEMPTS,
    delayMs: (attempt) => attempt * INDEX_RETRY_BASE_DELAY_MS,
    shouldRetry: (error) => error instanceof Error && /already exists/i.test(error.message),
  });
}

function toBoolColumn(value: boolean | undefined): number | null {
  return value === undefined ? null : value ? 1 : 0;
}

function toJsonColumn(value: unknown): string | null {
  return value === undefined ? null : JSON.stringify(value);
}

function toRow(app: AppRecord, search: SearchFields): unknown[] {
  return [
    app.id,
    app.name,
    app.shortDescription,
    app.longDescription ?? null,
    app.homepage ?? null,
    app.kind ?? null,
    app.contentType ?? null,
    toBoolColumn(app.appStoreFrontend),
    app.category ?? null,
    app.developer ?? null,
    app.publisher ?? null,
    app.license ?? null,
    app.licenseSpdx ?? null,
    app.licenseKind ?? null,
    app.iconUrl ?? null,
    app.approxSizeBytes ?? null,
    app.changelog ?? null,
    app.requirements ?? null,
    app.lastUpdated ?? null,
    app.rating?.average ?? null,
    app.rating?.count ?? null,
    app.popularity ?? null,
    toBoolColumn(app.aiFeatures),
    toBoolColumn(app.inAppPurchases),
    toBoolColumn(app.gdprCompliant),
    app.ageRating?.system ?? null,
    app.ageRating?.value ?? null,
    toJsonColumn(app.languages),
    toJsonColumn(app.screenshots),
    toJsonColumn(app.links),
    toJsonColumn(app.releases),
    toJsonColumn(app.videos),
    toJsonColumn(app.reviews),
    toJsonColumn(app.features),
    toJsonColumn(app.permissions),
    toJsonColumn(app.editorialTags),
    toJsonColumn(app.storeCollections),
    app.installsTotal ?? null,
    app.installsLast7Days ?? null,
    toJsonColumn(app.suite),
    toJsonColumn(app.compatibilityWarnings),
    JSON.stringify(app.dataConfidence),
    JSON.stringify(app.packages.map(toStoredPackage)),
    toJsonColumn(app.companions),
    toJsonColumn(app.companionCounts),
    toJsonColumn(app.relations),
    toJsonColumn(app.brandColors),
    toJsonColumn(app.kudos),
    app.ageBracket ?? null,
    app.subcategory ?? null,
    toJsonColumn(app.screenshotsOrigin),
    search.keywords,
    search.prominence,
  ];
}

/**
 * A package as `app` reads it: everything but `formal` — the declared
 * relations (dependency lists, provides, ...) only feed the curator's
 * product-families stages (docs/product-families.md), and on a popular
 * app's dozens of packages they would weigh more than the rest combined.
 */
function toStoredPackage(pkg: unknown): unknown {
  if (typeof pkg !== "object" || pkg === null || !("formal" in pkg)) return pkg;
  const { formal: _formal, ...rest } = pkg as Record<string, unknown>;
  return rest;
}

// Free-text search index for `app`'s `/browse/?q=` (tuxery/catalog#24).
// Without it every search was `(id LIKE '%w%' OR name LIKE '%w%' OR
// short_description LIKE '%w%')` — a leading wildcard no b-tree index can
// serve, so two full scans of `apps` (~172k rows each, one for the page,
// one for COUNT(*)) per request: by far the largest read cost left,
// measured on preview 2026-10-04.
//
// SQLite FTS5 with the `trigram` tokenizer, not Turso's Tantivy `USING
// fts` index (#24's first idea): that one only exists on the new
// `tursodb` engine behind an experimental flag (tursodatabase/turso#7800),
// and this database is libSQL — `CREATE INDEX ... USING fts` doesn't even
// parse here, while FTS5 is compiled in. Trigram matches any substring of
// 3+ characters, i.e. exactly the rows `LIKE '%word%'` matches, so `app`
// uses it only to find the candidate rows and keeps ranking them with its
// own scoring: on preview, same totals and same pages as the live LIKE
// query for every query tried, at ~5 rows read per match (page + count)
// instead of ~344k per search. `detail='full'` because trigram turns any
// word over 3 characters into a phrase query, which the smaller detail
// modes reject.
//
// A standalone table (its own copy of the three columns) rather than an
// external-content one over `apps`: an external-content index keys rows by
// `apps`' rowid, and the `apps_next` -> `apps` swap below changes every
// rowid, so it would point at the wrong apps until rebuilt. Built as
// `apps_fts_next` from `apps_next` and renamed in the same swap
// transaction instead, so search always matches the live table. Cost:
// one counted row write per app per publish (~172k, the same again as the
// `apps` insert itself).
//
// Since search index version 2 (search-index.ts) the table also carries
// each app's `keywords` and `prominence`, copied from `apps`' own
// `search_keywords`/`search_prominence` columns: its definition is
// `appsFtsSql` there.

/**
 * Publishes a dataset to a Turso/libSQL database — same code path for a
 * local dev file, a local `turso dev` server, or the real hosted DB, only
 * `config.url` differs (see `app`'s scripts/dev.mjs and
 * catalog/scripts/seed.ts for how each side points at one).
 *
 * Writes into a fresh `apps_next` table and swaps it in via `ALTER TABLE
 * ... RENAME` (an atomic metadata operation in SQLite) rather than
 * wiping `apps` in place — inserting the full dataset takes long enough
 * that, without the swap, readers would see an empty or half-populated
 * table for that whole window.
 */
export function createTursoClient(config: TursoConfig, client?: Client): TursoClient {
  const db = client ?? createClient({ url: config.url, authToken: config.authToken });

  return {
    async publish(dataset, options = {}) {
      const mustHaveIds = new Set(dataset.mustHaveIds);
      const prominence = new Map(
        dataset.apps.map((app) => [app.id, searchProminence(app, mustHaveIds)] as const),
      );
      const broad = broadLabels(dataset.apps);
      const rows = new Map(
        dataset.apps.map(
          (app) =>
            [
              app.id,
              toRow(app, {
                keywords: searchKeywords(app, dataset.searchKeywords, broad),
                prominence: prominence.get(app.id) ?? 0,
              }),
            ] as const,
        ),
      );
      const owners = packageOwners(dataset.apps);
      let fullReason = "asked for (--full)";
      if (!options.full) {
        const live = await inspectLiveStore(
          db,
          INSERT_COLUMNS,
          APPS_INDEXES_SQL,
          nullableColumnTypes(),
          appsFtsSql("apps_fts"),
        );
        if (live.ok) {
          // The live generation, so every browse key keeps its name and only
          // the values that changed are rewritten.
          const meta = computeMeta(dataset, live.generation ?? generationOf(dataset), prominence);
          return publishIncremental(
            db,
            {
              columns: INSERT_COLUMNS,
              rows,
              meta: [...meta.bulk, ...meta.swap],
              packageOwners: owners,
            },
            live,
          );
        }
        fullReason = live.reason;
        if (options.refuseFull) {
          throw new Error(
            `refusing a full publish (${live.reason}): it rewrites every row and index, ` +
              `~17 rows written per app. Pass --full (or the publish workflow's "full" input) ` +
              `to do it on purpose, after checking the quota with \`pnpm turso-stats\`.`,
          );
        }
      }
      const aliases = await publishFull(db, dataset, rows, owners, prominence);
      return {
        mode: "full",
        fullReason,
        inserted: dataset.apps.length,
        updated: 0,
        deleted: 0,
        unchanged: 0,
        searchRowsWritten: dataset.apps.length,
        metaWritten: 0,
        metaDeleted: 0,
        aliases,
      };
    },
  };
}

const LIVE_ID_PAGE_SIZE = 5000;

/**
 * Every id of the live `apps` table, for the aliases of those leaving the
 * catalog. None when there is no such table yet (a first publish), or one
 * without the stored packages the aliases are built from.
 */
async function readLiveIds(db: Client): Promise<string[]> {
  const info = await db.execute(`PRAGMA table_info(apps)`);
  const columns = new Set(info.rows.map((row) => row.name));
  if (!columns.has("id") || !columns.has("packages_json")) return [];
  const ids: string[] = [];
  // By id pages: each is a seek on the primary key, and no response holds
  // every id at once.
  let after = "";
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const page = await db.execute({
      sql: `SELECT id FROM apps WHERE id > ? ORDER BY id LIMIT ${LIVE_ID_PAGE_SIZE}`,
      args: [after],
    });
    for (const row of page.rows) ids.push(String(row.id));
    const last = page.rows.at(-1);
    if (!last || page.rows.length < LIVE_ID_PAGE_SIZE) break;
    after = String(last.id);
  }
  return ids;
}

/** Every column the table declares without NOT NULL, to its SQL type: the ones an incremental publish may add to a live table in place. */
function nullableColumnTypes(): Map<string, string> {
  const types = new Map<string, string>();
  for (const line of appsTableSql("apps").split("\n")) {
    const match = /^\s+(\w+) (TEXT|INTEGER|REAL),?$/.exec(line);
    if (match) types.set(match[1] as string, match[2] as string);
  }
  return types;
}

/** Digits only, so it's safe inside a LIKE pattern. */
function generationOf(dataset: TursoDataset): string {
  return dataset.generatedAt.replaceAll(/\D/g, "");
}

/**
 * Every `meta` row a dataset leaves, split the way a full publish writes
 * them: `bulk` before the swap, `swap` inside its transaction (see the
 * comment above BROWSE_KEYS_META_KEY). An incremental publish writes both
 * as one list, only the rows whose value changed.
 */
function computeMeta(
  dataset: TursoDataset,
  generation: string,
  prominence: ReadonlyMap<string, number>,
): { bulk: Array<[string, string]>; swap: Array<[string, string]> } {
  const categoryCountsAll = countByCategory(dataset.apps);
  const categoryCountsGame = countByCategory(
    dataset.apps.filter((app) => app.contentType === "game"),
  );
  const categoryCountsApp = countByCategory(
    dataset.apps.filter((app) => app.contentType !== "game"),
  );
  const listingIds = computeListingIds(dataset.apps, dataset.mustHaveIds);
  const browseCounts = computeBrowseCounts(dataset.apps, generation);
  const sourceIdChunks = computeSourceIdChunks(dataset.apps, generation);
  const categoryIdChunks = computeCategoryIdChunks(dataset.apps, generation);
  const ageIdChunks = computeAgeIdChunks(dataset.apps, generation);
  const subcategoryCounts = computeSubcategoryCounts(dataset.apps, generation);
  const subcategoryIdChunks = computeSubcategoryIdChunks(dataset.apps, generation);

  // A dynamic key/value list rather than a hand-written VALUES(?, ?, ...)
  // literal — ~60 precomputed listing keys (3 typeFilter variants x 3
  // metrics, plus one per category and one per source) makes hand-sizing
  // the positional args error-prone, and this scales to however many
  // categories/sources actually exist in a given dataset without the
  // SQL text itself needing to change.
  return {
    bulk: [
      ...computeListingRows(dataset.apps, listingIds),
      [
        SEARCH_SUGGEST_META_KEY,
        JSON.stringify(
          computeSearchSuggest(dataset.apps, prominence, {
            pickedTerms: dataset.searchKeywords?.apps,
          }),
        ),
      ],
      ...[...browseCounts].map(([key, count]): [string, string] => [key, String(count)]),
      ...[...sourceIdChunks].map(([key, ids]): [string, string] => [key, JSON.stringify(ids)]),
      ...[...categoryIdChunks].map(([key, ids]): [string, string] => [key, JSON.stringify(ids)]),
      ...[...ageIdChunks].map(([key, ids]): [string, string] => [key, JSON.stringify(ids)]),
      ...[...subcategoryCounts].map(([key, count]): [string, string] => [key, String(count)]),
      ...[...subcategoryIdChunks].map(([key, ids]): [string, string] => [key, JSON.stringify(ids)]),
    ],
    swap: [
      ["generatedAt", dataset.generatedAt],
      ...(dataset.buildInfo
        ? [["buildInfo", JSON.stringify(dataset.buildInfo)] as [string, string]]
        : []),
      ...(dataset.sourceTerms
        ? [["sourceTerms", JSON.stringify(dataset.sourceTerms)] as [string, string]]
        : []),
      ["totalApps", String(dataset.apps.length)],
      // Written with the swap that puts the matching `apps_fts` live: `app`
      // picks its search query from it.
      [SEARCH_INDEX_META_KEY, JSON.stringify({ version: SEARCH_INDEX_VERSION })],
      ["categoryCounts:all", JSON.stringify(categoryCountsAll)],
      ["categoryCounts:game", JSON.stringify(categoryCountsGame)],
      ["categoryCounts:app", JSON.stringify(categoryCountsApp)],
      ["subcategoryCounts:all", JSON.stringify(countBySubcategory(dataset.apps))],
      [
        "subcategoryCounts:game",
        JSON.stringify(
          countBySubcategory(dataset.apps.filter((app) => app.contentType === "game")),
        ),
      ],
      [
        "subcategoryCounts:app",
        JSON.stringify(
          countBySubcategory(dataset.apps.filter((app) => app.contentType !== "game")),
        ),
      ],
      [
        BROWSE_KEYS_META_KEY,
        JSON.stringify({
          generation,
          sourceIdsChunkSize: SOURCE_IDS_CHUNK_SIZE,
          freeCounts: true,
          // `categoryIdsChunkKey` rows exist, chunked like `sourceIds:`.
          categoryIds: true,
          // `apps` has `age_bracket`, and `ageCountKey`/`ageIdsChunkKey` rows exist.
          ageFilter: true,
          // `apps` has `subcategory`, and `subcategoryCountKey`/`subcategoryIdsChunkKey` rows exist.
          subcategories: true,
        }),
      ],
      ...Object.entries(listingIds).map(([key, ids]): [string, string] => [
        key,
        JSON.stringify(ids),
      ]),
    ],
  };
}

/**
 * Rebuilds everything into fresh tables and swaps them in: the first
 * publish, a schema change, or `--full`.
 */
async function publishFull(
  db: Client,
  dataset: TursoDataset,
  rows: ReadonlyMap<string, readonly unknown[]>,
  owners: ReadonlyMap<string, string>,
  prominence: ReadonlyMap<string, number>,
): Promise<AliasReport> {
  // Hashes aren't trusted until `endPublish`: a run dying half way makes
  // the next incremental publish compare every row (see incremental.ts).
  await beginPublish(db);
  // The ids leaving the catalog are read from the live table before the
  // swap drops it (see id-aliases.ts): ~1 row read per live app.
  const vanishedIds = (await readLiveIds(db)).filter((id) => !rows.has(id));
  const aliases = await updateAliases(db, vanishedIds, owners, new Set(rows.keys()));
  // Defends against a straggler `apps_old` from some earlier run that
  // never made it to this function's own `DROP TABLE IF EXISTS
  // apps_old` below (e.g. a crash/timeout between the rename and the
  // drop) — its indexes would otherwise squat the exact names
  // APPS_INDEXES_SQL tries to create later, permanently, on every
  // subsequent publish regardless of the read-your-writes retry above
  // (that retry only covers a transient lag, not a genuinely
  // still-existing table). Dropped up front rather than only right
  // before the swap so a straggler can't survive even if this run
  // itself fails before reaching that point.
  await db.execute(`DROP TABLE IF EXISTS apps_old`);
  await db.execute(`DROP TABLE IF EXISTS apps_next`);
  await db.execute(`DROP TABLE IF EXISTS apps_fts_old`);
  await db.execute(`DROP TABLE IF EXISTS apps_fts_next`);
  await db.execute(appsTableSql("apps_next"));

  // Sequential on purpose: each batch already groups BATCH_SIZE rows
  // into one round trip; firing all batches concurrently would just
  // open many parallel connections against the same DB for no real
  // throughput gain.
  for (const batch of chunk(dataset.apps, BATCH_SIZE)) {
    // eslint-disable-next-line no-await-in-loop
    await db.batch(
      batch.map((app) => ({
        sql: `INSERT INTO apps_next (${INSERT_COLUMNS.join(", ")}) VALUES (${INSERT_COLUMNS.map(() => "?").join(", ")})`,
        args: rows.get(app.id) as never[],
      })),
      "write",
    );
  }

  // See `appsFtsSql`. Same rowids as `apps_next` (and so `apps`, the
  // rename keeps them), so an incremental publish finds an app's search
  // row by rowid. `optimize` merges the bulk insert's segments into one,
  // which every later search would otherwise pay for.
  await db.execute(appsFtsSql("apps_fts_next"));
  await db.execute(
    `INSERT INTO apps_fts_next (rowid, ${FTS_COLUMNS}) SELECT rowid, ${FTS_COLUMNS_FROM_APPS} FROM apps_next`,
  );
  await db.execute(`INSERT INTO apps_fts_next (apps_fts_next) VALUES ('optimize')`);

  const existing = await db.execute(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='apps'`,
  );
  const existingFts = await db.execute(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='apps_fts'`,
  );

  const generation = generationOf(dataset);
  const meta = computeMeta(dataset, generation, prominence);
  // Browse rows are written before the swap, invisible until `browseKeys`
  // flips in the swap transaction below — see the comment above
  // BROWSE_KEYS_META_KEY. Listing rows aren't generation-scoped: each is
  // self-contained (never joined against `apps`), so going live a few
  // seconds before the swap is harmless, and keeping them (up to ~30 KB
  // per list) out of the swap transaction's single request matters more.
  await upsertMetaInBatches(db, meta.bulk);
  const metaEntries = meta.swap;
  const metaValuesSql = metaEntries.map(() => "(?, ?)").join(", ");

  await db.batch(
    [
      ...(existing.rows.length > 0 ? [{ sql: `ALTER TABLE apps RENAME TO apps_old` }] : []),
      { sql: `ALTER TABLE apps_next RENAME TO apps` },
      { sql: `DROP TABLE IF EXISTS apps_old` },
      ...(existingFts.rows.length > 0
        ? [{ sql: `ALTER TABLE apps_fts RENAME TO apps_fts_old` }]
        : []),
      { sql: `ALTER TABLE apps_fts_next RENAME TO apps_fts` },
      { sql: `DROP TABLE IF EXISTS apps_fts_old` },
      {
        sql: `INSERT INTO meta (key, value) VALUES ${metaValuesSql}
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        args: metaEntries.flat(),
      },
    ],
    "write",
  );

  // The previous generation's browse rows are unreachable now that
  // `browseKeys` points at this one — drop them, and every other row this
  // dataset no longer produces (a category gone, or a combination that fell
  // to zero under a same-`generatedAt` republish, which the generation alone
  // can't tell apart).
  await deleteStaleMeta(db, new Set([...meta.bulk, ...meta.swap].map(([key]) => key)));

  // Built once over the finished `apps` table, after the swap above
  // has already dropped `apps_old` (and with it, any previous run's
  // same-named indexes) — see APPS_INDEXES_SQL's comment for why
  // this can't happen before the swap. Sequential for the same
  // "don't open parallel connections for no throughput gain" reason
  // as the insert batches. Briefly unindexed between the swap and
  // this loop finishing (a few seconds for 168k rows), which is a
  // far smaller cost than either failing outright on every publish
  // after the first, or dropping the live indexes before the swap
  // and running unindexed for the whole publish duration instead.
  for (const indexSql of APPS_INDEXES_SQL) {
    // eslint-disable-next-line no-await-in-loop
    await createIndexWithRetry(db, indexSql);
  }

  await endPublish(db, rows);
  return aliases;
}
