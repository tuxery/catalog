import { fileURLToPath } from "node:url";
import { z } from "zod";
import { readJson } from "../curator/_shared/json";
import { subcategoryKey, type SearchKeywordsConfig } from "../store/search-index";

const SEARCH_KEYWORDS_PATH = fileURLToPath(
  new URL("../../config/search-keywords.json", import.meta.url),
);

const Terms = z
  .array(
    z
      .string()
      .min(3)
      .regex(/^[^|]+$/),
  )
  .min(1)
  .describe(
    "Words or short phrases people type that neither the apps' names nor their descriptions contain: a product they know from another system (`photoshop`), an everyday word (`spreadsheet`), a word in another language (`navigateur`). Three characters at least: the search can't look up less.",
  );

const Note = z
  .string()
  .optional()
  .describe("Why these terms lead here, when it isn't obvious. Never published.");

export const SearchKeywordsListSchema = z
  .array(
    z.union([
      z.strictObject({
        terms: Terms,
        apps: z
          .array(z.string().min(1))
          .min(1)
          .describe(
            "Ids of the apps to find with these terms (`CatalogApp.id`, the last part of the /app/<id>/ url). Keep it to the few apps somebody typing the term would want: every app listed ranks by its own prominence.",
          ),
        note: Note,
      }),
      z.strictObject({
        terms: Terms,
        category: z.string().min(1).describe("A category label: every app in it gets the terms."),
        subcategory: z
          .string()
          .min(1)
          .optional()
          .describe("Narrows `category` to one of its subcategories, by its label."),
        note: Note,
      }),
    ]),
  )
  .meta({
    title: "Store: extra words apps are found by",
    description:
      "Words the search should also find apps by, on top of their name, description, category, subcategory, developer and package names (which are indexed without being listed here). Published in each app's `search_keywords`; an app id, category or subcategory the dataset doesn't have is left out (`pnpm seed` names it).",
  });

export type SearchKeywordsEntry = z.infer<typeof SearchKeywordsListSchema>[number];

/** `config/search-keywords.json` (a missing file reads as empty), read at publish time like the homepage's must-haves. */
export function readSearchKeywords(path: string = SEARCH_KEYWORDS_PATH): SearchKeywordsEntry[] {
  return readJson(path, SearchKeywordsListSchema);
}

function append(target: Record<string, string[]>, key: string, terms: readonly string[]): void {
  (target[key] ??= []).push(...terms);
}

/** The entries grouped by what they point at, as the store reads them. */
export function toSearchKeywordsConfig(
  entries: readonly SearchKeywordsEntry[],
): Required<SearchKeywordsConfig> {
  const apps: Record<string, string[]> = {};
  const categories: Record<string, string[]> = {};
  const subcategories: Record<string, string[]> = {};
  for (const entry of entries) {
    if ("apps" in entry) {
      for (const id of entry.apps) append(apps, id, entry.terms);
    } else if (entry.subcategory !== undefined) {
      append(subcategories, subcategoryKey(entry.category, entry.subcategory), entry.terms);
    } else {
      append(categories, entry.category, entry.terms);
    }
  }
  return { apps, categories, subcategories };
}

/**
 * What the entries point at that a dataset doesn't have (an app whose id
 * changed, a category renamed), as readable names: those terms find
 * nothing until the file is fixed.
 */
export function unknownSearchKeywordTargets(
  config: Required<SearchKeywordsConfig>,
  apps: ReadonlyArray<{ id: string; category?: string; subcategory?: string }>,
): string[] {
  const ids = new Set<string>();
  const categories = new Set<string>();
  const subcategories = new Set<string>();
  for (const app of apps) {
    ids.add(app.id);
    if (app.category === undefined) continue;
    categories.add(app.category);
    if (app.subcategory !== undefined) {
      subcategories.add(subcategoryKey(app.category, app.subcategory));
    }
  }
  return [
    ...Object.keys(config.apps)
      .filter((id) => !ids.has(id))
      .map((id) => `app ${id}`),
    ...Object.keys(config.categories)
      .filter((category) => !categories.has(category))
      .map((category) => `category ${category}`),
    ...Object.keys(config.subcategories)
      .filter((key) => !subcategories.has(key))
      .map((key) => `subcategory ${key}`),
  ];
}
