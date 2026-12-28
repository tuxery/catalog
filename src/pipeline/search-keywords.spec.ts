import { describe, expect, it } from "vitest";
import {
  readSearchKeywords,
  toSearchKeywordsConfig,
  unknownSearchKeywordTargets,
} from "./search-keywords";

describe("config/search-keywords.json", () => {
  it("reads, and gives every target at least one term", () => {
    const config = toSearchKeywordsConfig(readSearchKeywords());
    expect(Object.keys(config.apps).length).toBeGreaterThan(0);
    expect(Object.keys(config.categories).length).toBeGreaterThan(0);
    expect(Object.keys(config.subcategories).length).toBeGreaterThan(0);
    for (const terms of Object.values(config.apps)) expect(terms.length).toBeGreaterThan(0);
  });
});

describe("toSearchKeywordsConfig", () => {
  it("groups the entries by what they point at, adding up the terms of one target", () => {
    const config = toSearchKeywordsConfig([
      { terms: ["photoshop"], apps: ["gimp", "krita"] },
      { terms: ["paint"], apps: ["krita"] },
      { terms: ["navigateur"], category: "Web Browsers" },
      { terms: ["courriel"], category: "Email", subcategory: "Email Clients" },
    ]);
    expect(config).toEqual({
      apps: { gimp: ["photoshop"], krita: ["photoshop", "paint"] },
      categories: { "Web Browsers": ["navigateur"] },
      subcategories: { "Email > Email Clients": ["courriel"] },
    });
  });
});

describe("unknownSearchKeywordTargets", () => {
  it("names what the dataset doesn't have", () => {
    const config = toSearchKeywordsConfig([
      { terms: ["photoshop"], apps: ["gimp", "gone"] },
      { terms: ["navigateur"], category: "Web Browsers" },
      { terms: ["jeux"], category: "Games" },
      { terms: ["courriel"], category: "Email", subcategory: "Email Clients" },
      { terms: ["serveur"], category: "Email", subcategory: "Servers" },
    ]);
    const apps = [
      { id: "gimp", category: "Graphics & Design" },
      { id: "firefox", category: "Web Browsers" },
      { id: "thunderbird", category: "Email", subcategory: "Email Clients" },
    ];
    expect(unknownSearchKeywordTargets(config, apps)).toEqual([
      "app gone",
      "category Games",
      "subcategory Email > Servers",
    ]);
  });
});
