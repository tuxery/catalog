import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { SourcedPackage } from "../../sources";
import { readJson } from "../_shared/json";
import type { MatchedApp } from "../match/group";

const HOMEPAGE_FIXES_PATH = fileURLToPath(
  new URL("../../../config/enrich-homepage-fixes.json", import.meta.url),
);

const HomepageFixSchema = z.object({
  host: z
    .string()
    .describe('The homepage\'s host as the sources give it, without "www.", e.g. "rdesktop.org".'),
  replacement: z
    .url({ protocol: /^https$/ })
    .describe("The project's page to link instead: its current site or its repository."),
  reason: z
    .string()
    .describe("What the old address shows now and when it was checked — auditable later."),
});

export type HomepageFix = z.infer<typeof HomepageFixSchema>;

export const HomepageFixesListSchema = z.array(HomepageFixSchema).meta({
  title: "Enrich: homepage fixes",
  description:
    "Homepages that no longer belong to the project (expired domain now showing ads or for sale) or never did, replaced on every package linking there, whatever its source.",
});

/** Loads the homepage fixes (`config/enrich-homepage-fixes.json`, missing file reads as empty). */
export function loadHomepageFixes(): HomepageFix[] {
  return readJson(HOMEPAGE_FIXES_PATH, HomepageFixesListSchema);
}

function hostOf(url: string): string | undefined {
  return URL.parse(url)?.host.replace(/^www\./, "");
}

/**
 * The groups with every listed homepage replaced. Runs after matching,
 * which still compares the homepages as the sources give them.
 */
export function fixHomepages(matched: MatchedApp[], fixes: HomepageFix[]): MatchedApp[] {
  const byHost = new Map(fixes.map((fix) => [fix.host, fix.replacement]));
  const replacementFor = (pkg: SourcedPackage) =>
    pkg.homepage === undefined ? undefined : byHost.get(hostOf(pkg.homepage) ?? "");
  return matched.map((app) =>
    app.packages.some(replacementFor)
      ? {
          ...app,
          packages: app.packages.map((pkg) => {
            const homepage = replacementFor(pkg);
            return homepage ? { ...pkg, homepage } : pkg;
          }),
        }
      : app,
  );
}
