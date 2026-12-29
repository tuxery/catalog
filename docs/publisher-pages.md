# Publisher pages

What a software's publisher writes about it on Tuxery, and how that
reaches the catalog. The code is the `tuxery` source
([`src/sources/tuxery/`](../src/sources/tuxery/)), the match stage's
[`publisher-pages.ts`](../src/curator/match/publisher-pages.ts) and a few
lines of [`enrich/index.ts`](../src/curator/enrich/index.ts).

Tracked on the [Tuxery GitHub Project](https://github.com/orgs/tuxery/projects/1)
card "Developer claim-a-page flow".

## Where a page lives

Approved pages are files of the private
[tuxery/publisher-pages](https://github.com/tuxery/publisher-pages)
repository, one per page: `pages/<key>.json`. The pipeline reads them from
a checkout next to this repository, or from `TUXERY_PUBLISHER_PAGES_DIR`.

**The pipeline reads git and nothing else.** Publishers will write their
page online one day, in a form, and their drafts will sit in a database.
That database never feeds the dataset: a page enters it once approved,
through a pull request merged into tuxery/publisher-pages. So a dataset is
still built from git alone, and preview and prod are published from the
same pages.

Until the form exists, pages are written by hand in that repository. The
rest of the path is already the final one.

## One kind of page, two uses

| `attachTo`                       | What the page does                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| Names packages the catalog lists | Corrects their product's page: each field it states replaces the other sources'                    |
| Empty or absent                  | Makes a page of its own, and must state `id`, `name`, `summary`, `homepage`, `type` and `category` |

`writtenBy` says who wrote it: `publisher`, or `tuxery` for a correction
Tuxery makes on a page nobody claimed (a shorter `id`, most often). When a
product has both, the publisher's page comes first.

The fields are `PublisherPageSchema`
([`src/sources/tuxery/types.ts`](../src/sources/tuxery/types.ts)). A file
that breaks a rule stops the build and names the file.

## Rules

1. **Never matched by name.** A page joins a product by the packages its
   `attachTo` names (`source` + `appId`), never by its name, homepage or
   id: otherwise a page called "Firefox" would take Firefox's page. The
   first named package the catalog lists decides. A page naming packages
   of two products doesn't merge them (that is `config/match-force.json`).
2. **What the page states wins.** For any field, ahead of every list of
   `FIELD_PRIORITY`. A field it leaves out stays with the other sources,
   picked as before.
3. **No filter, no guess.** A page is never dropped by the filter. When it
   states `type` and `category`, the rules and the LLM verdict don't
   apply, and the product is never hidden as a library. `category` must be
   one of Tuxery's own labels for that type.
4. **Keyed by packages, not by the page's id.** A product's id changes
   with its group; its packages don't. A page whose named packages have
   all left the catalog applies to nothing and the build says so.
5. **Not a doubt on the merge.** Data confidence compares the listed
   packages only: sources disagreeing with the publisher is what a page is
   for.
6. **Private text.** A product carrying a page is skipped by the tools
   that send text out of the pipeline (`isRestrictedSource`), until the
   terms a publisher accepts when sending a page are written.

## The id a page asks for

A page may state `id`: the product then lives at `/app/<id>/` in place of
the id picked from its packages (`pacman-aur:mc-git` → `midnight-commander`).

- **Form**: lowercase letters, digits and single hyphens
  (`PAGE_ID_PATTERN`). No `:` and no `.`, so it can only ever meet a
  snap's bare name.
- **A chosen id wins.** A product whose snap has that very name takes its
  long form (`snap-snapcraft:<name>`).
- **Two pages can't ask for the same id**: the build stops.
- **Old addresses keep working.** The former id becomes an alias and
  redirects, like any id that changes (`src/store/id-aliases.ts`).
- **Never reused.** An id that was used must not be given to another
  page: old links would lead to someone else's software. Nothing checks
  this yet; it is on whoever approves the page.

What is filed under a product's id follows it: display names and
screenshot overrides are found by the id a default build would have alone
(`enrich/config-ids.ts`), and an LLM verdict is inherited from the member
packages. Three hand-kept lists don't follow and must be edited with the
rename: `config/home-must-have.json` and `config/search-keywords.json`
(`pnpm seed` names an id the dataset no longer has) and
`config/enrich-suites.json`.

## Not built yet

Accounts, checking that someone is the publisher, the form, the pull
request it opens, and showing a change before the next publish.
