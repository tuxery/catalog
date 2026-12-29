import { describe, expect, it } from "vitest";
import type { CatalogApp } from "../curator";
import type { SourcedPackage } from "../sources";
import type { WikidataCacheEntry } from "../sources/wikidata";
import { applySteamLinks, loadSteamLinkExcludes } from "./steam-links";

function game(packages: Partial<SourcedPackage>[], overrides: Partial<CatalogApp> = {}) {
  return {
    id: "game",
    name: "Example",
    contentType: "game",
    category: "Action",
    packages: packages.map((pkg) => ({
      source: "lutris",
      name: "Example",
      description: "",
      version: "unknown",
      ...pkg,
    })),
    ...overrides,
  } as CatalogApp;
}

const lutrisPage = (slug: string) => ({ homepage: `https://lutris.net/games/${slug}/` });
const ION_FURY: WikidataCacheEntry = {
  qid: "Q1",
  packages: {},
  steam: { id: "562860", lutris: ["ion-fury"], gog: ["ion_fury"] },
};
const link = (id: string) => `https://store.steampowered.com/app/${id}/`;

describe("applySteamLinks", () => {
  it("links a game by its Lutris page, its GOG page or a package id", () => {
    const apps = [
      game([lutrisPage("ion-fury")]),
      game([{ source: "pacman-aur", homepage: "https://www.gog.com/en/game/ion_fury" }]),
      game([{ source: "flatpak-flathub", appId: "org.example.Game.desktop" }]),
    ];
    const items: WikidataCacheEntry[] = [
      ION_FURY,
      { qid: "Q2", packages: { P4655: ["org.example.Game"] }, steam: { id: "2" } },
    ];

    expect(applySteamLinks(apps, items, [])).toBe(3);
    expect(apps.map((app) => app.links?.steam)).toEqual([
      link("562860"),
      link("562860"),
      link("2"),
    ]);
  });

  it("never links by name or website, and keeps the game's other links", () => {
    const item = { ...ION_FURY, label: "Rust", websites: ["https://www.rust-lang.org"] };
    const rust = game([{ source: "pacman-aur", name: "rust" }], {
      name: "Rust",
      homepage: "https://www.rust-lang.org",
    });
    const linked = game([lutrisPage("ion-fury")], { links: { help: "https://example.org" } });

    expect(applySteamLinks([rust, linked], [item], [])).toBe(1);
    expect(rust.links).toBeUndefined();
    expect(linked.links).toEqual({ help: "https://example.org", steam: link("562860") });
  });

  it("leaves out apps, excluded items, items without a Steam page, and a game two items claim", () => {
    const apps = [
      game([lutrisPage("ion-fury")], { contentType: undefined }),
      game([lutrisPage("rocket-league")]),
      game([lutrisPage("no-steam")]),
      game([lutrisPage("wasteland")]),
    ];
    const items: WikidataCacheEntry[] = [
      ION_FURY,
      { qid: "Q20031743", packages: {}, steam: { id: "252950", lutris: ["rocket-league"] } },
      { qid: "Q3", packages: { P4162: ["no-steam"] } },
      { qid: "Q4", packages: {}, steam: { id: "259130", lutris: ["wasteland"] } },
      { qid: "Q5", packages: {}, steam: { id: "875800", lutris: ["wasteland"] } },
    ];

    expect(applySteamLinks(apps, items, loadSteamLinkExcludes())).toBe(0);
    expect(apps.every((app) => app.links === undefined)).toBe(true);
  });
});
