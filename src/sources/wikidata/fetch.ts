import { setTimeout as sleep } from "node:timers/promises";
import { fetchOrThrow } from "../_shared/http";
import { writeMetadata } from "../_shared/metadata";
import { writeNdjson } from "../_shared/ndjson";
import {
  WIKIDATA_PACKAGE_PROPERTIES,
  type WikidataCacheEntry,
  type WikidataFetchMetadata,
  type WikidataPackageProperty,
  type WikidataSteamGame,
} from "./types";

// The Wikidata Query Service: the whole dataset in eight SPARQL queries,
// no per-item request (https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual#Query_limits:
// 60 s of query time per minute per client, a User-Agent that says who we
// are). Each query below runs in one to six seconds. Joining the four
// detail fields into one query, or selecting the items in a subquery first,
// times out at 60 s: the optimizer picks a bad plan, so each field is its
// own plain join.
const ENDPOINT = "https://query.wikidata.org/sparql";
// Between two queries, well inside the per-minute budget.
const PAUSE_MS = 2_000;

const PACKAGE_PROPERTIES = Object.keys(WIKIDATA_PACKAGE_PROPERTIES) as WikidataPackageProperty[];
const PACKAGE_VALUES = PACKAGE_PROPERTIES.map((property) => `wdt:${property}`).join(" ");

const PACKAGES_QUERY = `SELECT ?item ?property ?value WHERE {
  VALUES ?property { ${PACKAGE_VALUES} }
  ?item ?property ?value .
}`;

/** The item fields read besides package ids, each its own query over the items that have one. */
const DETAIL_PATTERNS = {
  label: `?item rdfs:label ?value . FILTER(LANG(?value) = "en")`,
  websites: "?item wdt:P856 ?value .",
  repositories: "?item wdt:P1324 ?value .",
  logos: "?item wdt:P154 ?value .",
} as const;

type DetailField = keyof typeof DETAIL_PATTERNS;

function detailQuery(field: DetailField): string {
  return `SELECT DISTINCT ?item ?value WHERE {
  VALUES ?property { ${PACKAGE_VALUES} }
  ?item ?property [] .
  ${DETAIL_PATTERNS[field]}
}`;
}

/**
 * The games with a Linux version on Steam, read for a link to their Steam
 * page (`src/pipeline/steam-links.ts`), and their ids on the two stores our
 * own packages name. Q388 is Linux, Q337535 is Steam; see
 * `WikidataSteamGame` for why the Linux statement has to come from Steam.
 */
const STEAM_QUERIES = {
  ids: `SELECT DISTINCT ?item ?value WHERE {
  ?item wdt:P400 wd:Q388 ; wdt:P1733 ?value .
  { ?item p:P1733 ?id . ?id pq:P400 wd:Q388 . }
  UNION { ?item p:P400 ?linux . ?linux ps:P400 wd:Q388 ; prov:wasDerivedFrom/pr:P248 wd:Q337535 . }
}`,
  lutris:
    "SELECT DISTINCT ?item ?value WHERE { ?item wdt:P400 wd:Q388 ; wdt:P1733 [] ; wdt:P7597 ?value . }",
  gog: "SELECT DISTINCT ?item ?value WHERE { ?item wdt:P400 wd:Q388 ; wdt:P1733 [] ; wdt:P2725 ?value . }",
} as const;

export type SteamRows = Record<keyof typeof STEAM_QUERIES, readonly SparqlRow[]>;

/** One row of a SPARQL JSON result, the variables we select. */
export interface SparqlRow {
  item?: { value: string };
  property?: { value: string };
  value?: { value: string };
}

interface SparqlResult {
  results: { bindings: SparqlRow[] };
}

/** `http://www.wikidata.org/entity/Q698` -> `Q698`; same for a `prop/direct/P4655` IRI. */
export function lastSegment(iri: string): string {
  return iri.slice(iri.lastIndexOf("/") + 1);
}

/** A P154 value, `http://commons.wikimedia.org/wiki/Special:FilePath/Firefox%20logo%2C%202019.svg` -> `Firefox logo, 2019.svg`. */
export function commonsFileName(iri: string): string {
  return decodeURIComponent(lastSegment(iri));
}

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].toSorted();
}

function valuesByItem(rows: readonly SparqlRow[]): Map<string, string[]> {
  const values = new Map<string, string[]>();
  for (const row of rows) {
    const value = row.value?.value.trim();
    if (!row.item || !value) continue;
    const qid = lastSegment(row.item.value);
    values.set(qid, [...(values.get(qid) ?? []), value]);
  }
  return values;
}

/** Each item's Steam page, for the items with a single Steam id. Pure. */
export function collectSteamGames(rows: SteamRows): Map<string, WikidataSteamGame> {
  const lutris = valuesByItem(rows.lutris);
  const gog = valuesByItem(rows.gog);
  const games = new Map<string, WikidataSteamGame>();
  for (const [qid, ids] of valuesByItem(rows.ids)) {
    const [id, ...others] = sortedUnique(ids);
    if (!id || others.length > 0) continue;
    const game: WikidataSteamGame = { id };
    if (lutris.has(qid)) game.lutris = sortedUnique(lutris.get(qid)!);
    // P2725 spells it `game/<slug>`.
    if (gog.has(qid)) game.gog = sortedUnique(gog.get(qid)!.map((value) => lastSegment(value)));
    games.set(qid, game);
  }
  return games;
}

/**
 * Folds the query results into one entry per item, ordered by numeric QID
 * so a refresh's diff only shows what changed. A Steam game gets an entry
 * of its own only when Lutris or GOG has it: nothing else could match it. Rows without an item or a
 * value, or with a property we didn't ask for, are skipped. Pure.
 */
export function collectItems(
  packageRows: readonly SparqlRow[],
  details: Partial<Record<DetailField, readonly SparqlRow[]>>,
  steamGames: ReadonlyMap<string, WikidataSteamGame> = new Map(),
): WikidataCacheEntry[] {
  const packages = new Map<string, Map<WikidataPackageProperty, Set<string>>>();
  for (const row of packageRows) {
    const value = row.value?.value.trim();
    if (!row.item || !row.property || !value) continue;
    const property = lastSegment(row.property.value);
    if (!Object.hasOwn(WIKIDATA_PACKAGE_PROPERTIES, property)) continue;
    const qid = lastSegment(row.item.value);
    const byProperty = packages.get(qid) ?? new Map<WikidataPackageProperty, Set<string>>();
    packages.set(qid, byProperty);
    const values = byProperty.get(property as WikidataPackageProperty) ?? new Set<string>();
    byProperty.set(property as WikidataPackageProperty, values);
    values.add(value);
  }

  for (const [qid, game] of steamGames) {
    if (!packages.has(qid) && (game.lutris || game.gog)) packages.set(qid, new Map());
  }

  const indexed = new Map<string, Partial<Record<DetailField, string[]>>>();
  for (const [field, rows] of Object.entries(details) as [DetailField, SparqlRow[]][]) {
    for (const row of rows) {
      if (!row.item || !row.value?.value) continue;
      const qid = lastSegment(row.item.value);
      const entry = indexed.get(qid) ?? {};
      indexed.set(qid, entry);
      const value = field === "logos" ? commonsFileName(row.value.value) : row.value.value;
      (entry[field] ??= []).push(value);
    }
  }

  return [...packages.entries()]
    .toSorted(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)))
    .map(([qid, byProperty]) => {
      const fields = indexed.get(qid) ?? {};
      const entry: WikidataCacheEntry = {
        qid,
        packages: Object.fromEntries(
          PACKAGE_PROPERTIES.filter((property) => byProperty.has(property)).map((property) => [
            property,
            sortedUnique(byProperty.get(property)!),
          ]),
        ),
      };
      const label = fields.label?.toSorted()[0];
      if (label) entry.label = label;
      const steam = steamGames.get(qid);
      if (steam) entry.steam = steam;
      for (const field of ["websites", "repositories", "logos"] as const) {
        const values = fields[field];
        if (values?.length) entry[field] = sortedUnique(values);
      }
      return entry;
    });
}

async function runQuery(query: string, label: string): Promise<SparqlRow[]> {
  const response = await fetchOrThrow(ENDPOINT, `Wikidata (${label})`, {
    method: "POST",
    headers: {
      Accept: "application/sparql-results+json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ query }).toString(),
  });
  const result = (await response.json()) as SparqlResult;
  return result.results.bindings;
}

/**
 * Fetches every Wikidata item that names a package on one of the
 * repositories in `WIKIDATA_PACKAGE_PROPERTIES`, with its English label,
 * official website, source repository and logo, and the Steam page of the
 * games with a Linux version there, and writes them to `cachePath`. Wikidata is CC0 (config/source-terms.json).
 */
export async function fetchWikidata(cachePath: string): Promise<number> {
  const packageRows = await runQuery(PACKAGES_QUERY, "package ids");
  if (packageRows.length === 0) {
    throw new Error("Wikidata returned no package ids; keeping the cache as it is.");
  }
  const details: Partial<Record<DetailField, SparqlRow[]>> = {};
  for (const field of Object.keys(DETAIL_PATTERNS) as DetailField[]) {
    // Sequential on purpose: one query at a time, within the service's budget.
    // eslint-disable-next-line no-await-in-loop
    await sleep(PAUSE_MS);
    // eslint-disable-next-line no-await-in-loop
    details[field] = await runQuery(detailQuery(field), field);
  }

  const steamRows: SteamRows = { ids: [], lutris: [], gog: [] };
  for (const name of Object.keys(STEAM_QUERIES) as (keyof SteamRows)[]) {
    // eslint-disable-next-line no-await-in-loop
    await sleep(PAUSE_MS);
    // eslint-disable-next-line no-await-in-loop
    const rows = await runQuery(STEAM_QUERIES[name], `Steam games: ${name}`);
    if (rows.length === 0) {
      throw new Error(`Wikidata returned no Steam games (${name}); keeping the cache as it is.`);
    }
    steamRows[name] = rows;
  }

  const entries = collectItems(packageRows, details, collectSteamGames(steamRows));
  writeNdjson(cachePath, entries);

  // In WIKIDATA_PACKAGE_PROPERTIES order, so a refresh's diff stays small.
  const statements = Object.fromEntries(
    PACKAGE_PROPERTIES.map((property) => [
      property,
      entries.reduce((sum, entry) => sum + (entry.packages[property]?.length ?? 0), 0),
    ]),
  );
  writeMetadata<WikidataFetchMetadata>(cachePath, {
    source: "wikidata",
    fetchedAt: new Date().toISOString(),
    url: ENDPOINT,
    entryCount: entries.length,
    queries: {
      packages: PACKAGES_QUERY,
      ...Object.fromEntries(
        (Object.keys(DETAIL_PATTERNS) as DetailField[]).map((field) => [field, detailQuery(field)]),
      ),
      ...Object.fromEntries(
        Object.entries(STEAM_QUERIES).map(([name, query]) => [`steam-${name}`, query]),
      ),
    },
    statements,
    steamGames: entries.filter((entry) => entry.steam).length,
  });
  return entries.length;
}
