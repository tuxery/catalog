import { createClient, type Client } from "@libsql/client";
import { describe, expect, it, vi } from "vitest";
import {
  byPopularFirst,
  createTursoClient,
  FAMILY_GAMES_LISTING,
  type AppRecord,
} from "./turso-client";

const APP: AppRecord = {
  id: "flathub:org.videolan.VLC",
  name: "VLC",
  shortDescription: "Media player",
  dataConfidence: { score: 0, signals: [] },
  packages: [{ source: "flathub", name: "VLC" }],
};

/** Reads one value out of the flat `[key1, value1, key2, value2, ...]` args array `INSERT INTO meta` is called with, by key rather than position. */
function metaValue(args: unknown[], key: string): string | undefined {
  const index = args.indexOf(key);
  return index === -1 ? undefined : (args[index + 1] as string);
}

/** The SQL text of an `execute()` argument, which is a plain string or a `{ sql, args }` statement (bulk meta upserts need args). */
function sqlOf(statement: unknown): string {
  return typeof statement === "string" ? statement : (statement as { sql: string }).sql;
}

function fakeClient(tableExists: boolean) {
  // The id aliases' own reads find nothing: they have tests of their own (id-aliases.spec.ts).
  const execute = vi.fn<Client["execute"]>().mockImplementation(
    async (statement) =>
      ({
        rows:
          tableExists && !/id_aliases|table_info/.test(sqlOf(statement)) ? [{ name: "apps" }] : [],
      }) as never,
  );
  const batch = vi.fn<Client["batch"]>().mockResolvedValue([] as never);
  return { execute, batch, client: { execute, batch } as unknown as Client };
}

const withPackages = (id: string, packages: unknown[]): AppRecord => ({
  ...APP,
  id,
  iconUrl: "icon.png",
  packages,
});

describe("createTursoClient", () => {
  it("creates apps_next, batch-inserts rows, then swaps it in as apps", async () => {
    const { execute, batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [APP] });

    expect(execute).toHaveBeenCalledWith(expect.stringContaining("DROP TABLE IF EXISTS apps_next"));
    expect(execute).toHaveBeenCalledWith(expect.stringContaining("CREATE TABLE apps_next"));

    // One batch for the row insert, one for the swap + meta write, one for
    // the end-of-publish bookkeeping (incremental.ts' endPublish)
    expect(batch).toHaveBeenCalledTimes(3);

    const insertBatch = batch.mock.calls[0]?.[0] as { sql: string; args: unknown[] }[];
    expect(insertBatch).toHaveLength(1);
    expect(insertBatch[0]?.sql).toContain("INSERT INTO apps_next");
    expect(insertBatch[0]?.args).toContain("flathub:org.videolan.VLC");
    expect(insertBatch[0]?.args).toContain(JSON.stringify(APP.packages));

    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string }[];
    // First run: no existing `apps` table, so no rename-to-old step
    expect(swapBatch.map((s) => s.sql)).not.toContain("ALTER TABLE apps RENAME TO apps_old");
    expect(swapBatch.some((s) => s.sql.includes("ALTER TABLE apps_next RENAME TO apps"))).toBe(
      true,
    );
    expect(swapBatch.some((s) => s.sql.includes("INSERT INTO meta"))).toBe(true);
  });

  it("leaves each package's formal signals out of packages_json", async () => {
    const { batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);
    const app = {
      ...APP,
      packages: [
        { source: "pacman-aur", name: "firefox-vaapi", formal: { provides: ["firefox"] } },
      ],
    };

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [app] });

    const insertBatch = batch.mock.calls[0]?.[0] as { args: unknown[] }[];
    expect(insertBatch[0]?.args).toContain(
      JSON.stringify([{ source: "pacman-aur", name: "firefox-vaapi" }]),
    );
  });

  it("writes companions, their counts, relations, brand colors and kudos as JSON columns, then the age bracket, the subcategory and the screenshots' origin", async () => {
    const { batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);
    const companions = [{ name: "vlc-plugin-x", kind: "plugin", description: "", packages: [] }];
    const relations = [
      { type: "forkOf", direction: "incoming", app: { id: "y", name: "Y" }, origin: "curated" },
    ];
    const brandColors = { light: "#bfdbfe", dark: "#1e3a8a" };

    await tursoClient.publish({
      generatedAt: "2026-01-01T00:00:00.000Z",
      apps: [
        {
          ...APP,
          companions,
          companionCounts: { plugin: 1 },
          relations,
          brandColors,
          kudos: ["HiDpiIcon"],
          ageBracket: 7,
          subcategory: "Calculators & Converters",
          screenshotsOrigin: { page: "https://vlc.example/", automatic: true },
        },
      ],
    });

    const insertBatch = batch.mock.calls[0]?.[0] as { args: unknown[] }[];
    const args = insertBatch[0]?.args;
    expect(args?.slice(-10, -2)).toEqual([
      JSON.stringify(companions),
      JSON.stringify({ plugin: 1 }),
      JSON.stringify(relations),
      JSON.stringify(brandColors),
      JSON.stringify(["HiDpiIcon"]),
      7,
      "Calculators & Converters",
      JSON.stringify({ page: "https://vlc.example/", automatic: true }),
    ]);
  });

  it("builds every filter/sort index on apps, after the rename swap has already dropped the old table", async () => {
    const { execute, batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [APP] });

    const executedSql = execute.mock.calls.map((call) => sqlOf(call[0]));
    for (const column of [
      "category",
      "content_type",
      "popularity",
      "last_updated",
      "installs_last_7_days",
      "name",
      "kind",
    ]) {
      expect(
        executedSql.some((sql) => sql.includes(`CREATE INDEX`) && sql.includes(`(${column})`)),
      ).toBe(true);
    }
    for (const composite of [
      "(content_type, category)",
      "(content_type, popularity)",
      "(content_type, last_updated)",
      "(content_type, installs_last_7_days)",
      "(category, popularity)",
    ]) {
      expect(
        executedSql.some((sql) => sql.includes("CREATE INDEX") && sql.includes(composite)),
      ).toBe(true);
    }

    // Every index statement targets the final `apps` table (never
    // `apps_next`) — building them on apps_next before the swap would
    // collide with a previous run's same-named indexes still attached to
    // the live `apps` table, since SQLite index names are global to the
    // database, not scoped per table (real failure, found live
    // 2026-09-03: CI's second publish to preview hit exactly this).
    const indexStatements = executedSql.filter((sql) => sql.includes("CREATE INDEX"));
    expect(indexStatements.length).toBeGreaterThan(0);
    expect(indexStatements.every((sql) => /\bON apps\(/.test(sql))).toBe(true);
    expect(indexStatements.every((sql) => !sql.includes("apps_next"))).toBe(true);

    // And they run strictly after the batch that does the rename swap +
    // apps_old drop — using vitest's cross-mock invocationCallOrder
    // since execute/batch are separate mock functions with independent
    // call arrays.
    const swapBatchOrder = batch.mock.invocationCallOrder[1];
    const firstIndexOrder =
      execute.mock.invocationCallOrder[executedSql.indexOf(indexStatements[0] ?? "")];
    expect(firstIndexOrder).toBeGreaterThan(swapBatchOrder ?? 0);
  });

  it("retries an 'already exists' index failure once (transient Turso consistency lag) and succeeds", async () => {
    vi.useFakeTimers();
    try {
      const { batch } = fakeClient(false);
      let failedOnce = false;
      const execute = vi.fn<Client["execute"]>().mockImplementation(async (sql) => {
        const text = sqlOf(sql);
        if (text.includes("CREATE INDEX idx_apps_category ON") && !failedOnce) {
          failedOnce = true;
          throw new Error("SQLite error: index idx_apps_category already exists");
        }
        return { rows: [] } as never;
      });
      const tursoClient = createTursoClient({ url: "file::memory:" }, {
        execute,
        batch,
      } as unknown as Client);

      const publishPromise = tursoClient.publish({
        generatedAt: "2026-01-01T00:00:00.000Z",
        apps: [APP],
      });
      await vi.runAllTimersAsync();
      await publishPromise;

      const categoryIndexCalls = execute.mock.calls.filter((call) =>
        sqlOf(call[0]).includes("CREATE INDEX idx_apps_category ON"),
      );
      // First attempt fails, retry succeeds — publish() doesn't throw.
      expect(categoryIndexCalls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up and rethrows after repeated 'already exists' failures, rather than silently skipping the index", async () => {
    // Real timers here (not fake, per the test above) — the retry
    // backoff is short (<=1s total across 3 attempts) and mixing fake
    // timers with an `expect(...).rejects` assertion that must resolve
    // before the timers advance runs into oxlint's valid-expect rule
    // (the assertion can't be split into a stored promise and awaited
    // later just to interleave `vi.runAllTimersAsync()`).
    const { batch } = fakeClient(false);
    const execute = vi.fn<Client["execute"]>().mockImplementation(async (sql) => {
      const text = sqlOf(sql);
      if (text.includes("CREATE INDEX idx_apps_category ON")) {
        throw new Error("SQLite error: index idx_apps_category already exists");
      }
      return { rows: [] } as never;
    });
    const tursoClient = createTursoClient({ url: "file::memory:" }, {
      execute,
      batch,
    } as unknown as Client);

    await expect(
      tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [APP] }),
    ).rejects.toThrow("already exists");
  }, 5000);

  it("precomputes per-category counts (all/game/app) into meta instead of leaving them for a live COUNT(*) query", async () => {
    const { batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    const apps: AppRecord[] = [
      { ...APP, id: "a", category: "Graphics & Design" },
      { ...APP, id: "b", category: "Graphics & Design" },
      { ...APP, id: "c", category: "Strategy", contentType: "game" },
      { ...APP, id: "d", category: "Action", contentType: "game" },
      { ...APP, id: "e", category: "Action", contentType: "game" },
    ];

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps });

    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string; args?: unknown[] }[];
    const metaInsert = swapBatch.find((s) => s.sql.includes("INSERT INTO meta"));
    const args = metaInsert?.args as unknown[];

    expect(JSON.parse(metaValue(args, "categoryCounts:all") ?? "")).toEqual([
      { category: "Graphics & Design", count: 2 },
      { category: "Action", count: 2 },
      { category: "Strategy", count: 1 },
    ]);
    expect(JSON.parse(metaValue(args, "categoryCounts:game") ?? "")).toEqual([
      { category: "Action", count: 2 },
      { category: "Strategy", count: 1 },
    ]);
    expect(JSON.parse(metaValue(args, "categoryCounts:app") ?? "")).toEqual([
      { category: "Graphics & Design", count: 2 },
    ]);
  });

  it("precomputes trending/new/download-trending app-id lists per typeFilter, ranked and capped correctly", async () => {
    const { batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    const apps: AppRecord[] = [
      {
        ...APP,
        id: "low",
        iconUrl: "icon.png",
        popularity: 0.2,
        lastUpdated: "2026-01-01",
        installsLast7Days: 10,
      },
      {
        ...APP,
        id: "high",
        iconUrl: "icon.png",
        popularity: 0.9,
        lastUpdated: "2026-03-01",
        installsLast7Days: 90,
      },
      // No icon — excluded from every listing (HAS_VISUAL_ASSET gate), even though it out-ranks "high" on every metric.
      {
        ...APP,
        id: "no-icon",
        popularity: 0.99,
        lastUpdated: "2026-04-01",
        installsLast7Days: 999,
      },
      // A game — only shows up under typeFilter "all"/"game", never "app".
      { ...APP, id: "game", iconUrl: "icon.png", popularity: 0.5, contentType: "game" },
    ];

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps });

    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string; args?: unknown[] }[];
    const args = swapBatch.find((s) => s.sql.includes("INSERT INTO meta"))?.args as unknown[];
    const idsFor = (key: string) => JSON.parse(metaValue(args, key) ?? "[]") as string[];

    expect(idsFor("trending:all")).toEqual(["high", "game", "low"]);
    expect(idsFor("trending:app")).toEqual(["high", "low"]);
    expect(idsFor("trending:game")).toEqual(["game"]);
    expect(idsFor("newApps:all")).toEqual(["high", "low"]);
    expect(idsFor("downloadTrending:all")).toEqual(["high", "low"]);
  });

  it("precomputes a category preview (unscored apps last) and per-source trending app-id lists", async () => {
    const { batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    const apps: AppRecord[] = [
      {
        ...APP,
        id: "scored",
        category: "Utilities",
        iconUrl: "icon.png",
        popularity: 0.5,
        packages: [{ source: "flathub", name: "Scored" }],
      },
      { ...APP, id: "unscored", category: "Utilities", iconUrl: "icon.png" },
      // No icon — excluded from the category preview despite matching category.
      { ...APP, id: "no-icon", category: "Utilities" },
      {
        ...APP,
        id: "other-source",
        category: "Utilities",
        iconUrl: "icon.png",
        popularity: 0.9,
        packages: [{ source: "snap", name: "Other" }],
      },
    ];

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps });

    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string; args?: unknown[] }[];
    const args = swapBatch.find((s) => s.sql.includes("INSERT INTO meta"))?.args as unknown[];
    const idsFor = (key: string) => JSON.parse(metaValue(args, key) ?? "[]") as string[];

    // Scored apps first (by popularity), then unscored ones — never the iconless one.
    expect(idsFor("categoryPreview:Utilities")).toEqual(["other-source", "scored", "unscored"]);
    expect(idsFor("trendingBySource:flathub")).toEqual(["scored"]);
    expect(idsFor("trendingBySource:snap")).toEqual(["other-source"]);
  });

  it("precomputes the all-ages games, most popular first, icon required", async () => {
    const { batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);
    const game = (id: string, extra: Partial<AppRecord>): AppRecord => ({
      ...APP,
      id,
      contentType: "game",
      iconUrl: "icon.png",
      ageBracket: 3,
      ...extra,
    });
    const apps: AppRecord[] = [
      game("popular", { popularity: 0.9 }),
      game("less-popular", { popularity: 0.2 }),
      game("unscored", {}),
      game("rated-7", { popularity: 0.95, ageBracket: 7 }),
      game("unrated", { popularity: 0.95, ageBracket: undefined }),
      game("no-icon", { popularity: 0.95, iconUrl: undefined }),
      { ...APP, id: "an-app", iconUrl: "icon.png", ageBracket: 3, popularity: 0.99 },
    ];

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps });

    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string; args?: unknown[] }[];
    const args = swapBatch.find((s) => s.sql.includes("INSERT INTO meta"))?.args as unknown[];
    expect(JSON.parse(metaValue(args, FAMILY_GAMES_LISTING) ?? "[]")).toEqual([
      "popular",
      "less-popular",
      "unscored",
    ]);
  });

  it("lists each source's recently updated apps by that source's own newest date", async () => {
    const { batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);
    const apps: AppRecord[] = [
      withPackages("old-release", [{ source: "flathub", lastUpdated: "2026-01-01T00:00:00.000Z" }]),
      // Snap's date is the revision's upload, Flathub's the project's release.
      withPackages("both", [
        { source: "flathub", lastUpdated: "2026-03-01T00:00:00.000Z" },
        { source: "snap", builtAt: "2026-02-01T00:00:00.000Z" },
      ]),
      withPackages("no-date", [{ source: "flathub" }]),
      withPackages("future", [{ source: "flathub", lastUpdated: "2999-01-01T00:00:00.000Z" }]),
      {
        ...withPackages("no-icon", [{ source: "flathub", lastUpdated: "2026-05-01" }]),
        iconUrl: undefined,
      },
    ];

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps });

    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string; args?: unknown[] }[];
    const args = swapBatch.find((s) => s.sql.includes("INSERT INTO meta"))?.args as unknown[];
    const idsFor = (key: string) => JSON.parse(metaValue(args, key) ?? "[]") as string[];

    expect(idsFor("recentlyUpdatedBySource:flathub")).toEqual(["both", "old-release"]);
    expect(idsFor("recentlyUpdatedBySource:snap")).toEqual(["both"]);
  });

  it("builds the trigram search index from apps_next and swaps it in with apps, in the same transaction", async () => {
    const { execute, batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [APP] });

    const statements = execute.mock.calls.map(([statement]) => sqlOf(statement));
    const create = statements.findIndex((sql) =>
      sql.includes("CREATE VIRTUAL TABLE apps_fts_next"),
    );
    const fill = statements.findIndex((sql) => sql.includes("INSERT INTO apps_fts_next ("));
    const optimize = statements.findIndex((sql) => sql.includes("VALUES ('optimize')"));
    expect(statements[create]).toContain("fts5(id, name, short_description");
    expect(statements[create]).toContain("keywords, prominence UNINDEXED");
    expect(statements[create]).toContain("tokenize='trigram remove_diacritics 1'");
    expect(statements[create]).toContain("detail='full'");
    expect(statements[fill]).toContain("FROM apps_next");
    // apps' own rowids, so an incremental publish finds a search row by rowid.
    expect(statements[fill]).toContain(
      "SELECT rowid, id, name, short_description, search_keywords, search_prominence",
    );
    expect(create).toBeLessThan(fill);
    expect(fill).toBeLessThan(optimize);

    const swap =
      (batch.mock.calls[1]?.[0] as { sql: string }[] | undefined)?.map((s) => s.sql) ?? [];
    // First run: nothing to move out of the way.
    expect(swap).not.toContain("ALTER TABLE apps_fts RENAME TO apps_fts_old");
    expect(swap).toContain("ALTER TABLE apps_fts_next RENAME TO apps_fts");
  });

  it("renames the existing search index out of the way before swapping when one already exists", async () => {
    const { batch, client } = fakeClient(true);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [APP] });

    const swap =
      (batch.mock.calls[1]?.[0] as { sql: string }[] | undefined)?.map((s) => s.sql) ?? [];
    const out = swap.indexOf("ALTER TABLE apps_fts RENAME TO apps_fts_old");
    expect(out).toBeGreaterThan(-1);
    expect(swap.indexOf("ALTER TABLE apps_fts_next RENAME TO apps_fts")).toBeGreaterThan(out);
    expect(swap).toContain("DROP TABLE IF EXISTS apps_fts_old");
  });

  it("renames the existing apps table out of the way before swapping when one already exists", async () => {
    const { batch, client } = fakeClient(true);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [APP] });

    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string }[];
    expect(swapBatch.some((s) => s.sql.includes("ALTER TABLE apps RENAME TO apps_old"))).toBe(true);
    expect(swapBatch.some((s) => s.sql.includes("DROP TABLE IF EXISTS apps_old"))).toBe(true);
  });
});

/** A test app: `APP` with the given fields overridden. */
function appWith(overrides: Partial<AppRecord>): AppRecord {
  return { ...APP, ...overrides };
}

/** Every `[key, value]` pair bulk-upserted into `meta` through `execute()` (the browse keys are written outside the swap batch). */
function bulkMeta(execute: { mock: { calls: unknown[][] } }): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [statement] of execute.mock.calls) {
    const { sql, args } = statement as { sql?: string; args?: unknown[] };
    if (!sql?.includes("INSERT INTO meta") || !args) continue;
    for (let i = 0; i < args.length; i += 2) entries.set(args[i] as string, args[i + 1] as string);
  }
  return entries;
}

describe("precomputed listing rows", () => {
  it("pre-renders every listing as app's summary rows, in listing order, with packages cut to what a card reads", async () => {
    const { execute, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    await tursoClient.publish({
      generatedAt: "2026-01-01T00:00:00.000Z",
      apps: [
        {
          ...APP,
          id: "low",
          iconUrl: "low.png",
          popularity: 0.2,
          category: "Utilities",
          packages: [
            {
              source: "aur",
              name: "low",
              risk: "git",
              flavors: ["bin"],
              version: "1.0",
              deps: ["x"],
            },
          ],
        },
        {
          ...APP,
          id: "high",
          iconUrl: "high.png",
          popularity: 0.9,
          kind: "gui",
          contentType: "game",
          category: "Utilities",
          rating: { average: 4.5, count: 10 },
          packages: [
            {
              source: "flatpak-flathub",
              name: "high",
              rating: { average: 4, count: 3 },
              storeCollections: ["verified", "recently-updated"],
              screenshots: ["a.png"],
            },
          ],
        },
      ],
    });

    const meta = bulkMeta(execute);
    const rows = JSON.parse(meta.get("listingRows:trending:all") ?? "[]") as Record<
      string,
      unknown
    >[];

    expect(rows.map((row) => row.id)).toEqual(["high", "low"]);
    expect(rows[0]).toEqual({
      id: "high",
      name: "VLC",
      short_description: "Media player",
      icon_url: "high.png",
      kind: "gui",
      content_type: "game",
      category: "Utilities",
      rating_average: 4.5,
      rating_count: 10,
      packages_json: JSON.stringify([
        {
          source: "flatpak-flathub",
          rating: { average: 4, count: 3 },
          storeCollections: ["verified"],
        },
      ]),
    });
    expect(JSON.parse(rows[1]?.packages_json as string)).toEqual([
      { source: "aur", risk: "git", flavors: ["bin"] },
    ]);
    expect(rows[1]).toMatchObject({ kind: null, content_type: null, rating_average: null });
    // Every listing key gets its rows, same ids as the id list itself.
    expect(meta.has("listingRows:categoryPreview:Utilities")).toBe(true);
    expect(meta.has("listingRows:trendingBySource:aur")).toBe(true);
  });
});

describe("precomputed browse keys", () => {
  // generatedAt below, digits only
  const GEN = "20260101000000000";

  it("counts every non-empty filter combination under a generation, and points browseKeys at it inside the swap", async () => {
    const { execute, batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);

    await tursoClient.publish({
      generatedAt: "2026-01-01T00:00:00.000Z",
      apps: [
        {
          ...APP,
          id: "a",
          kind: "gui",
          category: "Utilities",
          licenseKind: "free",
          ageBracket: 3,
          packages: [
            { source: "flathub", name: "a" },
            { source: "snap", name: "a" },
          ],
        },
        {
          ...APP,
          id: "b",
          contentType: "game",
          category: "Action",
          ageBracket: 16,
          packages: [{ source: "flathub", name: "b" }],
        },
        { ...APP, id: "c", packages: [{ source: "aur", name: "c" }] },
      ],
    });

    const meta = bulkMeta(execute);
    const count = (key: string): number | undefined =>
      meta.has(`count:${GEN}:${key}`) ? Number(meta.get(`count:${GEN}:${key}`)) : undefined;

    expect(count("all:all:*:*")).toBe(3);
    expect(count("gui:all:*:*")).toBe(1);
    expect(count("cli:all:*:*")).toBe(2);
    expect(count("all:game:*:*")).toBe(1);
    expect(count("all:app:*:*")).toBe(2);
    expect(count("all:all:flathub:*")).toBe(2);
    expect(count("all:all:snap:*")).toBe(1);
    expect(count("all:all:*:Utilities")).toBe(1);
    expect(count("gui:app:snap:Utilities")).toBe(1);
    expect(count("cli:game:flathub:Action")).toBe(1);
    // No app is both gui and a game: a missing key is how an empty
    // combination reads (app treats it as 0), so it must not be written.
    expect(count("gui:game:*:*")).toBeUndefined();
    // An app with no category counts toward category-less keys only.
    expect(count("all:all:aur:*")).toBe(1);
    // Free-software counts, under their own prefix: only "a" is free.
    const freeCount = (key: string): number | undefined =>
      meta.has(`countFree:${GEN}:${key}`) ? Number(meta.get(`countFree:${GEN}:${key}`)) : undefined;
    expect(freeCount("all:all:*:*")).toBe(1);
    expect(freeCount("gui:app:snap:Utilities")).toBe(1);
    expect(freeCount("all:game:*:*")).toBeUndefined();
    // "Suitable for" counts: "a" (all ages) meets every age, "b" (16+)
    // only 16, "c" is unrated and meets none.
    const ageCount = (key: string): number | undefined =>
      meta.has(`countAge:${GEN}:${key}`) ? Number(meta.get(`countAge:${GEN}:${key}`)) : undefined;
    expect(ageCount("3:*:all:all:*:*")).toBe(1);
    expect(ageCount("12:*:all:all:*:*")).toBe(1);
    expect(ageCount("16:*:all:all:*:*")).toBe(2);
    expect(ageCount("16:*:cli:game:flathub:*")).toBe(1);
    expect(ageCount("16:*:cli:game:*:Action")).toBe(1);
    expect(ageCount("7:free:gui:app:snap:*")).toBe(1);
    expect(ageCount("7:free:gui:app:*:Utilities")).toBe(1);
    // A source and a category together is counted live, never keyed.
    expect(ageCount("16:*:cli:game:flathub:Action")).toBeUndefined();
    expect(ageCount("16:free:all:game:*:*")).toBeUndefined();
    expect(ageCount("18:*:all:all:*:*")).toBeUndefined();
    expect(ageCount("16:*:all:all:aur:*")).toBeUndefined();
    expect(
      [...meta.keys()].some((key) => key.startsWith(`count:${GEN}:`) && key.endsWith(":")),
    ).toBe(false);

    // The generation only becomes visible through the swap transaction.
    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string; args?: unknown[] }[];
    const swapMeta = swapBatch.find((s) => s.sql.includes("INSERT INTO meta"));
    expect(JSON.parse(metaValue(swapMeta?.args as unknown[], "browseKeys") ?? "")).toEqual({
      generation: GEN,
      sourceIdsChunkSize: 500,
      freeCounts: true,
      categoryIds: true,
      ageFilter: true,
      subcategories: true,
    });
    expect(meta.has("browseKeys")).toBe(false);
  });

  it("drops every row the new dataset doesn't produce after a full swap: the previous generation, a category gone", async () => {
    const db = createClient({ url: "file::memory:" });
    const tursoClient = createTursoClient({ url: "file::memory:" }, db);
    const tool = { ...APP, id: "t", category: "Utilities" };

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [APP, tool] });
    await tursoClient.publish(
      { generatedAt: "2026-02-01T00:00:00.000Z", apps: [APP] },
      { full: true },
    );

    const keys = (await db.execute(`SELECT key FROM meta`)).rows.map((row) => String(row.key));
    expect(keys.filter((key) => key.includes(GEN))).toEqual([]);
    expect(keys.filter((key) => key.includes("Utilities"))).toEqual([]);
  });

  it("orders each source's id chunks exactly like SQLite's ORDER BY name ASC (UTF-8 byte order), and chunks at 500", async () => {
    const db = createClient({ url: "file::memory:" });
    const tursoClient = createTursoClient({ url: "file::memory:" }, db);

    // Names chosen to break a naive JS comparison: case (BINARY sorts
    // uppercase first), accents, a fullwidth BMP letter (U+FF21) and an
    // emoji (outside the BMP — UTF-16 puts it *before* U+FF21, UTF-8
    // bytes after it), and two apps sharing one name.
    const tricky = ["Zebra", "apple", "Äpfel", "Ａ fullwidth", "😀 emoji", "same", "same", "Same"];
    const apps: AppRecord[] = [
      ...tricky.map((name, i) =>
        appWith({ id: `aur:tricky-${i}`, name, packages: [{ source: "aur", name }] }),
      ),
      ...Array.from({ length: 1200 }, (_, i) =>
        appWith({
          id: `aur:bulk-${String(i).padStart(4, "0")}`,
          name: `bulk-${(i * 7919) % 1200}`,
          packages: [{ source: "aur", name: "x" }],
        }),
      ),
      { ...APP, id: "flathub:other", name: "Other", packages: [{ source: "flathub", name: "o" }] },
    ];

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps });

    const rows = await db.execute(
      `SELECT key, value FROM meta WHERE key LIKE 'sourceIds:${GEN}:aur:%'`,
    );
    const chunks = rows.rows.map((row) => ({
      index: Number(String(row.key).split(":").at(-1)),
      ids: JSON.parse(String(row.value)) as string[],
    }));
    // A fresh array, safe to sort in place (toSorted() needs ES2023).
    // eslint-disable-next-line unicorn/no-array-sort
    chunks.sort((a, b) => a.index - b.index);
    expect(chunks.map((chunk) => chunk.ids.length)).toEqual([500, 500, 208]);

    const fromSql = await db.execute(
      `SELECT id FROM apps WHERE packages_json LIKE '%"source":"aur"%' ORDER BY name ASC, id ASC`,
    );
    expect(chunks.flatMap((chunk) => chunk.ids)).toEqual(fromSql.rows.map((row) => String(row.id)));

    // And the count the app uses for the total / for reading `name DESC`
    // from the end agrees with the list.
    const total = await db.execute(
      `SELECT value FROM meta WHERE key = 'count:${GEN}:all:all:aur:*'`,
    );
    expect(Number(total.rows[0]?.value)).toBe(1208);
  });

  it("lists each age filter's rated apps in name order, per type, matching SQL's own answer", async () => {
    const db = createClient({ url: "file::memory:" });
    const tursoClient = createTursoClient({ url: "file::memory:" }, db);
    const brackets = [3, 7, 12, 16, 18, undefined];
    const apps: AppRecord[] = Array.from({ length: 1300 }, (_, i) =>
      appWith({
        id: `aur:age-${String(i).padStart(4, "0")}`,
        name: `age-${(i * 7919) % 1300}`,
        contentType: i % 3 === 0 ? "game" : undefined,
        ageBracket: brackets[i % brackets.length],
        packages: [{ source: "aur", name: "x" }],
      }),
    );

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps });

    const listed = async (age: number, type: string) => {
      const rows = await db.execute(
        `SELECT key, value FROM meta WHERE key LIKE 'ageIds:${GEN}:${age}:${type}:%'`,
      );
      return rows.rows
        .map((row) => ({
          index: Number(String(row.key).split(":").at(-1)),
          ids: JSON.parse(String(row.value)) as string[],
        }))
        .toSorted((a, b) => a.index - b.index)
        .flatMap((part) => part.ids);
    };
    const fromSql = async (age: number, where: string) =>
      (
        await db.execute({
          sql: `SELECT id FROM apps WHERE age_bracket <= ? ${where} ORDER BY name ASC, id ASC`,
          args: [age],
        })
      ).rows.map((row) => String(row.id));

    const filters = [3, 7, 12, 16].flatMap((age) => [
      [age, "all", ""] as const,
      [age, "game", "AND content_type = 'game'"] as const,
      [age, "app", "AND content_type IS NULL"] as const,
    ]);
    const compared = await Promise.all(
      filters.map(async ([age, type, where]) => [
        await listed(age, type),
        await fromSql(age, where),
      ]),
    );
    for (const [fromMeta, expected] of compared) expect(fromMeta).toEqual(expected);
    // Chunked at 500, like the source lists: 4 of 6 brackets meet 12.
    expect(
      (await db.execute(`SELECT key FROM meta WHERE key LIKE 'ageIds:${GEN}:12:all:%'`)).rows,
    ).toHaveLength(2);
    expect(await listed(18, "all")).toEqual([]);
  });

  it("replaces a previous generation instead of leaving its counts behind (a combination that dropped to zero must not keep its old count)", async () => {
    const db = createClient({ url: "file::memory:" });
    const tursoClient = createTursoClient({ url: "file::memory:" }, db);
    const game = {
      ...APP,
      id: "g",
      contentType: "game" as const,
      packages: [{ source: "gog", name: "g" }],
    };

    await tursoClient.publish({ generatedAt: "2026-01-01T00:00:00.000Z", apps: [APP, game] });
    expect(
      (await db.execute(`SELECT value FROM meta WHERE key = 'count:${GEN}:all:all:gog:*'`)).rows,
    ).toHaveLength(1);

    // Second publish, incremental: the only gog app is gone, and so is every
    // key counting it, while the live generation keeps its name.
    const report = await tursoClient.publish({
      generatedAt: "2026-02-01T00:00:00.000Z",
      apps: [APP],
    });
    expect(report.mode).toBe("incremental");
    const gogKeys = async () =>
      (await db.execute(`SELECT key FROM meta WHERE key LIKE '%:gog:%'`)).rows.map((row) =>
        String(row.key),
      );
    expect(await gogKeys()).toEqual([]);
    const keys = (
      await db.execute(`SELECT key FROM meta WHERE key LIKE 'count:%' OR key LIKE 'sourceIds:%'`)
    ).rows.map((row) => String(row.key));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((key) => key.includes(`:${GEN}:`))).toBe(true);

    // A full publish moves everything to the new generation.
    await tursoClient.publish(
      { generatedAt: "2026-02-01T00:00:00.000Z", apps: [APP, game] },
      { full: true },
    );
    await tursoClient.publish(
      { generatedAt: "2026-02-01T00:00:00.000Z", apps: [APP] },
      { full: true },
    );
    expect(await gogKeys()).toEqual([]);
    const fullKeys = (
      await db.execute(`SELECT key FROM meta WHERE key LIKE 'count:%' OR key LIKE 'sourceIds:%'`)
    ).rows.map((row) => String(row.key));
    expect(fullKeys.every((key) => key.includes(":20260201000000000:"))).toBe(true);
    expect(
      JSON.parse(
        String(
          (await db.execute(`SELECT value FROM meta WHERE key = 'browseKeys'`)).rows[0]?.value,
        ),
      ),
    ).toEqual({
      generation: "20260201000000000",
      sourceIdsChunkSize: 500,
      freeCounts: true,
      categoryIds: true,
      ageFilter: true,
      subcategories: true,
    });
  });
});

const entry = (id: string, extra: Partial<AppRecord>) => ({
  id,
  name: Buffer.from(id),
  app: { ...APP, id, name: id, ...extra } as AppRecord,
});

describe("byPopularFirst", () => {
  it("lists scored apps with an icon first, then iconed ones A-Z, then scored ones without, then the rest", () => {
    const entries = [
      entry("zz-plain", {}),
      entry("perl", { popularity: 0.99 }),
      entry("b-icon", { iconUrl: "b.png" }),
      entry("kate", { iconUrl: "k.png", popularity: 0.5 }),
      entry("a-icon", { iconUrl: "a.png" }),
      entry("imhex", { iconUrl: "i.png", popularity: 0.9 }),
      entry("aa-plain", {}),
    ];
    // eslint-disable-next-line unicorn/no-array-sort
    expect(entries.sort(byPopularFirst).map((e) => e.id)).toEqual([
      "imhex",
      "kate",
      "a-icon",
      "b-icon",
      "perl",
      "aa-plain",
      "zz-plain",
    ]);
  });
});

describe("sourceTerms meta", () => {
  it("writes the dataset's source terms to meta, for app's per-source pages", async () => {
    const { batch, client } = fakeClient(false);
    const tursoClient = createTursoClient({ url: "file::memory:" }, client);
    const sourceTerms = { checkedOn: "2026-11-10", disclaimer: "x", sources: {} };
    await tursoClient.publish({
      generatedAt: "2026-01-01T00:00:00.000Z",
      apps: [APP],
      sourceTerms,
    });

    const swapBatch = batch.mock.calls[1]?.[0] as { sql: string; args?: unknown[] }[];
    const args = swapBatch.find((s) => s.sql.includes("INSERT INTO meta"))?.args as unknown[];
    expect(JSON.parse(metaValue(args, "sourceTerms") ?? "null")).toEqual(sourceTerms);
  });
});
