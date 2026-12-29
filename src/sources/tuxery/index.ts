import type { SourcedPackage } from "../types";
import { normalize } from "./normalize";
import { readPublisherPages } from "./pages";

export { hasPublisherPagesDir, publisherPagesDir, readPublisherPages } from "./pages";
export { PAGE_ID_PATTERN, PublisherPageSchema } from "./types";
export type { KeyedPublisherPage, PublisherPage } from "./types";

/**
 * The approved publisher pages (tuxery/publisher-pages), as packages. No
 * cache file and no `fetch.ts`: the pages are already in git, written by
 * hand or, later, by the form a publisher fills in once the page is theirs.
 */
export async function searchTuxery(query: string): Promise<SourcedPackage[]> {
  void query;
  return normalize(readPublisherPages());
}
