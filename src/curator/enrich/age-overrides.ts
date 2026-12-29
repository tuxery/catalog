import { fileURLToPath } from "node:url";
import { z } from "zod";
import { readJson } from "../_shared/json";
import { ageBracket } from "./age-bracket";
import { appFinder } from "./config-ids";
import type { CatalogApp } from "./types";

const AGE_OVERRIDES_PATH = fileURLToPath(
  new URL("../../../config/enrich-age-ratings.json", import.meta.url),
);

/** `CatalogApp.ageRating.system` of an age set here rather than read from a source. */
export const TUXERY_AGE_SYSTEM = "tuxery";

const AgeOverrideSchema = z.object({
  appId: z.string().describe('The app\'s catalog id, as in its page URL, e.g. "pacman-aur:tits".'),
  minAge: z
    .literal([16, 18])
    .describe("Minimum age in years: 18 for adult content, 16 for a milder case."),
  reason: z
    .string()
    .min(1)
    .describe(
      "What the app or its store page says about itself that sets this age — required so the entry is auditable later. Never quote a restricted source.",
    ),
});

export type AgeOverride = z.infer<typeof AgeOverrideSchema>;

export const AgeOverridesListSchema = z.array(AgeOverrideSchema).meta({
  title: "Enrich: age ratings",
  description:
    "Minimum ages for apps with adult content that no source rates, or rates too low. Each entry rests on what the app says about itself, never on its category or a keyword alone. It can only raise an age: a source that is stricter wins. See docs/age-ratings.md.",
});

/** Loads the curated ages (`config/enrich-age-ratings.json`, missing file reads as empty). */
export function loadAgeOverrides(): AgeOverride[] {
  return readJson(AGE_OVERRIDES_PATH, AgeOverridesListSchema);
}

/**
 * Gives each listed app its curated age, unless its sources already say as
 * much or more. An entry follows its app when the app's id moves
 * (`appFinder`); an id that no longer resolves is skipped. Mutates `apps`
 * in place.
 */
export function applyAgeOverrides(apps: CatalogApp[], entries: AgeOverride[]): void {
  const find = appFinder(apps);
  for (const { appId, minAge } of entries) {
    const app = find(appId);
    if (!app || Number(app.ageRating?.value ?? -1) >= minAge) continue;
    app.ageRating = { system: TUXERY_AGE_SYSTEM, value: String(minAge) };
    app.ageBracket = ageBracket(minAge);
  }
}
