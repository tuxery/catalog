import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { CatalogApp } from "../curator";
import { readJson } from "../curator/_shared/json";
import type { WikidataCacheEntry, WikidataPackageProperty } from "../sources/wikidata";
import { lookupKey, PROPERTY_MAPPINGS } from "./wikidata-bridge";

const STEAM_LINK_EXCLUDE_PATH = fileURLToPath(
  new URL("../../config/steam-link-exclude.json", import.meta.url),
);

const SteamLinkExcludeSchema = z.object({
  qid: z
    .string()
    .regex(/^Q\d+$/)
    .describe('The game\'s Wikidata item, e.g. "Q20031743".'),
  name: z.string().describe("The game's name, for whoever reads this list."),
  reason: z.string().describe("Why the link would mislead, the source and when it was read."),
});

export type SteamLinkExclude = z.infer<typeof SteamLinkExcludeSchema>;

export const SteamLinkExcludeListSchema = z.array(SteamLinkExcludeSchema).meta({
  title: "Steam links: games left out",
  description:
    "Wikidata items that give no Steam link: the Linux version isn't on Steam or no longer works, or the products we list under that item aren't the game sold there.",
});

/** Loads `config/steam-link-exclude.json` (a missing file reads as empty). */
export function loadSteamLinkExcludes(): SteamLinkExclude[] {
  return readJson(STEAM_LINK_EXCLUDE_PATH, SteamLinkExcludeListSchema);
}

const LUTRIS_GAME = /^https:\/\/lutris\.net\/games\/([^/?#]+)/;
const GOG_GAME = /^https?:\/\/(?:www\.)?gog\.com\/(?:[a-z]{2}\/)?game\/([^/?#]+)/;

/** The keys a product is found by: its packages' own ids, and the Lutris and GOG pages they point to. */
function productKeys(app: CatalogApp): string[] {
  return app.packages.flatMap((pkg) => {
    const keys = [lookupKey(pkg.source, pkg.appId ?? pkg.name)];
    const lutris = pkg.source === "lutris" && LUTRIS_GAME.exec(pkg.homepage ?? "")?.[1];
    if (lutris) keys.push(lookupKey("lutris-game", lutris));
    const gog = GOG_GAME.exec(pkg.homepage ?? "")?.[1];
    if (gog) keys.push(lookupKey("gog-game", gog));
    return keys;
  });
}

/** The same keys on Wikidata's side. */
function itemKeys(item: WikidataCacheEntry): string[] {
  return [
    ...(Object.entries(item.packages) as [WikidataPackageProperty, string[]][]).flatMap(
      ([property, values]) =>
        PROPERTY_MAPPINGS[property].sources.flatMap((source) =>
          values.map((value) => lookupKey(source, value)),
        ),
    ),
    ...(item.steam?.lutris ?? []).map((slug) => lookupKey("lutris-game", slug)),
    ...(item.steam?.gog ?? []).map((slug) => lookupKey("gog-game", slug)),
  ];
}

/**
 * Puts a link to the game's Steam page (`links.steam`) on the games we
 * already list, from Wikidata alone: nothing is asked of Steam, and nothing
 * else of the item (genre, name, website) reaches the product. Products and
 * items meet by identifier only, a package id or a Lutris or GOG page. Not
 * by name: 30 of 50 such matches read on 2026-12-29 were other software
 * (Rust the game, Rust the language). Not by website either: Valheim's is
 * its server package's too. A product two Steam games claim gets no link.
 * Changes `apps` in place and returns how many got one.
 */
export function applySteamLinks(
  apps: readonly CatalogApp[],
  items: readonly WikidataCacheEntry[],
  excludes: readonly SteamLinkExclude[] = loadSteamLinkExcludes(),
): number {
  const excluded = new Set(excludes.map((entry) => entry.qid));
  const steamIds = new Map<string, Set<string>>();
  for (const item of items) {
    if (!item.steam || excluded.has(item.qid)) continue;
    for (const key of itemKeys(item)) {
      steamIds.set(key, (steamIds.get(key) ?? new Set()).add(item.steam.id));
    }
  }

  let linked = 0;
  for (const app of apps) {
    // The owner's choice is games: Krita, Godot and RetroArch are on Steam too.
    if (app.contentType !== "game") continue;
    const ids = new Set<string>();
    for (const key of productKeys(app)) {
      for (const id of steamIds.get(key) ?? []) ids.add(id);
    }
    if (ids.size !== 1) continue;
    app.links = { ...app.links, steam: `https://store.steampowered.com/app/${[...ids][0]}/` };
    linked++;
  }
  return linked;
}
