import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { FilterExcludeListSchema, FilterKeepListSchema } from "../src/curator/filter/types";
import {
  MatchApartListSchema,
  MatchDenyListSchema,
  MatchForceListSchema,
  MatchTracksListSchema,
} from "../src/curator/match/types";
import { AppStoreTagsListSchema } from "../src/curator/enrich/app-store-frontend";
import { CategoriesAppsSchema, CategoriesGamesSchema } from "../src/curator/enrich/category";
import { CategoryRulesListSchema } from "../src/curator/enrich/category-rules";
import { GameCategoryRulesListSchema } from "../src/curator/enrich/game-category-rules";
import { DescriptionCategoryRulesListSchema } from "../src/curator/enrich/description-category-rules";
import { CategoryRefinementsListSchema } from "../src/curator/enrich/category-refinements";
import { SubcategoriesSchema } from "../src/curator/enrich/subcategory";
import { CompatWarningsListSchema } from "../src/curator/enrich/compat-warnings";
import { EnrichSuitesListSchema } from "../src/curator/enrich/suite";
import { DisplayNamesListSchema } from "../src/curator/enrich/display-name";
import { AgeOverridesListSchema } from "../src/curator/enrich/age-overrides";
import { HomepageFixesListSchema } from "../src/curator/enrich/homepage-fixes";
import { ScreenshotOverridesListSchema } from "../src/curator/enrich/screenshot-overrides";
import { LlmClassificationsListSchema } from "../src/curator/enrich/llm-classifications";
import { LlmModelsListSchema } from "../src/curator/enrich/llm-models";
import { FamilyCompanionsListSchema, FamilyRelationsListSchema } from "../src/curator/family/types";
import { GoldenListSchema } from "../src/pipeline/audit";
import { TriageSuggestionsListSchema } from "../src/pipeline/triage-prompt";
import { HomeMustHaveListSchema } from "../src/pipeline/home-must-have";
import { SearchKeywordsListSchema } from "../src/pipeline/search-keywords";
import { SteamLinkExcludeListSchema } from "../src/pipeline/steam-links";

/**
 * Regenerates every `config/*.json` file's checked-in `.schema.json`
 * twin from the Zod schema that already validates it at load time (see
 * `_shared/json.ts`'s `readJson`) — one source of truth for the TS
 * type, the runtime check, and the editor-facing JSON Schema, instead
 * of three things to keep in sync by hand. Colocated with the code that
 * defines each schema, not under `config/` — a JSON Schema is a typing
 * artifact, not tunable data, so it doesn't belong in the folder meant
 * to be edited without touching any TypeScript (see
 * `config/README.md`). Run by hand after changing a schema; the output
 * is committed, since `.vscode/settings.json` needs a real file on disk
 * to point editors at, not a build step contributors must run first.
 */
const SCHEMAS: { schema: z.ZodType; outFile: string }[] = [
  { schema: FilterKeepListSchema, outFile: "../src/curator/filter/filter-keep.schema.json" },
  {
    schema: FilterExcludeListSchema,
    outFile: "../src/curator/filter/filter-exclude.schema.json",
  },
  { schema: MatchForceListSchema, outFile: "../src/curator/match/match-force.schema.json" },
  { schema: MatchDenyListSchema, outFile: "../src/curator/match/match-deny.schema.json" },
  { schema: MatchApartListSchema, outFile: "../src/curator/match/match-apart.schema.json" },
  { schema: MatchTracksListSchema, outFile: "../src/curator/match/match-tracks.schema.json" },
  {
    schema: FamilyRelationsListSchema,
    outFile: "../src/curator/family/family-relations.schema.json",
  },
  {
    schema: FamilyCompanionsListSchema,
    outFile: "../src/curator/family/family-companions.schema.json",
  },
  { schema: GoldenListSchema, outFile: "../src/pipeline/audit-golden.schema.json" },
  {
    schema: TriageSuggestionsListSchema,
    outFile: "../src/pipeline/audit-llm-suggestions.schema.json",
  },
  { schema: HomeMustHaveListSchema, outFile: "../src/pipeline/home-must-have.schema.json" },
  { schema: SearchKeywordsListSchema, outFile: "../src/pipeline/search-keywords.schema.json" },
  {
    schema: SteamLinkExcludeListSchema,
    outFile: "../src/pipeline/steam-link-exclude.schema.json",
  },
  {
    schema: AppStoreTagsListSchema,
    outFile: "../src/curator/enrich/enrich-app-store-tags.schema.json",
  },
  {
    schema: CompatWarningsListSchema,
    outFile: "../src/curator/enrich/enrich-compat-warnings.schema.json",
  },
  { schema: EnrichSuitesListSchema, outFile: "../src/curator/enrich/enrich-suites.schema.json" },
  {
    schema: DisplayNamesListSchema,
    outFile: "../src/curator/enrich/enrich-display-names.schema.json",
  },
  {
    schema: AgeOverridesListSchema,
    outFile: "../src/curator/enrich/enrich-age-ratings.schema.json",
  },
  {
    schema: HomepageFixesListSchema,
    outFile: "../src/curator/enrich/enrich-homepage-fixes.schema.json",
  },
  {
    schema: ScreenshotOverridesListSchema,
    outFile: "../src/curator/enrich/enrich-screenshots.schema.json",
  },
  {
    schema: CategoryRulesListSchema,
    outFile: "../src/curator/enrich/category-rules.schema.json",
  },
  {
    schema: GameCategoryRulesListSchema,
    outFile: "../src/curator/enrich/game-category-rules.schema.json",
  },
  {
    schema: DescriptionCategoryRulesListSchema,
    outFile: "../src/curator/enrich/description-category-rules.schema.json",
  },
  {
    schema: CategoryRefinementsListSchema,
    outFile: "../src/curator/enrich/category-refinements.schema.json",
  },
  { schema: SubcategoriesSchema, outFile: "../src/curator/enrich/subcategories.schema.json" },
  { schema: CategoriesAppsSchema, outFile: "../src/curator/enrich/categories-apps.schema.json" },
  { schema: CategoriesGamesSchema, outFile: "../src/curator/enrich/categories-games.schema.json" },
  {
    schema: LlmClassificationsListSchema,
    outFile: "../src/curator/enrich/llm-classifications.schema.json",
  },
  { schema: LlmModelsListSchema, outFile: "../src/curator/enrich/llm-models.schema.json" },
];

for (const { schema, outFile } of SCHEMAS) {
  const path = fileURLToPath(new URL(outFile, import.meta.url));
  writeFileSync(path, JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n");
  console.log(`Wrote ${path}`);
}
