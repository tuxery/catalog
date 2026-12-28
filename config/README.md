# Config

Everything in this repo meant to be tuned by hand, without needing to
read or understand the TypeScript code around it — the answer to "where
do I edit X" for a contributor. One JSON array per file, `stage-action`
named so the file itself says what it does — no generic "overrides"
umbrella hiding five different actions behind one name.

| File                                                                 | Stage  | Does                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`categories-apps.json`](categories-apps.json)                       | enrich | freedesktop category → display-label mapping for non-game apps (key order is also preference order, values locked to a closed enum)                                                                                                                                                                                                                                                    |
| [`categories-games.json`](categories-games.json)                     | enrich | freedesktop genre tag → display-label mapping for games (key order is also preference order, values locked to a closed enum)                                                                                                                                                                                                                                                           |
| [`filter-keep.json`](filter-keep.json)                               | filter | rescues a package `filter/rules.ts`'s auto rules would wrongly exclude                                                                                                                                                                                                                                                                                                                 |
| [`filter-exclude.json`](filter-exclude.json)                         | filter | force-excludes a package the auto rules miss                                                                                                                                                                                                                                                                                                                                           |
| [`match-force.json`](match-force.json)                               | match  | forces every listed source package to merge into one destination, no scoring                                                                                                                                                                                                                                                                                                           |
| [`match-deny.json`](match-deny.json)                                 | match  | forbids a specific pair from ever merging, even if the auto tiers would                                                                                                                                                                                                                                                                                                                |
| [`match-tracks.json`](match-tracks.json)                             | match  | merges a product's parallel lines (Firefox ESR, LibreOffice Still, ...) into it and labels each package with its track — see [`docs/product-families.md`](../docs/product-families.md)                                                                                                                                                                                                 |
| [`family-relations.json`](family-relations.json)                     | family | links two products: fork of, replaces, unofficial wrapper of, part of, tool for — shown both ways on their pages, see [`docs/product-families.md`](../docs/product-families.md)                                                                                                                                                                                                        |
| [`family-companions.json`](family-companions.json)                   | family | lists a group on another product's page as its companion or component when no name or metadata signal says so (audacious-plugins-exotic, syncthing-relay) — applied before the automatic signals                                                                                                                                                                                       |
| [`audit-golden.json`](audit-golden.json)                             | audit  | the most-installed products and the packages each must group — `pnpm audit-matching --check` (a CI job) fails when one is split or merged with another; generated once (`--init-golden`), then reviewed                                                                                                                                                                                |
| [`audit-llm-suggestions.json`](audit-llm-suggestions.json)           | audit  | an LLM's first opinion on each audit suspect — **generated** by `pnpm triage-llm` (same free models as `llm-classifications.json`), shown on the review page, never applied as is                                                                                                                                                                                                      |
| [`enrich-app-store-tags.json`](enrich-app-store-tags.json)           | enrich | **tags** a package as an app-store/package-manager frontend (`CatalogApp.appStoreFrontend`) — doesn't exclude or change anything else about it                                                                                                                                                                                                                                         |
| [`enrich-compat-warnings.json`](enrich-compat-warnings.json)         | enrich | attaches a known packaging-format compatibility warning to one specific `{source, name}`                                                                                                                                                                                                                                                                                               |
| [`enrich-suites.json`](enrich-suites.json)                           | enrich | defines a software-suite relationship (one main app + separately-installable components)                                                                                                                                                                                                                                                                                               |
| [`enrich-display-names.json`](enrich-display-names.json)             | enrich | replaces an app's name when the best source's isn't the one people know (Flathub's "GNU Image Manipulation Program" → GIMP)                                                                                                                                                                                                                                                            |
| [`enrich-homepage-fixes.json`](enrich-homepage-fixes.json)           | enrich | replaces a homepage that no longer belongs to the project (expired domain, ads) or never did, on every package linking there                                                                                                                                                                                                                                                           |
| [`enrich-screenshots.json`](enrich-screenshots.json)                 | enrich | screenshots and videos picked by hand or found by an LLM on a project's own page, source images to hide, and apps already searched without result — links only, never the files                                                                                                                                                                                                        |
| [`category-rules.json`](category-rules.json)                         | enrich | name-pattern → category, for apps with no upstream category signal at all (checked before falling back to "To Classify")                                                                                                                                                                                                                                                               |
| [`game-category-rules.json`](game-category-rules.json)               | enrich | name-pattern → genre, for games with no upstream genre signal at all — `category-rules.json`'s counterpart, scoped to `categories-games.json`'s genre labels                                                                                                                                                                                                                           |
| [`description-category-rules.json`](description-category-rules.json) | enrich | keyword-phrase (matched against `shortDescription`) → category, the last resort after category-rules.json/section-based signals all fail — less precise than a name pattern, so checked last                                                                                                                                                                                           |
| [`category-refinements.json`](category-refinements.json)             | enrich | broad category → finer one when the app's name, short description or LLM verdict reason names it (a "Networking" app that is an IRC client → "Messaging & Calls", an "Arcade" game about karts → "Racing"), applied last, whatever signal chose the broad category — see [`docs/categories.md`](../docs/categories.md)                                                                 |
| [`llm-classifications.json`](llm-classifications.json)               | enrich | per-app (`CatalogApp.id` → `type` app/game/library/other, plus a category for apps and games) verdict assigned by an LLM — **generated** by `pnpm classify-llm` (free-tier models, see `llm-models.json`), never hand-edited. Precedence: upstream store categories > LLM > in-house heuristics; `library`/`other` at high confidence hide the app (left out of the published dataset) |
| [`llm-models.json`](llm-models.json)                                 | enrich | the models `pnpm classify-llm` rotates through, in priority order (each failing over to the next on a spent quota or an overload), with per-model batch size, pacing, reasoning effort, and overload retries tuned to Gemini's free-tier quota                                                                                                                                         |
| [`home-must-have.json`](home-must-have.json)                         | store  | the homepage's hand-picked "Must-have apps" row: app ids in display order, published as the `listingRows:mustHave` listing (read at publish time, like the source terms; `pnpm seed` names an id the dataset no longer lists)                                                                                                                                                          |
| [`search-keywords.json`](search-keywords.json)                       | store  | extra words the site's search finds apps by: a product known from another system (`photoshop` for GIMP), an everyday or French word (`navigateur` for the web browsers), for a few apps or for a whole category or subcategory. Terms written for an app rank it high; terms for a category only make its apps findable. Read at publish time (`pnpm seed` names a target the dataset no longer has); see [`docs/search.md`](../docs/search.md) |
| [`source-terms.json`](source-terms.json)                             | all    | what each source's terms allow: fetching, public storage, attribution, with evidence                                                                                                                                                                                                                                                                                                   |

Each file has a matching JSON Schema, colocated with the curator code
that defines it (`src/curator/{filter,match,enrich}/*.schema.json`, not
under `config/` — a schema is a typing artifact, not tunable data) — see
[`.vscode/settings.json`](../.vscode/settings.json) for the mapping. Open
one of the files above in an editor that reads workspace JSON schemas
(VS Code does, out of the box) and you get live autocomplete/validation,
no separate tool needed.

Every `.schema.json` is generated from a Zod schema (`pnpm
generate-schemas`), the same one that validates the file's contents at
load time — `_shared/json.ts`'s `readJson` for the eleven override-style
files, a direct parse in `enrich/category.ts` for
`categories-apps.json`/`categories-games.json` (a required base
taxonomy, not an optional override list) — one definition backs the
TS type, the runtime check, and the editor-facing schema, instead of
three things to hand-keep in sync. A malformed entry now fails loud and
points at the exact field right when it's loaded, not as a confusing
bug somewhere downstream. Adding/changing a field means editing the
Zod schema (in the relevant `types.ts`/`*.ts` file, not the generated
`.schema.json`) and re-running `pnpm generate-schemas` — editing just
an _entry_ in one of the files above never needs that.

`sources`/`destination`/`a`/`b` fields always list `PackageSourceId`
values (`<format>-<provider>`, e.g. `"deb-debian"`) — a value only goes
in an entry's `sources` array once it's actually been checked on that
source, never as a blanket "applies everywhere" wildcard, since the same
name can mean something else entirely on a different source (see
`filter/rules.ts`'s many per-distro examples of exactly that).

**Litmus test for `filter-keep.json`**: would a user _launch_ this on
its own? A library, plugin, extension, or engine that needs a separate
host app/frontend to do anything (a libretro core needing RetroArch, a
LibreOffice extension needing LibreOffice, ...) doesn't qualify, even if
it's real, named, well-known software — same treatment as a library, not
an app. Not automatable (no "has a desktop entry" / "ships an executable
meant to be run directly" signal exists in the data model), so this has
to be judged by hand per entry, same as everything else in this folder.

Every entry in the eleven override-style files (everything except
`categories-apps.json`/`categories-games.json`) needs a real `reason` so the exception is auditable
later, not just an unexplained line — each one only grows as a real case
is found and verified, never pre-filled speculatively.

Not everything tunable lives here: `filter/rules.ts`'s noise-pattern
lists (dev/debug/doc/library naming conventions, per-distro Section
vocabularies, ...) stay as TypeScript rather than moving to JSON, on
purpose — each one carries a comment with the live-data research behind
it (what was checked, what real exceptions were found and why, what
looked tempting and was rejected and why) that a bare JSON list can't
hold. Moving just the data there would strip the context that stops the
next contributor from re-proposing something already tried and rejected
— worse for maintainability, not better, despite being "simpler." Edit
those directly in `filter/rules.ts`, reading the surrounding comments
first.
