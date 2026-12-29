import {
  applyGithubStars,
  attachFamilies,
  enrichApps,
  filterPackages,
  groupPackages,
  orphanPublisherPages,
  type CatalogApp,
} from "../curator";
import { applyAgeOverrides, loadAgeOverrides } from "../curator/enrich/age-overrides";
import { applyDisplayNames, loadDisplayNames } from "../curator/enrich/display-name";
import { fixHomepages, loadHomepageFixes } from "../curator/enrich/homepage-fixes";
import {
  applyScreenshotOverrides,
  loadScreenshotOverrides,
} from "../curator/enrich/screenshot-overrides";
import type { LlmClassificationEntry } from "../curator/enrich/llm-classifications";
import {
  readGithubStars,
  searchAllSources,
  type GithubStarsCacheEntry,
  type SourcedPackage,
} from "../sources";
import { readWikidataItems } from "../sources/wikidata";
import { readBuildInfo, type BuildInfo } from "./build-info";
import { applySteamLinks } from "./steam-links";

export interface Dataset {
  generatedAt: string;
  /** Which code built it and how old its sources are — see `BuildInfo`. */
  buildInfo: BuildInfo;
  apps: CatalogApp[];
}

function isAppstreamAddon(pkg: SourcedPackage): boolean {
  const type = pkg.formal?.componentType;
  return type === "addon" || type === "localization";
}

export interface BuildDatasetOptions {
  /**
   * Overrides `config/llm-classifications.json` — `[]` gives the purely
   * deterministic result (what `classify-llm` queues and audits against).
   */
  llmClassifications?: LlmClassificationEntry[];
  /** Keeps apps a high-confidence LLM verdict marked `excluded` (libraries, other non-apps). */
  includeExcluded?: boolean;
  /** Overrides the GitHub stars cache (`src/sources/cache/github-stars.ndjson`), keyed by repository. */
  githubStars?: ReadonlyMap<string, GithubStarsCacheEntry>;
}

/**
 * Runs the sources + curator pipeline end to end: fetch (cached) ->
 * filter out non-app/game packages -> group the rest into unified apps
 * and put each publisher page on its product (docs/publisher-pages.md) ->
 * enrich each group into a display-ready `CatalogApp` -> attach
 * companions and relations (docs/product-families.md) -> give the apps
 * left their GitHub repository's stars (popularity) and the games their
 * Steam page (`applySteamLinks`) -> drop the ones
 * the LLM marked `excluded` and the companions, so the published dataset
 * (and the site) only ever holds apps and games. Every source reads real cached data (see the
 * sources module) — see docs/sources.md in tuxery/catalog for status per
 * source.
 */
export async function buildDataset(options: BuildDatasetOptions = {}): Promise<Dataset> {
  const all = await searchAllSources("");
  // AppStream add-ons never stand as apps: they only join the product
  // they extend, as companions (see attachFamilies).
  const addons = all.filter(isAppstreamAddon);
  const packages = all.filter((pkg) => !isAppstreamAddon(pkg));
  const candidates = filterPackages(packages);
  const kept = new Set(candidates);
  const filteredOut = packages.filter((pkg) => !kept.has(pkg));
  const githubStars = options.githubStars ?? readGithubStars();
  const canonicalRepos = new Map(
    [...githubStars.values()].flatMap(({ repo, canonical }) =>
      canonical ? [[repo, canonical] as const] : [],
    ),
  );
  const matched = fixHomepages(
    groupPackages(candidates, undefined, canonicalRepos),
    loadHomepageFixes(),
  );
  // A publisher page whose packages all left the catalog applies to
  // nothing: say so, it is a page someone expects to see.
  for (const page of orphanPublisherPages(candidates, matched)) {
    console.warn(
      `publisher page ${page.appId}: none of the packages it attaches to is in the catalog, left out`,
    );
  }
  const enriched = enrichApps(
    matched,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    options.llmClassifications,
  );
  // Before families: companion and relation signals read the product's name.
  applyDisplayNames(enriched, loadDisplayNames());
  applyAgeOverrides(enriched, loadAgeOverrides());
  applyScreenshotOverrides(enriched, loadScreenshotOverrides());
  const families = attachFamilies(enriched, [...addons, ...filteredOut]);
  const visible = families.filter((app) => !app.excluded && !app.companionOf);
  // Only published apps get stars; everything else pointing to the same
  // repository (a library, an add-on, an unpublished app) makes it shared.
  const published = new Set(visible);
  applyGithubStars(visible, githubStars, [
    ...families.filter((app) => !published.has(app)).flatMap((app) => app.packages),
    ...filteredOut,
    ...addons,
  ]);
  applySteamLinks(visible, readWikidataItems());
  const apps = options.includeExcluded ? families : visible;

  return { generatedAt: new Date().toISOString(), buildInfo: readBuildInfo(), apps };
}
