import { fileURLToPath } from "node:url";
import { toMapByKey } from "helpers4/map";
import { z } from "zod";
import { readJson } from "../_shared/json";
import { isBuildVariant } from "../match/group";
import { standaloneAppId } from "../match/keys";
import type { CatalogApp } from "./types";

const SCREENSHOT_OVERRIDES_PATH = fileURLToPath(
  new URL("../../../config/enrich-screenshots.json", import.meta.url),
);

const HttpsUrlSchema = z.url({ protocol: /^https$/ });

const entryBase = z.object({
  appId: z.string().describe('The app\'s catalog id, as in its page URL, e.g. "gimp".'),
  checkedOn: z.iso.date().describe("The day the images (or their absence) were last checked."),
  model: z.string().optional().describe("The model that searched, when an LLM did."),
});

const ScreenshotOverrideSchema = z.discriminatedUnion("action", [
  entryBase.extend({
    action: z
      .literal("use")
      .describe(
        "Show these images. A human's pick replaces any source's; an LLM's find only fills an app no source has screenshots for.",
      ),
    images: z
      .array(HttpsUrlSchema)
      .min(1)
      .describe(
        "Direct links to the images, in display order. For a repository, pin the commit: a branch link breaks when the file moves.",
      ),
    page: HttpsUrlSchema.describe(
      "The project's own page the images are shown on, credited under them.",
    ),
    addedBy: z.enum(["human", "llm"]).describe("Who picked the images."),
    reviewed: z
      .boolean()
      .optional()
      .describe(
        "Set to true once a human has looked at an LLM's find: the site stops saying it was found automatically. Its rank doesn't change.",
      ),
  }),
  entryBase.extend({
    action: z.literal("hide").describe("Never show these images, whatever source they come from."),
    images: z
      .array(HttpsUrlSchema)
      .min(1)
      .optional()
      .describe("The images to drop, as the source links them. Leave out to drop all of them."),
    reason: z.string().describe("What is wrong with them — required so it's auditable later."),
  }),
  entryBase.extend({
    action: z
      .literal("none")
      .describe("Searched, nothing usable found: the next search round skips this app."),
  }),
]);

export type ScreenshotOverride = z.infer<typeof ScreenshotOverrideSchema>;

export const ScreenshotOverridesListSchema = z
  .array(ScreenshotOverrideSchema)
  .refine(
    (entries) =>
      new Set(entries.map((entry) => `${entry.appId} ${entry.action}`)).size === entries.length,
    { error: "An app can only have one entry per action." },
  )
  .meta({
    title: "Enrich: screenshots",
    description:
      "Screenshots picked by hand or found by an LLM on a project's own pages, source images to hide, and apps already searched without result. Only links are kept, never the images.",
  });

/** Where an app's `screenshots` come from, for the site to credit them. */
export type ScreenshotsOrigin =
  | { source: string }
  | {
      page: string;
      /** An LLM found them and no human has looked yet. */
      automatic?: true;
    };

/** Loads the screenshot overrides (`config/enrich-screenshots.json`, missing file reads as empty). */
export function loadScreenshotOverrides(): ScreenshotOverride[] {
  return readJson(SCREENSHOT_OVERRIDES_PATH, ScreenshotOverridesListSchema);
}

function setScreenshots(
  app: CatalogApp,
  screenshots: string[],
  origin: ScreenshotsOrigin | undefined,
): void {
  app.screenshots = screenshots.length > 0 ? screenshots : undefined;
  app.screenshotsOrigin = screenshots.length > 0 ? origin : undefined;
}

function hideScreenshots(app: CatalogApp, images: string[] | undefined): void {
  const kept = images ? (app.screenshots ?? []).filter((url) => !images.includes(url)) : [];
  setScreenshots(app, kept, app.screenshotsOrigin);
}

/**
 * Applies `entries`: hidden images go first, so an LLM's find can fill
 * the gap they leave. An entry is keyed by the app's id, or by the id one
 * of its default builds would have alone, so it survives a group picking
 * another naming package. One that no longer resolves is skipped. Mutates
 * `apps` in place.
 */
export function applyScreenshotOverrides(apps: CatalogApp[], entries: ScreenshotOverride[]): void {
  if (entries.length === 0) return;
  const byId = toMapByKey(apps, (app) => app.id);
  const byMemberId = new Map<string, CatalogApp>();
  for (const app of apps) {
    for (const pkg of app.packages) {
      if (!isBuildVariant(pkg)) byMemberId.set(standaloneAppId(pkg), app);
    }
  }
  const find = (id: string) => byId.get(id) ?? byMemberId.get(id);

  for (const entry of entries) {
    if (entry.action !== "hide") continue;
    const app = find(entry.appId);
    if (app) hideScreenshots(app, entry.images);
  }
  for (const entry of entries) {
    if (entry.action !== "use") continue;
    const app = find(entry.appId);
    if (!app || (entry.addedBy === "llm" && app.screenshots)) continue;
    const automatic = entry.addedBy === "llm" && !entry.reviewed;
    setScreenshots(app, entry.images, { page: entry.page, ...(automatic && { automatic }) });
  }
}
