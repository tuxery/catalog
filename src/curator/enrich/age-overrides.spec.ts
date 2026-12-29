import { describe, expect, it } from "vitest";
import { applyAgeOverrides, loadAgeOverrides } from "./age-overrides";
import type { CatalogApp } from "./types";

function app(id: string, extra: Partial<CatalogApp> = {}): CatalogApp {
  return {
    id,
    name: id,
    shortDescription: "",
    packages: [{ source: "pacman-aur", name: id, description: "", version: "1" }],
    category: "Role-Playing",
    ...extra,
  } as CatalogApp;
}

describe("applyAgeOverrides", () => {
  it("rates an app no source rates", () => {
    const apps = [app("game")];
    applyAgeOverrides(apps, [{ appId: "game", minAge: 18, reason: "18+" }]);
    expect(apps[0]).toMatchObject({
      ageRating: { system: "tuxery", value: "18" },
      ageBracket: 18,
    });
  });

  it("raises a lower age, never lowers a higher one", () => {
    const apps = [
      app("low", { ageRating: { system: "min-age", value: "14" }, ageBracket: 16 }),
      app("high", { ageRating: { system: "min-age", value: "18" }, ageBracket: 18 }),
    ];
    applyAgeOverrides(apps, [
      { appId: "low", minAge: 18, reason: "x" },
      { appId: "high", minAge: 16, reason: "x" },
    ]);
    expect(apps.map((entry) => entry.ageRating)).toEqual([
      { system: "tuxery", value: "18" },
      { system: "min-age", value: "18" },
    ]);
  });

  it("skips an id that is not in the catalog", () => {
    const apps = [app("other")];
    applyAgeOverrides(apps, [{ appId: "gone", minAge: 18, reason: "x" }]);
    expect(apps[0]?.ageRating).toBeUndefined();
  });
});

describe("config/enrich-age-ratings.json", () => {
  it("is valid and lists each app once", () => {
    const ids = loadAgeOverrides().map((entry) => entry.appId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
