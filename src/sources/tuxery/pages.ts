import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PAGE_ID_PATTERN, PublisherPageSchema, type KeyedPublisherPage } from "./types";

/**
 * Where the approved publisher pages are: `TUXERY_PUBLISHER_PAGES_DIR`, else
 * a tuxery/publisher-pages checkout next to this repository (the dev
 * container clones it there), in its `pages/` folder. Git only, on purpose:
 * the pipeline never reads the database a publisher's draft is kept in, so
 * preview and prod are built from the same pages.
 */
export function publisherPagesDir(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env.TUXERY_PUBLISHER_PAGES_DIR ??
    fileURLToPath(new URL("../../../../publisher-pages/pages/", import.meta.url))
  );
}

/** Whether the pages can be read here. Without them the source reads as empty; a remote publish refuses to run. */
export function hasPublisherPagesDir(env: NodeJS.ProcessEnv = process.env): boolean {
  return existsSync(publisherPagesDir(env));
}

/**
 * Every page of `dir`, one per `<key>.json` file, in key order. Throws on
 * the first file that isn't a valid page, naming it: a page that half
 * applies is worse than a build that stops. Two pages asking for the same
 * id stop it too.
 */
export function readPublisherPages(dir: string = publisherPagesDir()): KeyedPublisherPage[] {
  if (!existsSync(dir)) return [];
  const pages: KeyedPublisherPage[] = [];
  const keyById = new Map<string, string>();
  for (const file of readdirSync(dir).toSorted()) {
    if (!file.endsWith(".json")) continue;
    const key = file.slice(0, -".json".length);
    if (!PAGE_ID_PATTERN.test(key)) {
      throw new Error(
        `publisher page ${file}: the file name must be lowercase letters, digits and hyphens`,
      );
    }
    const parsed = PublisherPageSchema.safeParse(JSON.parse(readFileSync(join(dir, file), "utf8")));
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      throw new Error(
        `publisher page ${file}: ${issue?.path.join(".") || "(root)"}: ${issue?.message ?? "invalid"}`,
      );
    }
    const { id } = parsed.data;
    if (id !== undefined) {
      const other = keyById.get(id);
      if (other !== undefined) {
        throw new Error(`publisher pages ${other}.json and ${file} both ask for the id "${id}"`);
      }
      keyById.set(id, key);
    }
    pages.push({ key, page: parsed.data });
  }
  return pages;
}
