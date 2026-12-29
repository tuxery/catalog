import { describe, expect, it } from "vitest";
import { collectItems, collectSteamGames, commonsFileName, type SparqlRow } from "./fetch";

const entity = (id: string) => ({ value: `http://www.wikidata.org/entity/${id}` });
const direct = (id: string) => ({ value: `http://www.wikidata.org/prop/direct/${id}` });
const literal = (value: string) => ({ value });
const row = (id: string, value: string): SparqlRow => ({ item: entity(id), value: literal(value) });

describe("collectItems", () => {
  it("folds package and detail rows into one sorted entry per item", () => {
    const packages: SparqlRow[] = [
      { item: entity("Q698"), property: direct("P4655"), value: literal("org.mozilla.firefox") },
      { item: entity("Q698"), property: direct("P3454"), value: literal("firefox") },
      { item: entity("Q698"), property: direct("P3454"), value: literal("firefox") },
      { item: entity("Q59"), property: direct("P3442"), value: literal("php") },
      // Not a property we read: skipped.
      { item: entity("Q59"), property: direct("P6931"), value: literal("php") },
    ];
    const entries = collectItems(packages, {
      label: [{ item: entity("Q698"), value: literal("Firefox") }],
      websites: [{ item: entity("Q698"), value: literal("https://www.mozilla.org/firefox/") }],
      logos: [
        {
          item: entity("Q698"),
          value: literal(
            "http://commons.wikimedia.org/wiki/Special:FilePath/Firefox%20logo%2C%202019.svg",
          ),
        },
      ],
    });
    expect(entries).toEqual([
      { qid: "Q59", packages: { P3442: ["php"] } },
      {
        qid: "Q698",
        label: "Firefox",
        packages: { P4655: ["org.mozilla.firefox"], P3454: ["firefox"] },
        websites: ["https://www.mozilla.org/firefox/"],
        logos: ["Firefox logo, 2019.svg"],
      },
    ]);
  });
});

describe("collectSteamGames", () => {
  const games = collectSteamGames({
    ids: [
      row("Q1", "562860"),
      row("Q2", "10"),
      row("Q2", "20"),
      row("Q3", "30"),
      row("Q698", "40"),
    ],
    lutris: [row("Q1", "ion-fury"), row("Q9", "not-on-steam")],
    gog: [row("Q1", "game/ion_fury")],
  });

  it("keeps the items with one Steam id, and their Lutris and GOG slugs", () => {
    expect([...games]).toEqual([
      ["Q1", { id: "562860", lutris: ["ion-fury"], gog: ["ion_fury"] }],
      ["Q3", { id: "30" }],
      ["Q698", { id: "40" }],
    ]);
  });

  it("adds them to the items naming a package, or on their own when Lutris or GOG has them", () => {
    const packages = [{ ...row("Q698", "firefox"), property: direct("P3454") }];

    expect(collectItems(packages, {}, games)).toEqual([
      { qid: "Q1", packages: {}, steam: { id: "562860", lutris: ["ion-fury"], gog: ["ion_fury"] } },
      { qid: "Q698", packages: { P3454: ["firefox"] }, steam: { id: "40" } },
    ]);
  });
});

describe("commonsFileName", () => {
  it("decodes the file name of a Special:FilePath IRI", () => {
    expect(commonsFileName("http://commons.wikimedia.org/wiki/Special:FilePath/A%20b.png")).toBe(
      "A b.png",
    );
  });
});
