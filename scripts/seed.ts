import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTursoClient, parseTursoDataset, type PublishReport } from "../src/store";
import { refreshSources } from "./_refresh-sources";
import { hasCacheFile, RESTRICTED_SOURCES } from "../src/sources/_shared/cache-path";
import { hasPublisherPagesDir } from "../src/sources/tuxery";
import { readSqldStats, startSqld, waitForSqld } from "./_sqld";
import { readSourceTerms } from "../src/pipeline/source-terms";
import { readHomeMustHave } from "../src/pipeline/home-must-have";
import {
  readSearchKeywords,
  toSearchKeywordsConfig,
  unknownSearchKeywordTargets,
} from "../src/pipeline/search-keywords";
import { tursoCredentials } from "./_turso-env";

const DATASET_PATH = fileURLToPath(new URL("../dist/dataset.json", import.meta.url));

// Local libSQL file — lives here, never under `app`, so no dataset bytes
// touch that repo's filesystem even transiently. This is local dev's only
// mode now — there is no hosted "Turso dev" database any more: a Workers isolate can't open a SQLite file
// directly, so `app`'s local dev points at the `turso dev` HTTP server
// `pnpm serve` runs in front of this same file instead.
const LOCAL_DB_PATH = fileURLToPath(new URL("../.turso-state/local.db", import.meta.url));

// Credentials for the two real hosted Turso DBs (--preview/--prod) come
// from the environment, see _turso-env.ts.

function run(cmd: string, args: string[]): void {
  const result = spawnSync(cmd, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const force = process.argv.includes("--force");
const prod = process.argv.includes("--prod");
const preview = process.argv.includes("--preview");
const measure = process.argv.includes("--measure");
// Rebuild every table and index even when only some rows changed (see
// src/store/incremental.ts): after changing the store's schema by hand, or
// to rule the incremental path out while debugging.
const full = process.argv.includes("--full");

function describeReport(report: PublishReport): string {
  const mode =
    report.mode === "full"
      ? `full publish${report.fullReason ? ` (${report.fullReason})` : ""}`
      : "incremental publish";
  return (
    `${mode}: ${report.inserted} inserted, ${report.updated} updated, ` +
    `${report.deleted} deleted, ${report.unchanged} unchanged; ` +
    `${report.searchRowsWritten} search rows${report.searchIndexRebuilt ? " (index rebuilt)" : ""}, ` +
    `${report.metaWritten} meta rows written, ${report.metaDeleted} deleted` +
    (report.aliases
      ? `; id aliases: ${report.aliases.added} added, ${report.aliases.repointed} repointed, ` +
        `${report.aliases.dropped} dropped, ${report.aliases.total} in all`
      : "")
  );
}
const remote = preview || prod;

// A publish without the private caches (tuxery/source-cache) would delete
// every app that only they list, and strip their packages from the others:
// a remote publish refuses to run without them. Local seeds don't need them.
const missingPrivate = [...RESTRICTED_SOURCES].filter((source) => !hasCacheFile(source));
if (remote && missingPrivate.length > 0) {
  console.error(
    `Refusing to publish: no private cache file for ${missingPrivate.join(", ")} ` +
      "(tuxery/source-cache next to this repository, or TUXERY_PRIVATE_CACHE_DIR).",
  );
  process.exit(1);
}

// The same for the publisher pages (tuxery/publisher-pages): without them
// every claimed page would lose its publisher's text, and a page of its
// own (or an id a page chose) would vanish, then come back at the next
// publish that has them.
if (remote && !hasPublisherPagesDir()) {
  console.error(
    "Refusing to publish: no publisher pages " +
      "(tuxery/publisher-pages next to this repository, or TUXERY_PUBLISHER_PAGES_DIR).",
  );
  process.exit(1);
}

if (force) refreshSources();

if (force || !existsSync(DATASET_PATH)) {
  run("pnpm", ["run", "start"]);
} else {
  console.log(`Reusing ${DATASET_PATH} (pass --force to re-fetch sources and rebuild).`);
}

// A remote publish must carry a full catalog (~100k apps in 2026-10): far
// below that, the file is truncated or a dev sample, and publishing it would
// replace preview/prod with it.
const MIN_REMOTE_APPS = 50_000;

const dataset = {
  ...parseTursoDataset(JSON.parse(readFileSync(DATASET_PATH, "utf8")), {
    minApps: remote ? MIN_REMOTE_APPS : 0,
  }),
  // Read at publish time, not baked into dist/dataset.json: an edit to the
  // terms, or to the homepage's must-haves, reaches app with the next
  // publish, rebuilt dataset or not.
  sourceTerms: readSourceTerms(),
  mustHaveIds: readHomeMustHave(),
  searchKeywords: toSearchKeywordsConfig(readSearchKeywords()),
};

// An id the dataset doesn't list (an app whose id changed, or that left
// the catalog) silently drops a card from the homepage's row: say so.
const listedIds = new Set(dataset.apps.map((app) => app.id));
const unlistedMustHaves = dataset.mustHaveIds.filter((id) => !listedIds.has(id));
if (unlistedMustHaves.length > 0) {
  console.warn(
    `config/home-must-have.json: not in this dataset, left out of the homepage row: ${unlistedMustHaves.join(", ")}`,
  );
}

// The same for the search's extra words: a term pointing at nothing finds nothing.
const unknownKeywordTargets = unknownSearchKeywordTargets(dataset.searchKeywords, dataset.apps);
if (unknownKeywordTargets.length > 0) {
  console.warn(
    `config/search-keywords.json: not in this dataset, terms left out: ${unknownKeywordTargets.join(", ")}`,
  );
}

if (measure) {
  // What one publish costs in Turso's billed counters, without spending any
  // quota: publish through a throwaway sqld (on spare ports, so a running
  // `pnpm serve` is untouched) over a copy of the local database, so the
  // swap replaces a real previous dataset like a re-publish to preview/prod
  // does. An estimate to calibrate against `pnpm turso-stats` around a real
  // publish, not a bill (see scripts/_sqld.ts).
  const dir = mkdtempSync(join(tmpdir(), "catalog-measure-"));
  const dbFile = join(dir, "measure.db");
  if (existsSync(LOCAL_DB_PATH)) copyFileSync(LOCAL_DB_PATH, dbFile);
  else
    console.log(
      `No ${LOCAL_DB_PATH} to start from: measuring a first publish into an empty database.`,
    );
  const sqld = startSqld(dbFile, { port: 18080, adminPort: 18081, stdio: "ignore" });
  try {
    await waitForSqld(sqld.url);
    const before = await readSqldStats(sqld.adminUrl);
    const started = Date.now();
    const report = await createTursoClient({ url: sqld.url }).publish(dataset, { full });
    console.log(describeReport(report));
    const after = await readSqldStats(sqld.adminUrl);
    console.log(
      `\nOne publish of ${dataset.apps.length} apps (${Math.round((Date.now() - started) / 1000)}s): ` +
        `${after.rows_written_count - before.rows_written_count} rows written, ` +
        `${after.rows_read_count - before.rows_read_count} rows read (local sqld estimate).`,
    );
    console.log("Top statements (cumulative):");
    // A fresh copy: toSorted() needs ES2023 (see turso-client.ts).
    // eslint-disable-next-line unicorn/no-array-sort
    const top = [...after.top_queries].sort((a, b) => b.rows_written - a.rows_written);
    for (const query of top) {
      console.log(
        `  ${String(query.rows_written).padStart(9)} written ${String(query.rows_read).padStart(9)} read  ${query.query.replace(/\s+/g, " ").slice(0, 100)}`,
      );
    }
  } finally {
    sqld.stop();
    rmSync(dir, { recursive: true, force: true });
  }
} else if (remote) {
  const mode = prod ? "prod" : "preview";
  const { url, authToken } = tursoCredentials(mode);
  if (!url) {
    const prefix = mode.toUpperCase();
    console.error(
      `--${mode} requires ${prefix}_TURSO_DB_URL and ${prefix}_TURSO_DB_AUTH_TOKEN in the environment (OpenBao kv/orgs/tuxery, see openbao-env status), or TURSO_DB_URL/TURSO_DB_AUTH_TOKEN in CI.`,
    );
    process.exit(1);
  }
  const client = createTursoClient({ url, authToken });
  // A remote full publish only on purpose: see PublishOptions.refuseFull.
  console.log(describeReport(await client.publish(dataset, { full, refuseFull: !full })));
  console.log(`\n${dataset.apps.length} apps published to ${url} (${mode} mode).`);
} else {
  mkdirSync(dirname(LOCAL_DB_PATH), { recursive: true });
  const client = createTursoClient({ url: `file:${LOCAL_DB_PATH}` });
  console.log(describeReport(await client.publish(dataset, { full })));
  console.log(
    `\n${dataset.apps.length} apps seeded at ${LOCAL_DB_PATH}. Run \`pnpm serve\` to start the local server.`,
  );
}
