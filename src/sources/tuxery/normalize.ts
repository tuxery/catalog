import type { SourcedPackage } from "../types";
import type { KeyedPublisherPage } from "./types";

/**
 * A publisher page as a package of the `tuxery` source. Only what the page
 * states is set: an absent field leaves the page's other sources to fill
 * it. `name` is the exception (every package has one): when the page gives
 * none it stays empty here, and the match stage lends it the name of the
 * package it attaches to (`attachPublisherPages`).
 */
export function normalize(entries: KeyedPublisherPage[]): SourcedPackage[] {
  return entries.map(({ key, page }) => ({
    source: "tuxery",
    name: page.name ?? "",
    description: page.summary ?? "",
    // A page is not a release: same "unknown" as the hand-written AppImage list.
    version: "unknown",
    appId: key,
    ...(page.homepage && { homepage: page.homepage }),
    ...(page.iconUrl && { iconUrl: page.iconUrl }),
    ...(page.screenshots && { screenshots: page.screenshots }),
    ...(page.license && { license: page.license }),
    ...(page.developer && { developer: page.developer }),
    ...(page.links && { links: page.links }),
    ...(page.description && { longDescription: page.description }),
    page: {
      writtenBy: page.writtenBy,
      ...(page.attachTo.length > 0 && { attachTo: page.attachTo }),
      ...(page.id && { id: page.id }),
      ...(page.name && { named: true as const }),
      ...(page.type && { type: page.type }),
      ...(page.category && { category: page.category }),
    },
  }));
}
