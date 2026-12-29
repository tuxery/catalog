import { describe, expect, it, vi } from "vitest";
import type { GraphqlResponse } from "../github-stars/fetch";
import { lookupRepos, mapItems, resolveEntries } from "./fetch";
import type { AppImageCacheEntry } from "./types";

describe("mapItems", () => {
  it("maps an item with a GitHub link to a cache entry", () => {
    const items = [
      {
        name: "Krita",
        description: "Digital painting, illustration, and animation",
        links: [
          { type: "GitHub", url: "KDE/krita" },
          { type: "Download", url: "https://github.com/KDE/krita/releases" },
        ],
        icons: ["Krita/icons/512x512/krita.png"],
        screenshots: ["Krita/screenshot.png"],
        license: "GPL-3.0-or-later",
        authors: [{ name: "KDE", url: "https://github.com/KDE" }],
      },
    ];

    expect(mapItems(items)).toEqual([
      {
        name: "Krita",
        description: "Digital painting, illustration, and animation",
        repo: "KDE/krita",
        iconFilename: "krita.png",
        iconUrl: "https://appimage.github.io/database/Krita/icons/512x512/krita.png",
        screenshots: ["https://appimage.github.io/database/Krita/screenshot.png"],
        license: "GPL-3.0-or-later",
        developer: "KDE",
        links: { "vcs-browser": "https://github.com/KDE/krita" },
        homepage: "https://github.com/KDE/krita",
      },
    ]);
  });

  it("keeps a screenshot that is already a full URL", () => {
    const [mapped] = mapItems([
      {
        name: "Glint",
        links: [{ type: "GitHub", url: "orphytype/glint" }],
        screenshots: ["https://example.org/glint.png"],
      },
    ]);
    expect(mapped?.screenshots).toEqual(["https://example.org/glint.png"]);
  });

  it("drops items with no GitHub link", () => {
    const items = [
      {
        name: "No Repo",
        description: "Nothing to link to",
        links: [{ type: "Download", url: "x" }],
      },
      { name: "Null Links", description: "links is null in the real feed sometimes", links: null },
    ];

    expect(mapItems(items)).toEqual([]);
  });

  it("ignores authors without a text name", () => {
    const [mapped] = mapItems([
      {
        name: "Odd",
        links: [{ type: "GitHub", url: "owner/odd" }],
        authors: [{ name: 42 }, { name: null }, { name: " Ada " }, {}],
        license: 7,
      },
    ]);

    expect(mapped?.developer).toBe("Ada");
    expect(mapped?.license).toBeUndefined();
  });

  it("drops items with no name", () => {
    expect(mapItems([{ links: [{ type: "GitHub", url: "owner/repo" }] }])).toEqual([]);
  });

  it("falls back to an empty description and no icon when absent", () => {
    const items = [{ name: "Bare", links: [{ type: "GitHub", url: "owner/bare" }] }];

    expect(mapItems(items)).toEqual([
      {
        name: "Bare",
        description: "",
        repo: "owner/bare",
        iconFilename: undefined,
        iconUrl: undefined,
        screenshots: undefined,
        license: undefined,
        developer: undefined,
        links: { "vcs-browser": "https://github.com/owner/bare" },
        homepage: "https://github.com/owner/bare",
      },
    ]);
  });
});

function entry(overrides: Partial<AppImageCacheEntry>): AppImageCacheEntry {
  return { name: "example", description: "", repo: "owner/example", ...overrides };
}

describe("resolveEntries", () => {
  it("takes the version GitHub gave, even when it gave none", () => {
    const entries = [entry({ repo: "a/a" }), entry({ repo: "b/no-releases" })];
    const lookups = new Map([
      ["a/a", { exists: true, version: "v2" }],
      ["b/no-releases", { exists: true }],
    ]);
    const previous = entries.map((e) => ({ ...e, version: "v1" }));

    const resolved = resolveEntries(entries, lookups, previous);

    expect(resolved.map((e) => e.version)).toEqual(["v2", undefined]);
  });

  it("drops entries whose repo is confirmed gone", () => {
    const entries = [entry({ repo: "a/here" }), entry({ repo: "b/gone" })];
    const lookups = new Map([
      ["a/here", { exists: true }],
      ["b/gone", { exists: false }],
    ]);

    expect(resolveEntries(entries, lookups, entries).map((e) => e.repo)).toEqual(["a/here"]);
  });

  it("keeps the previous version of a repo GitHub didn't answer for", () => {
    const entries = [entry({ repo: "a/known" }), entry({ repo: "b/new" })];
    const previous = [entry({ repo: "a/known", version: "v1" })];

    const resolved = resolveEntries(entries, new Map(), previous);

    expect(resolved.map((e) => [e.repo, e.version])).toEqual([
      ["a/known", "v1"],
      ["b/new", undefined],
    ]);
  });
});

describe("lookupRepos", () => {
  it("tells released, unreleased and gone repositories apart", async () => {
    const post = vi.fn<(query: string) => Promise<GraphqlResponse>>(async () => ({
      status: 200,
      body: {
        data: { r0: { latestRelease: { tagName: "v1" } }, r1: { latestRelease: null }, r2: null },
        errors: [{ type: "NOT_FOUND", path: ["r2"] }],
      },
    }));

    const lookups = await lookupRepos(["a/a", "b/b", "c/c", "a/a"], post);

    expect(post).toHaveBeenCalledTimes(1);
    expect([...lookups]).toEqual([
      ["a/a", { exists: true, version: "v1" }],
      ["b/b", { exists: true, version: undefined }],
      ["c/c", { exists: false }],
    ]);
  });

  it("stops when GitHub keeps refusing, leaving the rest unanswered", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const repos = Array.from({ length: 250 }, (_, i) => `owner/repo-${i}`);
    const data = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`r${i}`, { latestRelease: { tagName: "v1" } }]),
    );
    const post = vi
      .fn<(query: string) => Promise<GraphqlResponse>>()
      .mockResolvedValueOnce({ status: 200, body: { data } })
      .mockResolvedValue({ status: 403 });

    const lookups = await lookupRepos(repos, post, async () => {});

    expect(lookups.size).toBe(100);
    expect(lookups.has("owner/repo-100")).toBe(false);
    vi.restoreAllMocks();
  });
});
