# Search

What the site's free-text search finds, and in what order. The query and
the scoring of the words typed live in `app` (`src/search-fts.ts`,
`src/search-rank.ts`, `src/search-suggest.ts`); this repository publishes
what they read. Code: [`src/store/search-index.ts`](../src/store/search-index.ts).

## What is published

| Where                                                     | What                                                                                                                                                                                                                                                     | Read by `app` for                                                |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `apps.search_keywords`, copied to `apps_fts.keywords`     | words an app is found by beyond its name and short description                                                                                                                                                                                           | matching, and part of the score                                  |
| `apps.search_prominence`, copied to `apps_fts.prominence` | how likely an app is the one meant, 0 to 100                                                                                                                                                                                                             | most of the order                                                |
| `meta.searchIndex`                                        | `{"version": 2}`: the index has the two columns above                                                                                                                                                                                                    | choosing the ranked query, or the previous one on an older store |
| `meta.searchSuggest`                                      | the 4,000 most prominent apps as `[id, name, label, icon, terms]`, best first (`label`: the subcategory, else the category; `icon`: for the first 2,000; `terms`: the ones written for this very app in `config/search-keywords.json`, when it has some) | "did you mean" and suggestions while typing                      |

The names are pinned by `src/store/store-contract.json` (`searchIndex`,
`searchSuggest`), like everything the two repositories share.

The index is SQLite FTS5 with the `trigram` tokenizer: any substring of
three characters or more matches, whatever the case and the accents
(`remove_diacritics`). It has no typo tolerance and can't look up a word of
one or two characters; `app` makes up for the first with `searchSuggest`.

## Keywords

In this order, until the text reaches 600 characters:

1. the terms written for this very app in
   [`config/search-keywords.json`](../config/search-keywords.json), each
   between brackets (`[photoshop]` on GIMP). `app` ranks an app high when
   the query is one of them;
2. its subcategory, then its category, each with the terms the same file
   gives it (`navigateur` for Web Browsers). These make every app of the
   category findable by the word, without ordering them: 580 browsers all
   get it;
3. its developer;
4. the names of its first 12 packages (`visual-studio-code-bin`).

A category or subcategory shared by more than 3,000 apps is left out with
its terms (`MAX_APPS_PER_LABEL`): "Developer Tools" tells nothing about one
of its 30,000 apps, and as a keyword it would make a search for "tools"
match them all. Each match is a row read.

### Editing `config/search-keywords.json`

Each entry has `terms` and one target: `apps` (ids), or a `category`,
alone or with a `subcategory`.

- Write a term for **apps** when a few known apps are the answer: a
  product from another system (`photoshop`, `outlook`), an everyday phrase
  (`video editor`). Keep the list to what somebody typing the term wants.
- Write a term for a **category** when the word describes the whole shelf,
  often in another language (`messagerie instantanée`).
- Don't add a term for something that exists here under that name: a
  search for "whatsapp" should show the WhatsApp clients, not Signal.
- Terms are at least three characters. A two-letter one can't be looked up.

`pnpm seed` warns about an app id, category or subcategory the dataset no
longer has. To see the effect, seed locally and run `app`'s
`node scripts/search-eval.ts <this repo>/.turso-state/local.db "your query"`.

## Prominence

`popularity` alone can't order search results: it is the mean of the
sources' usage ranks, and its top is xz, coreutils and bash, what every
system has installed. The site is for people looking for an app to open.

| Signal                                                           | Points   |
| ---------------------------------------------------------------- | -------- |
| `popularity` (0 to 1)                                            | up to 40 |
| Known to open a window (`kind: gui`)                             | 12       |
| Has an icon                                                      | 8        |
| Has screenshots                                                  | 5        |
| Has a Flatpak, a snap or an AppImage                             | 5        |
| User ratings, on a log scale (10: 9, 100: 17, 1,000 or more: 25) | up to 25 |
| In the homepage's must-have row, or in a store's own collection  | 5        |

Firefox scores 99, Kdenlive 92, Google Chrome 67, xz 40, browserify 18. It
is a whole number so that a small move in a usage rank rewrites no row.
Nobody can buy points: every signal comes from the sources or from files in
this repository.

## Publishing a change

Both columns are ordinary nullable columns of `apps`, so an incremental
publish adds them in place and diffs them like any other field. A search
index whose layout differs from this code's (a column, the tokenizer) is
rebuilt from `apps` by one `INSERT ... SELECT` on the server
(`rebuildSearchIndex`), one row written per app, instead of asking for a
full publish at about 17 rows per app. The first publish after this landed
therefore writes about two rows per app (the two new columns, then the
index) and runs without `--full`.

`app` keeps working across the change in either order: its previous query
runs on the new index, and it only switches to the ranked one once
`meta.searchIndex` says version 2.

## Cost

Ranking happens inside `apps_fts`, about two rows read per match, as
before. What changed is how many apps match. One common word matches more
apps, since keywords match too ("video": 1,534 apps before, 3,662 now).
Several words match far fewer, since an app must now have them all ("video
editor": 3,496 apps had one of the two words, and the search now reads
about 1,500 rows in all). Measured on a local `sqld`, 2026-12-28, 112,268
apps.
