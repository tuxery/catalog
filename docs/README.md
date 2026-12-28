# Tuxery `catalog` docs

Reference docs for this repo, one topic per file — not a tutorial, not a
changelog. If it explains _why_ the data pipeline is shaped the way it is,
or tracks a decision that isn't obvious from the code, it belongs here
rather than as a comment scattered across packages.

- [`sources.md`](sources.md) — every upstream source Tuxery could pull
  from, whether it's implemented yet, and how.
- [`product-families.md`](product-families.md) — product, track, risk,
  flavor, provenance, companion and relation: what each means and how
  the curator decides it.
- [`categories.md`](categories.md) — the app categories and game
  genres, the signals behind each and the order they are read in.
- [`age-ratings.md`](age-ratings.md) — where products' age ratings
  come from, how they become one age and one bracket, and the
  "Suitable for" filter's store keys.
- [`rich-fields.md`](rich-fields.md) — which sources fill each rich
  field (icon, license, screenshots, ...), which one wins when they
  disagree, and how to add a source to a field.
- [`search.md`](search.md) — what the site's search finds an app by
  (keywords, `config/search-keywords.json`), how prominent each app is,
  and what a change costs to publish.

Roadmap and task tracking stay on the
[Tuxery GitHub Project](https://github.com/orgs/tuxery/projects/1), not
here — see the root `AGENTS.md`'s "Rules" section.
