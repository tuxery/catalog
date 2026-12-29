# Sources

Every upstream Linux app source Tuxery could pull from, in priority order.
Goal (probably unreachable, and that's fine): list Linux apps exhaustively.
Status here should stay in sync with the "connector" cards on the
[Tuxery GitHub Project](https://github.com/orgs/tuxery/projects/1) — this
table is the map, the Project is the tracked work.

## When we ask a source

Maintainers are few and already get too much mail, much of it caused by AI.
So we read the terms first, and write only when the answer changes what we
do (owner decision, 2026-12-24). A source is **validated** by one of:

1. **Its license or terms**, read by us, allow the use. No message.
2. **A written yes** from the people who run it.
3. **A public index with no license**, made to be downloaded by package
   managers (`publicStorage: "public-index"`), if we read it lightly (about
   once a week, whole files, no per-package calls), keep facts and short
   descriptions, and remove a source's data on request. Longer AppStream
   descriptions are fine too: AppStream requires a permissive
   `metadata_license` on them. No message.

We do ask first when a source's terms or robots.txt forbid what we'd do, when
reading it means many requests to a small service, or when it holds
people's own writing under no license. One message, one follow-up at most;
silence isn't a yes. Prefer a route that costs the source nothing: a GitHub
mirror, a published dump, Wikidata.

Every case is recorded, with what we read and when, in
[`config/source-terms.json`](../config/source-terms.json), which
tuxery.store shows on each source's page.

## Support matrix

| #   | Source                | Component            | Format     | Count   | Exhaustive? | Status      | Notes |
| --- | --------------------- | -------------------- | ---------- | ------- | ----------- | ----------- | ----- |
| 1   | Flathub               | —                    | Flatpak    | 3,363   | ✅          | Implemented | [1]   |
| 1b  | Other Flatpak remotes | —                    | Flatpak    | —       | ⚠️          | Not started | [2]   |
| 2   | Snapcraft             | —                    | Snap       | 11,827  | ⚠️          | Implemented | [3]   |
| 3   | AppImage              | —                    | AppImage   | 2,165   | ⚠️          | Implemented | [4]   |
| 3b  | Manual AppImage seed  | —                    | AppImage   | 1       | ✅          | Implemented | [25]  |
| 3c  | AppImageHub           | —                    | AppImage   | 1,631   | ✅          | Implemented | [33]  |
| 4   | GitHub Releases       | —                    | Any        | 3,880   | ❌          | Implemented | [5]   |
| 5a  | AUR (Arch, community) | —                    | Native     | 117,520 | ✅          | Implemented | [6]   |
| 5b  | Arch official         | core                 | Native     | 296     | ✅          | Implemented | [7]   |
| 5b  | Arch official         | extra                | Native     | 14,906  | ✅          | Implemented | [7]   |
| 5b  | Arch official         | multilib             | Native     | 272     | ✅          | Implemented | [7]   |
| 5c  | Debian                | main                 | Native     | 68,755  | ✅          | Implemented | [8]   |
| 5c  | Debian                | contrib              | Native     | 303     | ✅          | Implemented | [8]   |
| 5c  | Debian                | non-free             | Native     | 741     | ✅          | Implemented | [8]   |
| 5c  | Debian                | non-free-firmware    | Native     | 44      | ✅          | Implemented | [8]   |
| 5d  | Ubuntu                | main                 | Native     | 6,487   | ✅          | Implemented | [9]   |
| 5d  | Ubuntu                | universe             | Native     | 66,741  | ✅          | Implemented | [9]   |
| 5d  | Ubuntu                | restricted           | Native     | 858     | ✅          | Implemented | [9]   |
| 5d  | Ubuntu                | multiverse           | Native     | 1,242   | ✅          | Implemented | [9]   |
| 5e  | Fedora                | Everything + updates | Native     | 68,990  | ✅          | Implemented | [10]  |
| 5f  | openSUSE              | oss                  | Native     | 52,482  | ✅          | Implemented | [11]  |
| 5f  | openSUSE              | non-oss              | Native     | 42      | ✅          | Implemented | [11]  |
| 5l  | RPM Fusion            | free + nonfree       | Native     | 539     | ✅          | Implemented | [26]  |
| 5g  | Alpine                | main                 | Native     | 5,961   | ✅          | Implemented | [12]  |
| 5g  | Alpine                | community            | Native     | 22,678  | ✅          | Implemented | [12]  |
| 5h  | Void                  | main                 | Native     | 14,746  | ✅          | Implemented | [13]  |
| 5h  | Void                  | nonfree              | Native     | 67      | ✅          | Implemented | [13]  |
| 5h  | Void                  | multilib             | Native     | 5,710   | ✅          | Implemented | [13]  |
| 5i  | Slackware             | —                    | Native     | 1,887   | ✅          | Implemented | [14]  |
| 5j  | Solus                 | polaris              | Native     | 11,660  | ✅          | Implemented | [15]  |
| 5k  | Gentoo                | —                    | Native     | 19,443  | ⚠️          | Implemented | [16]  |
| 5m  | SlackBuilds.org       | —                    | Native     | 8,767   | ✅          | Implemented | [37]  |
| 6   | Nixpkgs               | —                    | Native     | 131,101 | ✅          | Implemented | [17]  |
| 6b  | Guix                  | —                    | Native     | 32,708  | ✅          | Implemented | [38]  |
| 7a  | elementary AppCenter  | —                    | Flatpak    | 158     | ✅          | Implemented | [18]  |
| 7b  | Linux Mint            | main                 | Native     | 108     | ✅          | Implemented | [19]  |
| 7c  | Pop!_OS               | main                 | Native     | 77      | ⚠️          | Implemented | [20]  |
| 7d  | Deepin                | main                 | Native     | 255     | ⚠️          | Implemented | [21]  |
| 7e  | MX Linux              | main                 | Native     | 142     | ⚠️          | Implemented | [22]  |
| 8a  | GOG                   | Linux-compat.        | Storefront | 1,342   | ⚠️          | Implemented | [23]  |
| 8b  | Lutris                | published, linux     | Script     | 2,260   | ⚠️          | Implemented | [24]  |
| 9a  | Debian AppStream      | main+contrib+nonfree | Enrichment | 2,109   | ⚠️          | Implemented | [27]  |
| 9b  | openSUSE AppStream    | oss+non-oss          | Enrichment | 887     | ⚠️          | Implemented | [28]  |
| 9c  | Fedora AppStream      | Everything           | Enrichment | 1,102   | ⚠️          | Implemented | [30]  |
| 9d  | Arch AppStream        | core+extra+multilib  | Enrichment | 1,389   | ⚠️          | Implemented | [31]  |
| 9e  | GitHub stars          | —                    | Enrichment | 100,789 | ✅          | Implemented | [35]  |
| 9f  | VAUR reviews          | AUR recipes          | Enrichment | 122,445 | ✅          | Implemented | [36]  |
| 10  | Vendor repos          | hand-vetted list     | Native     | 15      | ❌          | Implemented | [32]  |
| 11  | Homebrew (Linux)      | homebrew-core        | Native     | 8,401   | ✅          | Implemented | [34]  |
| 11  | Homebrew (Linux)      | homebrew-cask        | Any        | 346     | ✅          | Implemented | [34]  |

## Notes on each row

Detail and rationale that used to live in the table itself — moved out
because a paragraph per cell made the table unreadable.

1. **Flathub** — `dl.flathub.org/repo/appstream/x86_64/appstream.xml.gz`,
   the appstream repodata Flatpak clients themselves consume. Single
   gzipped XML file, no auth, no pagination. The canonical catalog —
   exhaustive by construction. Flathub's separate beta repo
   (`dl.flathub.org/beta-repo/appstream/x86_64/appstream.xml.gz`, 171 apps on
   2026-10-19) is read too, as `risk: "beta"` packages of the same app
   (tuxery/catalog#61), without the stable repo's ratings and verification;
   a beta repo that can't be read is skipped, not fatal. "Verified" comes
   from the appstream's own `flathub::verification::verified` custom key
   (2,467 apps on 2026-11-10), as `SourcedPackage.storeCollections`.
   **Never flathub.org's API.** Until 2026-11-14 we also called
   `/api/v2/stats/{id}` and `/api/v2/summary/{id}` for every app (about
   8,900 requests a week) and `/api/v2/collection/*`. Asked about it, a
   Flathub admin answered on 2026-11-10 that scraping their API is not
   welcome, and that the appstream file holds most of what we need. So
   install counts, download size, sandbox permissions, the Popular ranking
   and the recently-added/updated lists are gone; don't bring them back
   from the API.
   The cache itself is private since 2026-11-10 (`tuxery/source-cache`,
   `RESTRICTED_SOURCES`): whether a public copy of the appstream data is
   fine was left unanswered, and Flathub's site terms forbid copying "any
   portion of the Service". Earlier copies remain in this repository's git
   history.
   `src/sources/flatpak-flathub/fetch.ts`.
2. **Other Flatpak remotes** (GNOME nightly, KDE `kdeapps`, Fedora's own
   flatpak remote, ...) — same appstream.xml.gz mechanism per remote,
   different host. Not investigated yet; mostly nightly/testing builds,
   not curated apps, so low priority — Flathub already covers the vast
   majority of published apps.
3. **Snapcraft** — `api.snapcraft.io`, undocumented, and its robots.txt
   disallows everything, so requests are kept low on purpose. Since 2026-11-09,
   about 3,700 requests a week (`src/sources/snap-snapcraft/fetch.ts`).
   **Private cache since 2026-11-16**, our own precaution like GOG's and
   Flathub's while Canonical hasn't answered (config/source-terms.json): the
   cache lives in `tuxery/source-cache`; earlier copies remain in this
   repository's git history.

   - **The list, about 48 requests.** `api/v1/snaps/search?scope=wide&
     confinement=strict,classic`, unlike v2's `find`, is paged: 47 pages of 250
     (the server's ceiling) held 11,583 snaps on 2026-11-09, with the listing's
     rich fields, no extra call needed (the publisher and whether Canonical
     verified them, the Markdown description, the SPDX-ish license, icon,
     screenshots and links; `unset` and `Other Open Source` count as no
     license). One `find?featured=true` call (~100 hand-picked snaps) tags
     `SourcedPackage.storeCollections: ["featured"]`.
   - **`/v2/snaps/info/<name>?fields=version,channel-map,categories`, about
     3,600 requests, 4 at a time.** Its amd64 channels (branches dropped) become
     the row's `channels`, `normalize` emits one package per channel, split into
     track × risk (docs/product-families.md), each `released-at` is the package's
     `builtAt`; its `categories` become the freedesktop tags and `hasGameCategory`.
     Only for a new snap (about 160 a week), a snap whose stable version or
     `last_updated` moved (about 600), a listed snap left without channels, and
     a quarter of all the others (a stable hash of the name, so every snap gets
     its call every 4 weeks). So a channel other than the latest stable one can
     be up to 4 weeks old: about 4% of snaps move only there each week.
   - **Everything else keeps what the previous cache says.** A snap missing from
     the list stays until `info` answers 404: the 291 missing on 2026-11-09 are
     nearly all snaps with no amd64 build (283 have no channels), which the old
     sweep found through search. A list under 90% of the cache's size fails the
     refresh and keeps the cache. A failed `info` leaves the snap as it was.

   **What this replaced:** recursive `q=` prefixes on `v2/snaps/find` (no paging,
   100 results per query), globally and per store category. The run of
   2026-11-07 made 39,852 + 82,656 searches and 11,510 channel-map calls, about
   134,000 requests. Compared on 2026-11-09, in about 205 requests with pauses:
   the 11,536 snaps both know agree on title, summary, description, license,
   publisher, icon, screenshots and links for 99.8% or more; all 100 featured
   snaps are listed; 47 listed snaps weren't in the cache yet, consistent with
   the 160 new ones a week. 39 of 39 sampled `categories` gave the same tags as
   the category sweep. `api/v1/snaps/names`, snapd's own catalog, answered 429 on
   both tries and was left alone. Snap's API has no video media.

4. **AppImage** — [`appimage.github.io/feed.json`](https://appimage.github.io/feed.json)
   (community-curated — not to be confused with the separate
   AppImageHub.com, now its own source: [33]), filtered
   to entries with a GitHub repo link (~2,165 of ~2,570 as of
   2026-09-30, up from ~1,400 items earlier in September). Each repo
   checked for existence via GitHub's API (dropping the ~5% confirmed
   404 — deleted/renamed/private, the feed itself going stale) and, if
   it exists, its real version resolved via the latest GitHub Release
   (86% success on the survivors — the rest exist but have no tagged
   release, e.g. continuous-build-only projects). Both come from one
   GraphQL query per 100 repos (~50 for the whole feed, since 2026-12-26:
   two REST requests per repo had outgrown the 5,000 an hour a token
   gets). A repo GitHub doesn't answer for keeps its previous version.
   Needs `GITHUB_TOKEN` (or, locally, the devcontainer's `GH_TOKEN`);
   without it every version is the previous one. Depends entirely on community
   curation — not every AppImage publisher is listed.
   `src/sources/appimage/fetch.ts`.
5. **GitHub Releases** (generic; `.deb`, `.rpm`, `.AppImage`, raw
   binaries, ...) — no catalog exists, so this finds candidates with four
   GitHub searches (GraphQL, the latest Release and its file names in the
   same query). Measured on 2026-12-29, "absent" being repos no cache
   pointed to:

   | Search                                                  | Repos  | With a Linux file | Absent | Points | Time   |
   | ------------------------------------------------------- | ------ | ----------------- | ------ | ------ | ------ |
   | `topic:linux-app`                                       | 1,767  | 497               | 12     | 42     | ~4 min |
   | `appimage in:readme`, 200 stars and up                  | 2,339  | 1,804             | 699    | 56     | ~7 min |
   | `topic:appimage`, 20 stars and up                       | 221    | 153               | 58     | 5      | <1 min |
   | star sweep: 2,000 stars and up, pushed in the last year | 22,199 | 1,469             | 385    | 529    | 51 min |

   In samples of 50 absent repos, about 48 of the README search's were apps
   someone would install, 38 of the topic's 58, and 33 of the sweep's (the
   rest: servers, libraries, iPhone tweaks). `topic:appimage` below 20 stars
   (1,300 more) is mostly personal projects and repackagings: left out.
   The sweep is too long for one weekly run, so each run reads ~110 pages of
   it (about 5,500 repos, ~12 minutes) by creation date, from where the
   previous one stopped (`sweepCursor` in the metadata): all of it about
   every month. What it found earlier is looked up again by name every week.
   `GITHUB_SWEEP_PAGES=Infinity pnpm refresh github-releases` reads it all.
   **Kept**: a repo with a latest Release holding an AppImage, a Flatpak
   bundle, a `.deb` or an `.rpm`; a repo its owner tagged `linux-app` needs
   the Release only (it may ship a tarball). **Left out**: archived repos,
   forks, repos that only repackage someone else's app as an AppImage
   (`isAppImageRepack`), `.deb` files for jailbroken iPhones or Termux
   (`linux-files.ts`); packaging tools go in `config/filter-exclude.json`.
   Servers and libraries are left to the filter and the LLM verdict, as for
   every source. A repo with only a `.deb` or `.rpm` is listed like the
   others: `homepage` points at the Release page, not a file (no reliable
   per-project convention for picking "the right download"), and `files` in
   the cache says which formats it has.
   A repository joins an existing app only with evidence beyond its name
   (`match/group.ts`, tier 2g): anyone can name a repo `wayland` or `code`.
   One named for its role (`zen-browser/desktop`, `miniflux/v2`) is listed
   under its owner's name too. First full run, 2026-12-29: 3,880 repos (959
   before), 2,015 of the new ones joined to an app the catalog had, 865 new
   cards.
   GitHub serves 1,000 results per search at most, so a search above that is
   split on `created:<from>..<to>`. Pages of 50, halved when GitHub finds
   one too costly; requests go one at a time (two at once hit the secondary
   rate limit within minutes). When GitHub keeps refusing, the rows not
   reached stay as they were. A weekly run takes about 260 points of the
   1,000 an hour CI's token has. Needs `GITHUB_TOKEN` or `GH_TOKEN`. Not
   exhaustive by nature. The README search and the sweep are ideas from
   uas (github.com/tylerundefined/uas, Apache-2.0), no code taken.
   `src/sources/github-releases/fetch.ts`.

   **Codeberg: no connector** (read 2026-12-29). Its Terms of Use
   (codeberg.org/Codeberg/org, `TermsOfUse.md`) say nothing about the API or
   reuse of repository facts, beyond asking not to harm the service (§2 (5)),
   but its robots.txt has `Disallow: /api/` for every agent, the only
   practical way to list releases. By our own rule above, that means asking
   first; not done. Expected gain: small (uas found 3 apps above 300 stars).

6. **AUR** (Arch, community) — `aur.archlinux.org/packages-meta-ext-v1.json.gz`,
   a full metadata dump regenerated every ~5 min, single file, no auth.
   Full dump — the easiest native source to be exhaustive on.
   `src/sources/pacman-aur/fetch.ts`.
7. **Arch official** (core + extra + multilib) —
   `geo.mirror.pkgbuild.com/{repo}/os/x86_64/{repo}.db`, gzipped tar
   archives, one `desc` file per package (`%FIELD%\nvalue\n\n` format,
   not deb822/XML/JSON), extracted via the `tar` npm package. Distinct
   from AUR — pre-built, Arch-team-maintained packages, not community
   build recipes. Exhaustive per repo/arch combination; x86_64 only.
   `src/sources/pacman-arch/fetch.ts`.
8. **Debian** (main + contrib + non-free + non-free-firmware) —
   `deb.debian.org/debian/dists/stable/{component}/binary-amd64/Packages.gz`
   — `.gz`, not the archive's default `.xz` (Node's built-in zlib
   gunzips without a new dependency; Debian publishes both). deb822
   stanza format. Exhaustive per suite/component/arch combination;
   stable/amd64 only — other suites/archs not fetched.
   `src/sources/deb-debian/fetch.ts`. Also sets `hasGameCategory` from
   Debian's own Debtags (`Tag:` field) — a real, previously-unwired
   classification signal found investigating this connector (2026-09-04):
   verified live that Ubuntu's/Mint's own `Packages.gz` strip this field
   entirely (2 stray matches on Ubuntu's ~67k-package universe, 0 on
   Mint's main), but Debian's own main component carries it on 25,607 of
   its 68,755 packages (~37%). Real bug found in the process: `Tag:`
   commonly wraps across a continuation line (e.g.
   `Tag: game::strategy, ..., role::program,\n uitoolkit::sdl, ...,
   use::gameplaying`), which `_shared/deb822.ts`'s field map silently
   truncated to whatever fit on the first line — correct behavior for
   `Description` (exactly the short summary wanted there) but wrong for
   `Tag`. Fixed via `parseDeb822Stanzas`, a new export alongside the
   existing `parseDeb822` that also keeps each stanza's raw text, and
   `parseDebtags`, which reconstructs a wrapped `Tag:` value from it;
   `parseDeb822`'s own behavior/tests are unchanged. `hasGameDebtag` in
   `deb-debian/fetch.ts` then flags the `game::*` facet and the
   cross-cutting `use::gameplaying` tag. Verified against the refreshed
   live cache: 790 of 69,843 Debian packages now carry `hasGameCategory:
   true`.
9. **Ubuntu** (main + universe + restricted + multiverse) — same deb822
   mechanism as Debian (it's a derivative), amd64 only, current stable
   suite only (resolute/26.04 as of writing — resolved live via
   Launchpad's series API rather than hardcoded, see the "Fedora/Ubuntu
   release freshness" cross-cutting note below). All four components
   needed, not `main` alone — verified against the real archive: `main`
   alone yielded 6,487 packages, adding `universe` brought it to 73,219.
   Ubuntu's component split is by _support tier_ (Canonical vs.
   community) and legal status, unlike Debian's purely license-based
   split, so most desktop apps live in universe.
   `src/sources/deb-ubuntu/fetch.ts`.
10. **Fedora** (Everything + updates, merged by name) — two-step per
    repo: `repodata/repomd.xml` first (to find the current
    content-hashed `primary.xml.zst` path — RPM repos don't use a fixed
    filename like Debian's `Packages.gz`), then that file,
    Zstandard-compressed (Node's built-in zlib decodes it, no new
    dependency). Fetches both the current release's Everything repo (the
    frozen release-day snapshot, release number resolved live via
    Bodhi's API rather than hardcoded — see the "Fedora/Ubuntu release
    freshness" cross-cutting note below) and its updates overlay, merged
    by name (updates wins ties — matches real dnf/yum behavior); x86_64
    only, other releases not fetched. Merged & deduped by name —
    Everything alone has 76,354 raw rows but only 67,430 unique names
    (arch/subpackage variants sharing a name); updates then adds 1,560
    genuinely new names on top. `src/sources/rpm-fedora/fetch.ts`.
11. **openSUSE** (Tumbleweed, oss + non-oss) — the identical repomd.xml ->
    content-hashed primary.xml[.zst] repodata schema as Fedora (parsing
    shared via `_shared/rpm-repodata.ts`, also used to refactor Fedora's
    own `fetch.ts`), fetched the same way. Two differences from Fedora:
    no per-arch repo directory — each repo's primary.xml already bundles
    every package's `<arch>` in one file (verified: oss's 52,482 entries
    split exactly into x86_64 + noarch, nothing else mixed in, so no
    arch filtering needed) — and oss/non-oss are disjoint components
    rather than overlapping snapshots (verified zero name collisions
    between them), so a plain concatenation replaces Fedora's by-name
    merge/precedence logic. `<rpm:group>` (the same RPM Group field
    Fedora also has but leaves "Unspecified" in practice) is genuinely
    populated on real openSUSE data, 68.7% of the time, with rich
    hierarchical values (e.g. `Development/Libraries/C and C++`) — a
    stronger, richer filter signal than Debian's flat Section vocabulary,
    reused via the same `SourcedPackage.section` slot.
    `src/sources/rpm-opensuse/fetch.ts`.
    Leap 16.0 (`distribution/leap/16.0/repo/{oss,non-oss}/x86_64`: the
    top-level repo bundles every architecture, a 1 GB `primary.xml`) is
    fetched too, as track `leap-16.0` (tuxery/catalog#66): ~60,000 more
    entries, 1,500 with a desktop file.
12. **Alpine** (main + community) — a custom text format
    (`APKINDEX.tar.gz`, extracted the same way as Arch's `.db` archives
    via the `tar` npm package), single-letter field prefixes (`P:name`,
    `V:version`, `T:summary`, `U:homepage`, ...) rather than deb822/RPM-
    XML — no shared parser with any other connector, unlike Fedora/
    openSUSE's `_shared/rpm-repodata.ts`. Unlike every other repo-per-
    release source here, fetched via `latest-stable` — a server-side
    alias that always resolves to the current stable release, so this
    connector doesn't join Fedora/Ubuntu on the "pin a hardcoded release"
    card. main (5,961) + community (22,678) are disjoint, zero name
    collisions verified, so a plain concatenation is enough, same as
    openSUSE's oss/non-oss. Verified APKINDEX has no Section/Group-
    equivalent field at all (full real-schema scan:
    `P/V/A/S/I/T/U/L/o/m/t/c/D/p/i/k` only) — filtering is name-pattern
    only here, same situation as AUR/Arch's `desc` format.
    `src/sources/apk-alpine/fetch.ts`.
13. **Void** (main + nonfree + multilib) — a genuinely different repodata
    shape from every other native source here: `<arch>-repodata` is a
    Zstandard-compressed tar (no file extension hints either fact)
    containing `index.plist`, an XML property list (Apple/GNUstep
    format) — one `<dict>` per package keyed by pkgname, not deb822, RPM
    XML, or APKINDEX's single-letter text format. Parsed with the `plist`
    npm package rather than hand-rolling a plist walker — the same
    "reach for the standard library for the format" choice as `tar` for
    Arch/Alpine's archives. `pkgver` (e.g. `0ad-0.27.1_6`) is always
    `<pkgname>-<version>_<revision>` by xbps convention, so the version
    is recovered by slicing off the already-known pkgname prefix. main
    (14,746) + nonfree (67) + multilib (5,710, `-32bit`-suffixed 32-bit
    compat packages) are disjoint, zero name collisions verified, same
    pattern as openSUSE's oss/non-oss and Alpine's main/community.
    Verified `index.plist` has no Section/Group-equivalent field at all
    (schema scan: `architecture`, `homepage`, `license`, `maintainer`,
    `pkgver`, `provides`, `run_depends`, `shlib-requires`, `short_desc`,
    `source-revisions`, `sourcepkg` only) — filtering is name-pattern
    only here, same situation as Alpine/AUR/Arch.
    `src/sources/xbps-void/fetch.ts`.
14. **Slackware** — `PACKAGES.TXT`, a single plain-text file (no
    compression, no repo/arch split — the simplest native source here),
    1,887 packages. Blocks are `KEY: value` header lines followed by a
    `PACKAGE DESCRIPTION:` section whose lines are prefixed `<name>:`.
    Slackware doesn't split `-dev`/`-doc` subpackages out the way Debian/
    Fedora do (packages are "fat", headers/libs/binaries all in one
    `.txz`), so the existing name-pattern filter has far less to catch —
    its package "series" (the short component code in `PACKAGE
    LOCATION`, e.g. `l` for libraries, `kde`, `y` for games) is a real
    signal where the name alone isn't. Two trees are fetched: `-current`
    (rolling, the default line) and `slackware64-15.0`, the numbered stable
    release, as track `15.0` (tuxery/catalog#67). `src/sources/slackware/fetch.ts`.
15. **Solus** — `eopkg-index.xml.zst` (Zstandard, same "Node's built-in
    zlib decodes it" pattern as Fedora/openSUSE, 4.1MB vs. 67MB
    uncompressed), 11,660 packages, from the stable repo ("polaris"), as
    Solus's maintainers advised on 2026-11-10 (until then the "shannon"
    index, last changed on 2026-06-24). A richer XML schema than RPM/deb822: `Summary` repeats
    per language (English picked by `xml:lang="en"`) and there's no flat
    `Version` field — it's the most recent `<Update>` under `<History>`
    (verified always listed newest-first). `PartOf`, a dotted
    hierarchical grouping (e.g. `games.strategy`, `programming.library`,
    115 distinct values), serves the same Section-equivalent role.
    `src/sources/eopkg-solus/fetch.ts`.
16. **Gentoo** — source-based (ebuilds compiled locally via `emerge`,
    conceptually closer to AUR's build-recipe model than a binary repo),
    and its own official binary package host
    (`distfiles.gentoo.org`'s `Packages` index) has no description or
    homepage field at all — real per-package metadata only lives in the
    Portage tree's `md5-cache` (pre-computed ebuild variables), bundled
    in a periodic full-tree snapshot (`portage-latest.tar.xz`, ~48MB
    compressed). The one native source needing an actual XZ-decompression
    dependency (`xz-decompress`, WASM-based — Node's built-in zlib has
    gzip/brotli/zstd but no XZ/LZMA support) and a from-scratch tree walk
    — a meaningfully bigger lift than every other source here, which each
    reused an already-established parsing pattern. Reduced from ~32,800
    raw category/package/version cache files down to 19,443 rows, one per
    category/package at its latest version — picked via a best-effort
    (not full Package Manager Specification) version comparator, which
    explicitly excludes live (`9999`) ebuilds unless they're a package's
    only version, since Portage treats `9999` as always-highest by
    design. `src/sources/ebuild-gentoo/fetch.ts`.
    Clear Linux was investigated as the other remaining "Other native"
    candidate and dropped: its CDN (`cdn.download.clearlinux.org`) no
    longer resolves at all (Intel discontinued the distro) — the
    bundle-based install model (coarse bundles like "editors", not
    individual packages) wouldn't have fit this catalog's per-app model
    even if the infrastructure were alive. With Gentoo shipped, every
    identified native package-manager source is now either implemented
    or explicitly ruled out — see the "Derivative distros with genuinely
    unique in-house software" card on the Tuxery GitHub Project for the
    next distinct category (curated per-distro app stores, not package-
    manager dumps).
17. **Nixpkgs** — `channels.nixos.org/nixos-unstable/packages.json.br` (the
    default line), plus the latest numbered stable channel
    (`nixos-<STABLE_TRACK>`, 26.05 today, a track of its own: tuxery/catalog#65;
    bump it in `src/sources/nix-nixpkgs/types.ts` with each NixOS release, May and
    November). Each is a single continuously-updated channel dump — the closest thing to a
    full-catalog file this codebase has seen (149,121 raw entries, more
    than AUR). The `.br` extension is misleading: the server sends a real
    `Content-Encoding: br` header, and Node's `fetch` transparently
    decompresses it itself — `response.text()` already returns plain
    JSON, no manual `zlib.brotliDecompressSync()` step (unlike Fedora's
    Zstandard handling, which does need one — confirmed by hitting a
    decompression error until this was found). Filtered to `x86_64-linux`
    (149,071 of 149,121) and dropped `broken`/`unavailable` entries
    (32,062 combined) at fetch time — a technical fact, not a curation
    judgment: these genuinely can't be installed today. `pname` alone
    isn't unique (the same library exists under several attribute paths —
    different language-version package sets, mainly: 20,700 of 114,016
    unique `pname`s are used more than once) — the full attribute path is
    the real identifier. `src/sources/nix-nixpkgs/fetch.ts`.

Row 7 is a different category from everything above: not a general-purpose
package manager, but a derivative distro's own curated app store/repo of
genuinely first-party software (not a reskin/rebuild of the parent distro).
See the "Derivative distros with genuinely unique in-house software" card
on the Tuxery GitHub Project for the full researched list, including
explicitly-filtered-out derivatives (CachyOS, Manjaro, EndeavourOS, Garuda,
Ubuntu flavours, Rocky/AlmaLinux, Raspberry Pi OS — near-vanilla rebases
with no distinct software of their own). Zorin OS and Kali Linux were
evaluated and concluded not worth a connector: Zorin's `stable` PPA has
real `zorin-*` branded packages, but they're almost entirely metapackages/
wallpapers/telemetry, ~4 genuinely launchable apps out of 231 (zorin-
connect, zorin-appearance, zorin-appgrid-lite, zorin-windows-app-support);
Kali's `main` component is 71,092 packages, essentially the full Debian
archive plus security tools under their own real upstream names (already
reachable via the Debian/Ubuntu connectors) — its 93 `kali-*` packages
are almost entirely desktop-variant metapackages and tool-category bundle
menus, ~4-5 genuinely distinctive launchable tools (kali-undercover,
kali-tweaks, kali-win-kex, kali-autopilot). Neither yield justified the
connector-building cost — see the "Derivative distros" card for the full
research writeup.

18. **elementary AppCenter** — its own Flatpak remote (not Flathub), same
    `appstream.xml.gz` mechanism, parsing shared with Flathub via the new
    `_shared/appstream.ts`. 158 curated, reviewed, pay-what-you-can apps
    built specifically for elementary OS. Verified against the real
    Flathub cache that only 32 of 147 app IDs also exist on Flathub
    (correctly merged by the existing exact-appId matching tier) — the
    other 115 are exclusive to AppCenter, a genuinely distinct channel
    rather than a reskinned Flathub subset.
    `src/sources/flatpak-appcenter/fetch.ts`.
19. **Linux Mint** — deb822 format (same parser as Debian/Ubuntu — Mint
    is a derivative), scoped deliberately to the `main` component only:
    108 packages, all genuinely Mint-authored (mintinstall, Warpinator,
    Hypnotix, Bulky, ...). Mint also publishes `upstream` (rebuilds of
    existing software, e.g. patched Chromium/Caja — mostly redundant
    with Ubuntu's own coverage) and `import` (third-party proprietary
    convenience packages, e.g. Dropbox/Spotify — not Mint's own
    software) components, deliberately left out as a different category
    from this connector's "genuinely unique in-house software" intent.
    Fetched over HTTP, not HTTPS — matches Mint's own real default
    `/etc/apt/sources.list.d/official-package-repositories.list`
    (`http://packages.linuxmint.com`, not `https://`); HTTPS to this
    host also failed to connect during development, consistent with it
    genuinely not being the supported scheme. Reuses Debian's exact
    `Section` vocabulary verbatim — no separate filter signal needed.
    `src/sources/deb-mint/fetch.ts`.
20. **Pop!\_OS** — deb822 format, one `main` component covering the whole
    647-package archive (unlike Mint, no separate own-software
    component) — narrowed to genuinely System76-authored packages by
    name prefix (`cosmic-`/`pop-`/`system76*`) instead. Checked
    "Maintainer contains system76" as a possible inclusion signal and
    rejected it: it pulls in 274 packages, mostly unrelated rebuilds
    System76 maintains for its own infra (Firefox + every
    `firefox-locale-*`, Thunderbird + locales, `ubuntu-release-upgrader`,
    `greetd`, `flatpak`, ...), not their own software. 77 packages on
    real data: COSMIC (System76's from-scratch Rust desktop environment
    — `cosmic-files`, `cosmic-edit`, `cosmic-term`, `cosmic-store`, ...)
    plus `pop-`/`system76-` tools (`pop-launcher`, `pop-upgrade`,
    `system76-power`, ...). A few other real System76 tools exist
    outside these prefixes (`popsicle`, `firmware-manager`, `tensorman`)
    but are deliberately left out rather than hand-picked in — the
    prefix rule is simple and explainable.
    `src/sources/deb-popos/fetch.ts`.
21. **Deepin** — deb822 format, one `main` component covering the whole
    distro archive, narrowed to genuinely Deepin-authored packages by
    name prefix (`dde-`/`deepin-`), same approach as Pop!_OS — 255
    packages out of 71,497 raw stanzas. Unlike every other deb822 source
    here, Deepin's `Packages.gz` keeps every historical version of each
    package in the same file rather than just the current one (e.g. 5
    separate stanzas for `dde-calendar`) — verified against the real
    data that stanzas for the same package are always listed
    newest-first (168 multi-version packages checked, zero out of
    order), so the first stanza per name is kept, same "releases are
    newest-first" assumption Flathub's connector already relies on.
    `src/sources/deb-deepin/fetch.ts`.
22. **MX Linux** — deb822 format (Debian derivative, using Debian's own
    release codenames rather than a distro-specific naming scheme like
    Mint's), one `main` component covering the whole 861-package
    archive, narrowed to genuinely MX-authored packages by name prefix
    (`mx`, matching `mx-*`, per-release `mxNN-*` artwork, and `mxfb-*`
    Fluxbox-edition variants uniformly) — 142 packages on real data:
    real "MX Tools" apps (`mx-tweak`, `mx-snapshot`, `mx-bootrepair`,
    `mx-cleanup`, `mx-live-usb-maker`, `mx-packageinstaller`,
    `mx-repo-manager`, ...) mixed with per-language
    `mx-docs-*`/`mx-faq-*`/`mxfb-docs-*` documentation packages, already
    caught by the existing `NOISE_SECTIONS` filter (`Section: doc` on
    real data) — no new signal needed.
    `src/sources/deb-mxlinux/fetch.ts`.
23. **GOG** — catalog.gog.com/v1/catalog, undocumented but real, public,
    unauthenticated, and already relied on by community tools (Heroic
    Games Launcher, Lutris) that need to query GOG's own catalog
    themselves — not just a scraped guess. `systems=linux` filters
    server-side to Linux-compatible products (2,658 of 12,589 total,
    ~21%, inclusive rather than Linux-exclusive: a game's `operatingSystems`
    is often `["windows", "linux", "osx"]`); `productType`
    further narrows to real standalone games (1,342 of those), dropping
    "pack" (bundle editions of games already counted on their own) and
    "dlc" (add-on content, not standalone
    installable). `limit` caps at 100 (a `limit=200` request returns a
    real 400); 27 real pages, fetched sequentially rather than
    concurrently given the API has no documented rate-limit guidance.
    No `description` field exists on the catalog-list endpoint at all
    (only the per-product detail page has one, which would mean 2,000+
    extra requests just for that) — left blank, same precedent as
    AppImage's frequently-blank feed. `src/sources/gog/fetch.ts`.
    **Private cache** (2026-11-09): `api.gog.com`'s robots.txt disallows
    everything and the cache holds full store descriptions, so it lives in
    `tuxery/source-cache` like AppImageHub's
    (`src/sources/_shared/cache-path.ts`) and is left out of open data.
    Earlier versions remain in this repository's git history, which wasn't
    rewritten.
    **Fetch paused since 2026-11-10, data withheld since 2026-11-15.** GOG's
    User Agreement (in force since 9 March 2026, §11.1(e)) forbids
    "extraction tools or other software that interact with or affect GOG
    services or GOG content" and "unauthorized third party programs that
    collect information about GOG services", which is what this connector
    does (about 1,400 requests a week). `REFRESHERS` calls nothing, and
    `WITHHELD_SOURCES` keeps every GOG package out of the dataset: a game
    that other sources also carry stays listed without its GOG option, a
    GOG-only one is not listed. If GOG hasn't answered by 2027-01-15, the
    source and its cache are removed (config/source-terms.json).
24. **Lutris** — lutris.net/api/installers, real, public, unauthenticated.
    Its `/api/games` endpoint (347k+ entries) looked more promising at
    first glance but turned out to be mostly an IGDB mirror — most
    entries Windows-only or platform-unlabeled, not a real Linux signal
    on its own; `/api/installers` is the genuinely useful one, 15,557
    community-authored install scripts each tagged with a `runner` —
    "linux" (native, 2,261 of them) is what this connector wants,
    "wine"/"winesteam" (Windows games via a compatibility layer),
    "steam"/"web"/emulator runners (dosbox, scummvm, libretro, mame,
    ...) are all real but a different paradigm from every other source
    here. A `?runner=linux` query param was tried first and verified
    live to be silently ignored (same total count either way) —
    filtering happens client-side after fetching all 63 pages instead.
    Deduplicated down to one row per game (1,795 of them) — 332 real
    games have 2+ published Linux installers (different versions/install
    methods for the same game, not different games), the first one kept.
    No separate game description exists either — the closest available
    text is the chosen installer's own description (e.g. `Play
    "RollerCoaster Tycoon 2" CD edition on Linux!"`), which is what gets
    used. `src/sources/lutris/fetch.ts`.

    Real bug, found live (2026-08-25): `normalize.ts` used to set
    `hasGameCategory: true` unconditionally on every entry, on the
    assumption that anything hosted on a "games launcher" must be a game.
    Wrong — Lutris genuinely hosts install scripts for real non-game
    Windows software too (Discord's own entry is one). Fixed by not
    setting `hasGameCategory` at all — a real Lutris-only game simply
    won't get the "Game" badge until a better signal turns up, an honest
    gap rather than a source of false positives.

    That "better signal" landed (2026-09-04): the connector now enriches
    every installer with the game's own `/api/games/<slug>` record —
    one request per unique game (bounded concurrency, ~1,153 games), not
    per installer — which carries the IGDB-sourced `genres` (e.g. `["FPS"]`,
    `["Roguelike","RPG"]`) and a real game `description`. `normalize.ts`
    maps those genres through an `IGDB_GENRE_TO_CATEGORY` table (the same
    mapping discipline as GOG's genre slugs) onto freedesktop game-category
    keys and finally sets `hasGameCategory` from genre presence — a game
    carries genres, a non-game installer (Discord) carries none, closing
    the old honest gap. Verified live: 2,260 installers, 1,972 with genres,
    2,226 with a real description — −874 "To Classify" and ~2,000 previously
    game-flagged-as-apps Lutris games now correctly `contentType: "game"`.

    Names, read 2026-12-29: 34 of the 379 pages Lutris shared with another
    source held two products (SOMA, Volt, Rush, Minit...), because a game's
    title is often a tool's name too. A Lutris game now joins the other
    packages of its name only when one of them looks like a game
    (`lutrisOnlyNames` in `src/curator/match/group.ts`): 20 of those pages
    split by the rule, 13 by `config/match-apart.json` (another package of
    the name is the game), and 9 games whose package never says it is one
    are joined in `config/match-force.json`. The last one, Cemu, mixes two
    emulators and has nothing to do with Lutris.

25. **Manual AppImage seed** — a hand-curated, source-controlled list
    (`src/sources/appimage-manual/manual-appimages.ndjson`) for
    software with no GitHub repo (so `appimage`'s feed+Releases-lookup
    mechanism doesn't apply) and not covered by any other source. `fetch.ts`
    reads and validates this static file — no network call at all — same
    two-stage cache/normalize shape as every other source so it flows
    through `refresh.ts`/the pipeline identically. Records `homepage`
    (where a user goes to get the app), never a raw AppImage download
    URL, matching `appimage`'s own precedent (its `homepage` is the
    GitHub repo page, not a direct binary link). One entry today: pCloud
    Drive, the official client — only unofficial third-party AUR clients
    exist otherwise, and the real official AppImage has no GitHub repo at
    all. Investigated resolving its actual download link for real (found
    a working `api.pcloud.com/getpublinkdownload?code=<fixed-code>` call,
    verified live) but rejected it — the response's `expires` field is
    only hours out, so even caching the resolved link would go stale
    between weekly refreshes, and it wouldn't do anything a `homepage`
    link pointing at pCloud's own install page doesn't already do. A
    separate `Evaluate Portable Linux Apps (portable-linux-apps.github.io)
    as a second AppImage source` card was investigated and rejected for
    the general case (its `apps.json` has no download URL at all; the
    real installer is `ivan-hc/AM`, which resolves each app's download by
    running a bespoke third-party shell script per app — no safe,
    structured way to extract a URL without executing ~1,000+ untrusted
    scripts) — this manual seed list is deliberately narrow instead: one
    hand-verified entry at a time, added only when a real motivating case
    (like pCloud) turns up.
26. **RPM Fusion** — the addon repo behind Fedora's own "enable
    third-party repositories" installer option: codecs, NVIDIA drivers,
    Steam, VLC, OBS, and other packages Fedora's own repo can't ship for
    licensing reasons. Four repos for the current release (resolved live
    via the same Bodhi lookup Fedora itself uses, now shared between them
    via `_shared/fedora-release.ts`) — free, nonfree, and each one's
    updates overlay, merged by name with updates winning, same shape as
    `rpm-fedora`'s own Everything+updates merge. Same repomd.xml/primary.xml
    schema as Fedora/openSUSE, but gzip-compressed rather than their
    zstd — `_shared/rpm-repodata.ts`'s `fetchPrimaryXml` now picks the
    decompressor from the file extension instead of assuming one, a real
    gap this connector's own live verification caught. Unlike
    `rpm-fedora`, keeps `<rpm:group>` (populated with real values here —
    "Amusements/Games", "Applications/Multimedia" — not the
    always-"Unspecified" Fedora leaves it), which also extends
    `looksLikeGamePackage` in curator's `filter/rules.ts`: RPM Fusion
    reuses the identical `Amusements/Games` prefix openSUSE already
    uses, verified against real entries (gltron, stepmania,
    doom-shareware, ...) before wiring it in. `src/sources/rpm-rpmfusion/fetch.ts`.
27. **Debian AppStream (DEP-11)** — not a new install channel but the
    distro's own per-package app metadata layer, published as
    `dists/<suite>/<component>/dep11/Components-<arch>.yml.gz` for
    main/contrib/non-free (Ubuntu ships the identical format, so the
    parser is shared: `_shared/dep11.ts`, same cross-source reason as
    `deb822.ts`). Hand-rolled parser rather than a YAML dependency: the
    DEP-11 shape is flat and machine-generated, only the consumed subset
    of keys is read, and unknown blocks are skipped by indentation until
    the next column-0 key — verified against the real 545k-line
    `dists/stable/main` file (2,062 components parsed in ~70ms; spot
    checks gitg/Secrets/gammaray). Only untranslated `C:` entries are
    read, like `_shared/appstream.ts`; `Description` block scalars are
    flattened from HTML with the same paragraph/list conventions the XML
    path produces. `Icon: remote:`/`source-image:` urls resolve against
    the document's own `MediaBaseUrl`; `cached`/`stock` icons and
    screenshot thumbnails are theme/filename data with no fetchable URL
    and are ignored, and so are JPEG XL (`.jxl`) icons and screenshots,
    which not every browser shows. The file is read from
    appstream.debian.org's own `data/<codename>/<component>/` (codename
    from `dists/stable/Release`), not the archive's `dists/stable/.../dep11/`
    copy: that copy is the release day's, while the generator rebuilds its
    media for later uploads and deletes the old folders, so every icon url
    it named had become a 404 (119 of 119 sampled, 2026-11-17).
    Components join the catalog by binary package name
    (`Package:`) via the exact-appId tier — enrichment, never a standalone
    listing. Verified live against the real files before wiring in:
    2,109 components, 1,338 with a usable icon url, 817 with screenshots,
    606 with a developer, 2,054 with categories. Measured on the merged
    catalog (2026-09-03): +612 apps gaining an icon, +112 a developer,
    +147 screenshots, −122 "To Classify", and ~198 previously-separate
    groups merging where a DEP-11 human display name bridges two
    bare-package-name groups (GENERIC_NAME_BLOCKLIST guards the generic
    names; sampled merges all genuine — Ptyxis, Dialect, TuxGuitar, ...).
    `src/sources/deb-debian-appstream/fetch.ts`.
28. **openSUSE AppStream** — the RPM-native equivalent of [27]: Tumbleweed
    publishes an `appdata` + `appdata-icons` pair in each repo's
    repomd.xml (location discovered from the repomd itself — the
    content-hash filename changes on every refresh, same as
    `primary.xml`), keyed by `<pkgname>` so components join the
    `rpm-opensuse` listing by exact appId. Parsed by the shared
    `_shared/appstream.ts` (the Flatpak parser — same AppStream XML
    schema), extended to thread `<pkgname>`/`<source_pkgname>` through.
    oss + non-oss: 887 components, 847 joining the merged catalog.
    `src/sources/rpm-opensuse-appstream/fetch.ts`.
29. **Ubuntu AppStream (DEP-11)** — the same DEP-11 layer as [27], for
    Ubuntu's own main/universe/multiverse (restricted is 404 on dep11:
    binary/proprietary drivers, no apps, checked 2026-09-03 — universe is
    the one that matters, most desktop apps live there under Ubuntu's
    support-tier split). Must describe the exact same suite as
    `deb-ubuntu` for the `Package:` join to land — rather than resolving
    the current-stable-release codename from Launchpad a second time
    (real risk: two independent live lookups could race Launchpad's
    marker flipping on a release day and silently disagree), this
    connector reads `deb-ubuntu`'s own already-written
    `cache/deb-ubuntu.meta.json` suite value instead, falling back to a
    fresh Launchpad lookup only when that metadata doesn't exist yet
    (`_shared/ubuntu-suite.ts`, shared by both connectors). Verified live
    against the real files: 2,235 components, all 2,235 joining
    `deb-ubuntu` by exact `pkgname` (confirming the suite-reuse fix
    actually works end to end), 1,485 with a usable icon url, 857 with
    screenshots, 699 with a developer, 2,224 with categories, 482 flagged
    `Game`. Measured on the merged catalog (2026-09-04): +93 apps gaining
    an icon, −33 "To Classify" (mostly from ~33 previously-separate
    bare-`deb-ubuntu` groups merging into a richer AppStream-backed
    group). `src/sources/deb-ubuntu-appstream/fetch.ts`.

30. **Fedora AppStream** — the RPM-native equivalent of [28], but with a
    twist: Fedora does not publish its AppStream data as a `repomd.xml`
    data type the way openSUSE does. Instead it ships the XML _inside_ the
    `appstream-data` package, so this connector resolves the current
    release via Bodhi, finds the `appstream-data` RPM's location in
    `primary.xml`, downloads the RPM, and extracts `fedora.xml.gz` through
    three nested containers (RPM header → zstd-compressed cpio → gzipped
    AppStream XML — the one source in the catalog that has to parse an RPM
    container, done in `rpm-fedora-appstream/fetch.ts` with pure, tested
    `rpmPayloadOffset`/`readCpioFile` helpers). Standard AppStream XML,
    parsed by `_shared/appstream.ts`, joined to `rpm-fedora` by exact
    `pkgname`. Verified live (Fedora 44, 2026-09-04): 1,102 components,
    all joining `rpm-fedora` by exact `pkgname`, 1,040 with a usable
    category — −93 "To Classify" and richer categories/developer/license/
    screenshots for every Fedora GUI app that overlaps another source.
    `src/sources/rpm-fedora-appstream/fetch.ts`.

31. **Arch AppStream** — the pacman-native equivalent of [28]/[30]: the
    `archlinux-appstream-data` package ships one AppStream XML per repo
    (`core.xml.gz`/`extra.xml.gz`/`multilib.xml.gz`, under
    `usr/share/swcatalog/xml/`), downloaded as a zstd-compressed
    `.pkg.tar.zst` (a plain zstd-compressed tar — simpler than Fedora's
    RPM container, no header parsing). The package filename is date-stamped
    (`archlinux-appstream-data-20260821-1-any.pkg.tar.zst`), so it's
    resolved live from Arch's own packages API rather than hardcoded, then
    fetched from the same `geo.mirror.pkgbuild.com` mirror `pacman-arch`
    uses. Standard AppStream XML parsed by `_shared/appstream.ts`, joined to
    `pacman-arch` by exact `pkgname`. Verified live (2026-09-04): 1,389
    components, all joining `pacman-arch` by exact `pkgname`, 1,189 with a
    usable category — −58 "To Classify" and richer metadata for every Arch
    GUI app that overlaps another source.
    `src/sources/pacman-arch-appstream/fetch.ts`.

32. **Vendor repos** — software shipped through the vendor's own first-party
    apt repository rather than any distro archive (Brave, Chrome, VS Code,
    Edge, Vivaldi, Opera, Signal, 1Password, Spotify, Tailscale, Sublime,
    Mullvad, Mozilla's Firefox, Steam, Element, GitHub CLI, Syncthing,
    Cloudflare WARP, Insync, AnyDesk, TeamViewer, Dropbox, Slack), which no distro connector can see. Not exhaustive and can't be:
    there is no index of vendor repos, so the list is hand-vetted in
    `src/sources/vendor-repos/vendors.ndjson` (package, the vendor's amd64
    `Packages` URL, install page) and each entry's newest stable version
    is read from that index — plain GETs, the same requests `apt update`
    makes, about two dozen. Left out after checking: Docker (the engine is a
    service, Docker Desktop is not in the apt repo), VirtualBox (the package name
    carries the version), Jellyfin (its repo's versions don't rank), Proton VPN
    and Mozilla VPN (no stable package in the index), HashiCorp, NodeSource and
    Kubernetes tools (command-line infrastructure, not apps). Display names are the vendor's ("Google Chrome"),
    which is what lets them merge into Flathub/Snap/AUR listings of the same
    product; the 26 current entries (checked 2026-10-19 against each live index). Newest version is picked with
    dpkg ordering (`_shared/deb-version.ts`), not a naive compare, since
    indexes keep history and `~` pre-releases. One vendor down keeps its
    previous cache row. rpm/zypper repos carry the same products, so apt
    only. Adding a vendor: verify the package is the stable channel and the
    install page is the vendor's own.

33. **AppImageHub** — opendesktop.org's AppImage store, through its OCS API
    (`api.appimagehub.com/ocs/v1/content/data`, `pagesize=99`: 17 requests,
    1,631 items on 2026-10-20). The web site's robots.txt disallows
    everything and the API has no published terms, so this source exists
    only because opendesktop.org allowed it on 2026-10-20, on conditions:
    one full sweep a week (the connector skips a sweep less than six days
    after the last one), the exact User-Agent it was announced with, a link
    to the item's AppImageHub page as the download destination with
    visible "Source: AppImageHub" wherever the data is used, and **no
    public redistribution**: the store's categories and tags are free to
    use, but names, summaries and versions are written by its uploaders
    and can't be relicensed. Its cache is therefore not in this repository
    but in the private `tuxery/source-cache` (`src/sources/_shared/
    cache-path.ts`), the data is never part of an open-data export, and no
    (signed, expiring) download URL is kept. Without that checkout
    the source reads as empty; a remote `pnpm seed` refuses to publish
    without it rather than deleting its apps. The 72 store categories map to
    freedesktop ones (wallpapers, splash screens, skins and widget
    libraries are dropped), license tags to SPDX, `release-beta`/
    `release-git` to risks and `original-product` to upstream provenance.
    On the first sweep, 1,492 apps carried an AppImageHub package, 520 of
    them new (35 left to classify). On 2026-11-10 opendesktop.org also
    allowed, on the same terms: the item's `description` (uploader HTML,
    kept as plain text with every tag stripped), truncated on listing and
    card views to the first paragraph or about 300 characters (the short
    description, used only when the summary is its legacy ~40-character
    cut), and in full on the app's own page, next to "Source: AppImageHub"
    and the download link (confirmed by opendesktop.org on 2026-11-11 as the reading for this integration); and its preview images, loaded from
    their servers with the browser's Referer, never copied, icons asked
    for at 128x128 at most by rewriting the cache path's size segment.
    `previewpic1` is usually the icon, the others screenshots; all three
    fields come last in `FIELD_PRIORITY`. They also said not to build on
    their license tags (the uploader may mean a more specific variant), so
    they stay out of the app-level `license`.
    `src/sources/appimagehub/fetch.ts`.

34. **Homebrew (Linux)** — formulae.brew.sh's documented JSON API
    (formulae.brew.sh/docs/api/): `api/formula.json` (every formula of
    homebrew/core, 8,731 on 2026-11-15) and `api/cask.json` (every cask of
    homebrew/cask, 7,834), plus `api/analytics/install-on-request/
    homebrew-core/30d.json` for popularity: three GETs a week, no
    per-package request. No terms or rate limit on the API page,
    robots.txt disallows nothing, both repositories are BSD-2-Clause (the
    notices ship in `src/sources/cache/LICENSES/`, see
    `config/source-terms.json`). One source id, `brew-homebrew` (the
    `<format>-<provider>` convention: Homebrew's own name for its tool is
    `brew`, like `pacman-arch`), for both kinds; a cask's `appId` is
    `cask/<token>`, which keeps it apart from a formula of the same name
    and tells the site to write `brew install --cask <token>`, a formula's
    is its name (`brew install <name>`). The JSON describes macOS on ARM at
    its top level and what differs elsewhere under `variations`; Linux is
    read from there.
    - **Formulae**: kept when a bottle is built for `x86_64_linux` or
      `arm64_linux` (7,448), or when its one `all` bottle isn't paired with
      a bare `depends_on :macos` (macOS scripts such as `fileicon`; a
      versioned `macos` requirement is a minimum for macOS users, met on
      Linux; 1,097). The 155 built for macOS only, the 26 `all` macOS
      scripts and the 5 `portable-*` build inputs without any bottle are
      left out, and so are the 144
      `disabled` formulae (`brew install` refuses them, the way nixpkgs'
      `broken` packages are dropped); the 328 deprecated ones still
      install and are kept, flagged in the cache. 8,401 kept. A versioned
      formula (`node@22`, `openssl@3.0`: 193 of them, 152 past the
      filter) is a track of its product, folded into it by
      `match/group.ts`'s `stripVariantSuffix`.
    - **Casks**: kept when `supported_platforms` names a Linux tag (2,956;
      most casks have `variations` for Linux even when they don't support
      it, so those aren't the signal), minus the 2,608 font casks (`font-*`,
      no fonts in the catalog) and 2 disabled ones: 346, mostly AppImages
      and command-line tools (Heroic, Bitwarden, GIMP, KeePassXC, Zed).
      The display name (`name[0]`, "Heroic Games Launcher") is the
      package name, the token the `appId`. A token's `@<line>`
      (`zed@preview`, `audacity@3`) is a risk when it is a channel word,
      a track otherwise. A cask version's `,<build id>` is cut.
    - **Filter**: Homebrew has no category field, but a formula lists
      the commands it installs (`executables`). One with none and no
      `service` gets `section: "brew/nothing-to-run"`, which
      `filter/rules.ts` drops (`HOMEBREW_NOISE_SECTIONS`): 1,206 formulae
      (libraries under a bare name, Qt modules, completions, shell plugins),
      5 rescued in `config/filter-keep.json`. With the name and
      description rules, 6,778 of 8,401 formulae and all 346 casks pass the
      filter. The 75 formulae without an `executables` list at all are
      left to the other rules.
    - **Fields**: `desc`, `homepage`, `license` (SPDX; Homebrew's
      `LicenseRef-Homebrew-cannot-represent` placeholder dropped), ranked
      last among the packagers' licenses. Formulae get the `distro`
      provenance (Homebrew builds its bottles), casks `community-repack`
      (the vendor's download as it is). Popularity: a formula's 30-day
      install-on-request count, as a percentile among the formulae kept
      (7,694 counted); the count includes macOS installs, by far the most.
      `src/sources/brew-homebrew/fetch.ts`.

35. **GitHub stars** — not a package source: the star count of every
    GitHub repository another source's package points to (its homepage
    or an AppStream project link, `github-stars/repo-url.ts`: case folded,
    `.git` and anything after `owner/repo` dropped, `*.github.io` pages,
    gists, users and organizations alone ignored), 102,329 repositories on
    2026-11-16, 100,789 of them served (the rest deleted, private or
    blocked). GitHub's GraphQL API, 100 repositories per query (one
    point of the hourly budget each); its secondary limit on server time
    holds a token to ~30 such queries a minute (the first full fill took
    34 minutes), so a weekly run asks for the new repositories and then
    400 queries' worth of known ones, from where the previous run stopped
    (`cursor` in the metadata): every repository about every two and a
    half weeks, ~15 minutes a run. Same terms as GitHub Releases
    (`config/source-terms.json`); the cache holds only repository names
    and star counts. The same query also serves `pnpm classify-llm
    --github-about` (`github-stars/about.ts`): the description and topics
    of the repositories of apps left in "To Classify", fetched into a
    gitignored local file and never committed (owner-written text, see
    `docs/categories.md`).
    The curator gives each published app one repository
    (`curator/enrich/github-stars.ts`): never a store's packaging
    repository (`flathub/*`, `snapcrafters/*`, `*-snap`, `*-flatpak`,
    `*-appimage`...), nor a library folded in as the app's `-git` build
    (`ruby-git` in `ruby`); then the repository most sources point to,
    then the one named like the app; a tie gives none. A repository
    something else also points to (another published app, or the
    packages of libraries, add-ons and unpublished apps) goes only to
    the apps named like it: `golang/tools` gives nothing to each Go tool,
    `rust-lang/rust` nothing to Alpine's `chromium-rust-src`. 47,629 of
    the 106,708 published apps get stars. As a percentile among them,
    they count as one more source of `popularity` (see "Aggregated
    trends/popularity" below).
    `src/sources/github-stars/fetch.ts`.

36. **VAUR reviews** — not a package source: VAUR
    (github.com/bflycomputer/vaur) reviews the security of AUR recipes
    with LLMs, one folder per package base, `packages/<status>/<pkgbase>/`
    holding `review.toml` (`score` 1-10, `reviewed_by`, `findings`) and the
    reviewed recipe. `safe` and `unsafe` are published after a human
    looked at the verdict, `held` waits for that review (provisional).
    `unsafe` isn't always dangerous: `zen-browser-twilight-bin` is there
    at score 3 because its checksums stopped matching (it won't build).
    VAUR's site labels scores 1-2 None, 3-4 Low, 5-6 Medium, 7-8 High,
    9-10 Critical. Fetched as a blobless, sparse, shallow clone of the
    repository (only each folder's `review.toml` and `recipe/.SRCINFO`,
    ~3 minutes), not through the site's API. 2026-12-21: 122,445 reviews
    (120,900 safe, 910 unsafe, 635 held) covering 130,348 package names;
    130,075 of them are in our AUR cache (128,404 safe, 949 unsafe, 722
    held, 273 not), and 582 of our 130,657 AUR packages have no review.
    `pacman-aur` attaches each package's review as one entry of
    `SourcedPackage.checks` (`PackageCheck`: `checker: "vaur"`, the
    reviewed `version`, `status`, `score`, `reviewedBy`, `findings`, `url`),
    which reaches the store in `packages_json`. The reviewed version
    (`[epoch:]pkgver-pkgrel` from the pkgbase section of `.SRCINFO`, as
    VAUR computes it) is kept even when the AUR has moved on (1,921 names
    on 2026-12-21), so a page can say the current version isn't reviewed
    yet. A name goes to one review at most, as on VAUR's own listing: a
    name in two folders of one status to none, a held name also safe or
    unsafe to that verdict. Republished with permission from VAUR's
    maintainer (`config/source-terms.json`), credited "Reviewed by VAUR
    (automated LLM review)" with a link to
    `https://vaur.butterfly.so/packages/<name>`.
    `src/sources/vaur/fetch.ts`.

37. **SlackBuilds.org** — build scripts for Slackware, contributed by its
    users and reviewed by the project's admins: a recipe compiled on the
    user's machine, as on the AUR. Read from the project's own GitHub
    mirror, `SlackBuildsOrg/slackbuilds`, **never slackbuilds.org**, whose
    robots.txt disallows `/slackbuilds/`: one blobless, sparse, shallow clone
    a week (`_shared/sparse-clone.ts`, ~10 seconds) of each script's `.info`
    (name, version, homepage), `slack-desc` (one-line description) and
    `.desktop` files, no API. 8,784 scripts on 2026-12-29, for Slackware
    15.0; the 17 marked `UNSUPPORTED` on x86_64 are left out. Names are
    unique, and what the install tools take (`sbopkg -i <name>`,
    `sboinstall <name>`). Maintainers' names and emails are never cached.
    - **Filter**: the directory is the `section` (`slackbuilds/<directory>`).
      `libraries`, `python`, `perl`, `haskell` and `ruby` are dropped, their
      110 programs kept by name in `config/filter-keep.json`; so are fonts,
      game data, fortune files and emulation cores.
    - **Builds**: `-bin`, `-legacy`, `-opt` (installed under /opt) and
      `-nightly` scripts fold into the plain name (`BUILD_SUFFIX`).
    - **Categories**: a `.desktop` file is GUI evidence, and `Game` in it
      game evidence. Its other categories are not used: packagers write them
      loosely, and as upstream categories they would outrank the LLM's (141
      apps already listed changed category). The directory gives one only
      when nothing else does.
      `src/sources/slackbuilds/fetch.ts`.

38. **Guix** — `guix.gnu.org/packages.json`, every package of GNU Guix in one
    file (4.5 MB compressed, 33,676 entries on 2026-12-29), one GET a week.
    One row per name at its newest version, what `guix install <name>`
    installs: 571 names have several (compilers kept for bootstrapping,
    pinned libraries), reachable as `<name>@<version>`. No license, no long
    description and no size in the file. Synopses are Texinfo
    (`@code{...}`), turned into plain text. GPL-3.0-or-later, like the
    package definitions the file is generated from.
    - **Filter**: Guix's naming rule gives a language's libraries its name as
      prefix (`python-`, `go-`, `r-`, `emacs-`...) and leaves programs their
      plain name, so the prefixes are dropped (`GUIX_LIBRARY_PREFIX`), with
      its build inputs (`-bootstrap`, `-for-`, cross toolchains); 104 programs
      are kept by name.
    - **Section**: the module a package is defined in (`guix/games`, from
      `location`), a category of last resort.
      `src/sources/guix/fetch.ts`.

    Both were added on 2026-12-29 with their matching read by hand (every
    group joined without a shared homepage whose descriptions had at most
    one word in common, 472 of them): 141 homonyms are kept apart in
    `config/match-apart.json`, and 174 products listed under another name
    joined in `config/match-force.json`.

## Publisher pages: written on Tuxery, not fetched

The `tuxery` source is not a catalog we read: it is what a software's
publisher (or Tuxery, on a page nobody claimed) wrote about it, kept in the
private tuxery/publisher-pages repository. A page corrects an existing
product's page or makes one of its own; it has no row in the matrix above
and no cache file. See [`publisher-pages.md`](publisher-pages.md).

## Wikidata: identity links, not packages

`src/sources/wikidata/` reads no packages. Wikidata (CC0) links one
software item to its package ids on other repositories, and
`pnpm wikidata-suggest` compares those links with our groups: an item
linking two of our groups is a candidate `config/match-force.json` entry,
a group holding packages two items link a candidate `match-apart.json`
entry. The report (`dist/wikidata-suggestions.md`) is for review only:
the data is thin and community-edited, nothing is merged automatically.

- **Fetch**: `pnpm refresh wikidata`, eight SPARQL queries on
  query.wikidata.org (package ids, then English label, P856 website,
  P1324 repository and P154 logo of the items that have one), one or two
  seconds each. Selecting the items in a subquery or joining the four
  detail fields in one query times out at 60 s. 2026-11-16: 9,880 items,
  32,350 statements.
- **Properties** (mapping in `src/pipeline/wikidata-bridge.ts`): Flathub
  P4655, Snap P4435, AUR P4162, Arch P3454, Debian P3442, Ubuntu P3473,
  Fedora P3463 (a source package), openSUSE P7788, Gentoo P3499, Alpine
  P9045, nixpkgs P12433, Homebrew P8443 (formulae only, no cask property).
  None for our other sources (Mint, Pop!_OS, Void, Solus, Slackware,
  AppImage, AppCenter, Lutris...). Repology's project name (P6931) is not
  read: it names a Repology project, which only Repology's own data turns
  into package ids, and we use nothing from Repology.
- **Reliability**: on items where three or more properties find one of
  our groups, a property disagrees with the others' majority 1-4% of the
  time, openSUSE's P7788 6% (`gphotofs` on gphoto2, `transfig` on Xfig,
  `bcftools` on SAMtools). An item listing several packages of one
  repository (Git's `git-gui`, Lua's `lua5.1` to `lua5.4`) names parts or
  versions we keep apart on purpose, so such links never make a strong
  suggestion. Hand-checked 2026-11-16 against the packages: 10 of the 13
  "strong" and 20 of 20 sampled "likely" merge suggestions right, 8 of 12
  "to check"; 6 of 15 sampled apart suggestions (the rest are two
  Wikidata items for one product, or a component). 21 of the right ones
  are in `match-force.json`.

### Steam links

Owner decision, 2026-12-29: no page is created for Steam's games, but a game
we already list links to its Steam page (`links.steam`) when Wikidata says it
has a Linux version there. Nothing is asked of Steam or Valve.

- **What counts as "on Linux"**: the item's Steam id is qualified "Linux", or
  its Linux statement cites Steam. The other statements are about something
  else: a port sold elsewhere (Sacred), or a game known to run through Proton
  (Deadlock). Most were imported from Steam by Wikidata's editors: Steam's own
  platform flag, second-hand. Of 45 games drawn at random that pass this test,
  33 were confirmed by another source (one isn't out on Steam yet), 1 was
  wrong (Rocket League), and 11 had no source independent of Steam.
- **Joined by identifier only** (`src/pipeline/steam-links.ts`): the Lutris
  slug (P7597), the GOG slug (P2725) or a package id. Never by name (of 50
  such matches read, 30 were other software) nor by website.
- **Left out**: products that aren't games (Krita, Godot, RetroArch), pages
  two Steam games claim, and `config/steam-link-exclude.json`.
- **Not known**: whether the Linux version still works, or the game is still
  sold. The site must say the information is Wikidata's.
- 2026-12-29: 9,119 Steam games kept in the cache, 763 games linked.

## Cross-cutting notes

- **Two-stage model per source**: `fetch.ts` (network → `src/sources/cache/<source>.ndjson`, source-specific row type) and `normalize.ts` (cache → the shared `SourcedPackage` type). Only `fetch.ts` needs implementing per row above — `normalize.ts`, the cache read path, and tests already exist per source (see the root [`AGENTS.md`](../AGENTS.md)'s "Source cache" section).
- **Fetch metadata**: every implemented `fetch.ts` writes a `cache/<source>.meta.json` sidecar — `fetchedAt`, the upstream `url`, `entryCount`, plus source-specific details (Flathub's `arch`, Snapcraft's `deviceSeries`/`listingPagesFetched`). See `_shared/metadata.ts`.
- **Rich fields per source** (2026-10-12, which source wins each field is [`rich-fields.md`](rich-fields.md)'s job; this is what each connector reads):
  - Snap: publisher (+ `publisherVerified`), license, long description, screenshots, links, `builtAt` per channel.
  - Fedora, openSUSE, RPM Fusion: license (`<rpm:license>`), `builtAt` (`<time build>`), installed size (`<size installed>`).
  - Arch: `%LICENSE%`, `%BUILDDATE%`, `%ISIZE%`, and pkgstats popularity. AUR: `LastModified` as `builtAt` (its popularity already comes from `Popularity`, which supersedes `NumVotes`).
  - Alpine: `L:`, `t:`, `I:`. Void: `license`, `installed_size` (its `build-date` is local time with zone abbreviations on 5% of packages: left out). Solus: `<License>`, the update date, `<InstalledSize>`.
  - Gentoo: `LICENSE` converted to SPDX through Gentoo's own `license-mapping.conf`, inverted (`ebuild-gentoo/license-table.ts`; 91% of ebuilds with a license give a valid expression). Nix: `meta.license`, `meta.longDescription` (read from the current `nixos-unstable` dump; the channel itself is the open Nixpkgs-channel card).
  - Homebrew: `license` (SPDX) for formulae, and install-on-request popularity (macOS installs included).
  - Debian, Ubuntu: `Installed-Size` (KiB to bytes). Debian also gets popcon popularity.
  - AppStream (XML for Flathub, AppCenter, Fedora, openSUSE, Arch; DEP-11 for Debian, Ubuntu): OARS content rating (as a minimum age, see rich-fields.md), requires/recommends/supports, and (XML only) videos.
  - AppImage: icons and screenshots under `appimage.github.io/database`, license, authors as developer, the repo as source link. GOG: icon, long description (one `api.gog.com/products` call per game), publisher, PEGI/ESRB/USK age, and popularity (the percentile of a game's review count among GOG's games: the catalog API has no popularity figure, and the review count needs no extra request). Lutris: icon. GitHub releases: license, topics, push date, release date (its stars feed popularity through the `github-stars` source, [35], like any app's GitHub repository).
  - Not reachable: icons of the Fedora, openSUSE and Arch AppStream feeds, and the 34% of Debian/Ubuntu components that only have cached icons. Those ship in icon tarballs (or, for Debian, as `.jxl` files under the media tree) with no per-file URL a browser can use: they need to be hosted by us.
- **Matching cost**: the curator module's `match/group.ts` (formerly the standalone `the old matcher package` package — merged into `curator` alongside the new `filter/` stage) originally bucketed by an 8-char normalized-name prefix before pairwise scoring within each bucket — a mitigation over a naive full pairwise scan, but one whose cost still climbed super-linearly as more sources landed: ~6s at ~123k packages, ~26s at ~192k, ~51s at ~268k, ~111s at ~357k raw, ~35s after `curator/filter` cut the input to ~303k (see the "Matcher bucket sizes growing again" card, now closed). It's since been replaced with a union-find over exact-match tiers — manual overrides → exact `appId` → exact normalized name, each an O(1)-per-package map lookup, no pairwise comparison at all. A fourth, fuzzy/scored tier (`match/score.ts`'s `scoreMatch`, name-distance + appId + icon-filename weights) was considered but turned out to be mathematically unreachable once the two exact tiers run first — with the current weights (name 0.5, appId 0.35, icon 0.15) and a 0.75 threshold, no pair lacking an exact appId or exact name can score above 0.65 — so it was dropped rather than shipped as inert code; `scoreMatch` stays exported for when weights get revisited. Net effect: grouping the filtered ~303k packages now takes well under a second. The exact-`appId` tier's own `GENERIC_NAME_BLOCKLIST` protection (see the constant's comment in `match/group.ts` for the full list of real cross-source collisions it was built to prevent) originally only guarded the exact-name tier — an ultra-review pass caught that the identical class of collision reaches the appId tier too, since bare-package-name sources (AUR, Arch, Fedora, Debian/Ubuntu family, Snapcraft, Alpine, Void, Slackware, Solus, openSUSE, Gentoo, nixpkgs) literally use the package name as `appId`. Confirmed live before fixing: `fuse`, `weather`, `calendar`, and `notes` were each merging 3-8 bare-appId sources into one group purely on this unguarded tier — every one happened to be the same real software today (no visible wrong merge), but with no actual guard against the same unrelated-software collision the blocklist's own examples describe. Fixed by applying the identical blocklist check (via `tier1Key`) to the appId tier; the four affected clusters now correctly split back into one app per source rather than staying merged by luck.
- **Scheduled refresh**: `.github/workflows/refresh-sources.yml` runs every `fetch.ts` weekly (Saturday 4am UTC — weekend timing on purpose, see the workflow's own comment — or on demand via `workflow_dispatch` for a single source), opening a PR with any cache diff rather than pushing straight to main (branch-protected, PR + rebase only) — one source failing doesn't block the others, it's just left at its last successful cache state.
- **GUI vs CLI classification**: the curator module's enrich stage (`hasGuiEvidence` in `enrich/index.ts`) sets `CatalogApp.kind = "gui"` when any member package carries positive evidence, from two signals. `SourcedPackage.hasDesktopFile` (Fedora/openSUSE only, parsed from `<rpm:provides>`'s synthetic `application(*.desktop)` entry — RPM tooling generates this for any package shipping a `.desktop` file) is the first, narrowest, 100%-precise-where-present but low-coverage (~3%) signal. `filter/rules.ts`'s `looksLikeGuiPackage` is the second, weaker Debian/Ubuntu-only signal — no equivalent synthetic desktop-file marker exists in `Packages.gz`, so it leans on `Section` instead, verified by cross-tabulating every real Section value against apps already known to be GUI via the Fedora/openSUSE signal (228k-app merged catalog, 8,342 apps had both a Debian/Ubuntu section and a Fedora/openSUSE package to check against, 18.4% baseline gui rate in that population): `sound`/`editors`/`video`/`graphics`/`math`/`science`/`hamradio`/`games`/`contrib-games` came back well above baseline (42-75%) _and_ sampled clean on manual inspection; `x11`/`gnome`/`kde`/`xfce` had comparably high raw rates but were rejected after sampling turned up real desktop-environment theme/icon/plugin packages Section alone can't tell apart from real apps (`adwaita-icon-theme`, `breeze-icon-theme`, `arc-kde`, Numix icon themes, ...) — same "_look at real samples, not just the percentage_" trap as the noise-filter Section sets below. A further exclusion list (`-data`/`-common`/`-plugin(s)`/`-server`/`-icon(s)` suffixes) filters out companion packages riding along under the same safe Section as their real app (`0ad-data` next to `0ad`, `ardour-lv2-plugins` next to `ardour`) — none of these suffixes are caught by the noise filter's own `NOISE_PATTERNS`, which is scoped to dev/debug/doc/lib/font/language-module naming, not this. Both signals stay deliberately one-directional — absence never sets `"cli"`. Combined, 7,895 of 228,076 apps in the real merged catalog are classified `"gui"` (up from 3,029 with the Fedora/openSUSE signal alone). Still not checked: an Arch/AUR signal, and Flatpak/Snap/AppImage source presence as a weaker fallback — see the "GUI vs CLI classification" card.
- **Apps vs games classification**: same pattern as GUI vs CLI, a different axis (a game can be GUI or terminal-based) — `hasGameEvidence` in `enrich/index.ts` sets `CatalogApp.contentType = "game"` from two signal families, both positive-evidence-only. `SourcedPackage.hasGameCategory` (Flathub/AppCenter only, parsed from AppStream's `<categories><category>Game</category></categories>` — the freedesktop.org menu spec's own top-level category, via `_shared/appstream.ts`) is the direct, first-party signal: 773 of Flathub's 4,680 real `<component>` entries carry it. `filter/rules.ts`'s `looksLikeGamePackage` covers every source whose Section-equivalent field has its own games grouping, each sampled against real data before trusting it: Debian's `games`/`contrib/games`/`non-free/games` (bare in Debian's own unstripped `section`, `games` only for Ubuntu since its `normalize.ts` strips the `<component>/` prefix — Mint/Pop!_OS/Deepin/MX Linux reuse Debian's unstripped form) — 1,178 Debian and 1,237 Ubuntu entries sampled, all real games or a game's own data/server sub-package; Gentoo's `games-*` category prefix — 765 sampled, same result; openSUSE's `Amusements/Games` `<rpm:group>` prefix — 251 sampled, all games plus a couple of gaming-adjacent tools openSUSE itself groups there (`PlayOnLinux`); Solus's `games`/`games.*` `PartOf` value — 169 sampled, same story (`antimicrox`, a joystick-to-keyboard mapper). Slackware's `y` series was checked and left out — only 3 real entries, too small a sample to trust either way. 1,877 of 228,326 apps in the real merged catalog are classified `"game"` (1,069 of those also `"gui"` — most games are, but the two fields are computed independently, e.g. terminal roguelikes are `"game"` without being `"gui"`). Distinct from and doesn't attempt to solve the much larger "Define the category taxonomy" card (genre-level browsing) — this is only the coarse apps-vs-games split.
- **Category taxonomy**: `enrich/category.ts`'s `pickCategory` sets `CatalogApp.category` to one of 10 display labels (Developer tools, Science, Education, Graphics & Creativity, Multimedia, Productivity, Internet & Communication, System tools, Settings, Utilities), sourced from `SourcedPackage.categories` (Flathub/AppCenter's raw AppStream `<category>` list, threaded through by the same `_shared/appstream.ts` change that added `hasGameCategory`). Deliberately narrower than freedesktop.org's full menu-spec vocabulary: only the 13 registered "Main Categories" are recognized (Additional Categories like `ArcadeGame`/`TextEditor`/`WebBrowser` aren't mapped, a possible follow-on), and "Game" is excluded entirely — that's `contentType`'s job, not this. Verified against real Flathub data (3,240 desktop-application components): 2,561 (79%) carry a non-Game Main Category, 652 (20%) are Game-only, only 27 (0.8%) have neither. `Audio`/`Video` collapse into `Multimedia` alongside `AudioVideo` itself — checked that they overwhelmingly co-occur (147 apps carry both `Audio` and `AudioVideo`, only 23/3 carry `Audio`/`Video` alone) rather than being three distinct buckets. When a package has more than one Main Category (749 of 3,240, e.g. `Office`+`Utility` 59 times), a fixed preference order picks the more specific one, `Utility` always losing — freedesktop's own spec describes it as the generic catch-all, confirmed by real pairings (`Office`+`Utility`, `Development`+`Utility`, `Network`+`Utility`, ...). Picked from whichever member package actually has category data, not strictly the group's representative package — AppCenter isn't in `enrich/index.ts`'s `SOURCE_PRIORITY` at all, so a Snapcraft+AppCenter group's representative would never carry categories on its own otherwise. 2,682 of 228,326 apps in the real merged catalog have a category. Display labels cross-checked against Microsoft Store's own published taxonomy and the original homepage spec's section names (see the card for the full research) — trimmed down deliberately, not a wholesale adoption of either.
- **Rich fields from AppStream**: first slice of "Populate CatalogApp rich fields per source" — `_shared/appstream.ts` extended (the same file the game/category signals already use) to also expose `<project_license>` (`license`), `<developer_name>`/`<developer><name>` (`developer`, real data has both forms — 3,231 of 3,240 real Flathub components use the simpler bare-string `developer_name`, only 5 use the newer translated `<developer>` form), `<description>` (`longDescription`, flattened from its `<p>`/`<ul>`/`<ol>` structure to plain text), `<screenshots>` (`screenshots`, always full URLs already), and a resolved `iconUrl` (`resolveIconUrl`: a `type="remote"` icon's URL directly when present — 100% of real Flathub components, only ~8% of AppCenter's — else `iconFilename` joined against that connector's own repo base, verified live against both). Two real bugs caught fixing this against live data, not just the fixture: `<description>` repeats once per translation exactly like `<name>`/`<summary>` (GIMP has 30 of them) — reading it naively flattens every language's paragraphs together; and `<p>`/`<li>` text can carry nested inline markup (`<em>`, ...) that fast-xml-parser turns into a nested object instead of a plain string (hit on `app.authpass.AuthPass`'s real description) — `extractText` recursively concatenates string leaves to handle it, at the cost of not guaranteeing word order around the inline tag specifically (plain paragraphs, the vast majority, are unaffected). Also fixes a real regression flagged by the card itself: Snapcraft's `normalize.ts` had a full icon URL from its own API and discarded it down to just a filename — now keeps both. Picked per-app the same way as `category` (`enrich/index.ts`'s generalized `pickField`, from whichever member package actually has the data, not strictly the `SOURCE_PRIORITY` representative). All of `CatalogApp`'s fields, the Turso schema, and `app`'s mirrored types/detail-page rendering were already fully wired from earlier "typed now, sourced later" work — this only starts sourcing the values. Verified against the real merged catalog (228,326 apps): ~3,400 have `license`/`developer`/`longDescription`/`screenshots` each (Flathub/AppCenter-only fields), ~5,800 have `iconUrl` (broader, since Snapcraft contributes too) — Firefox and Blender spot-checked with correct real values (MPL-2.0/Mozilla, GPL-3.0/Blender Foundation). `ageRating` deliberately not attempted here despite AppStream's `<content_rating>` being present on all 3,240 real components (707, ~22%, have actual `<content_attribute>` ratings, the rest an empty self-closing marker) — OARS doesn't expose a single "value" directly, computing one needs implementing OARS's own published age-scoring algorithm from the attribute levels, a large enough separate piece of work to deserve its own slice rather than rushing it in here.
- **Catalog filtering**: the curator module's `filter/` drops packages that look like libraries/dev-headers/docs/fonts/language-ecosystem-modules rather than apps/games, two independent signals: name patterns (`looksLikeSupportPackage`) and the upstream `Section`-equivalent field, when the source has one (`looksLikeSupportSection`, `SourcedPackage.section`) — both verified against real cache data before landing. The `^lib` name prefix has real exceptions (LibreOffice, LibreCAD, Libreddit, ...) rescued by exact name via `config/filter-keep.json` rather than by pattern (a `libre*`-prefix allowlist was considered and rejected: 1,208 unique `libre*` names exist, only 25 are real). Debian/Ubuntu's Section signal is deliberately narrow — `libs`/`libdevel`/`oldlibs`/`doc`/`debug`/`introspection`/`gnu-r` only; tempting-looking sections like `python`/`perl`/`golang`/`devel`/`kernel` were checked and rejected, since real standalone tools (black, composer, cliphist, cosign, ...) show up in them too densely to blanket-exclude. Nixpkgs reuses the same `section` slot for its attribute-path namespace prefix (`kdePackages.akregator` -> `kdePackages`) — same discipline applied: verified language/toolchain package sets (R, Haskell, Python, Perl, OCaml, Lua, Ruby, TeX Live, Typst, Qt6, Wine, Godot, PostgreSQL) plus a general `*Plugins`/`*Extensions` suffix pattern (verified safe across ~10 different host-app namespaces), but _not_ a blanket `*Packages` suffix — `kdePackages` and `php83Packages`/`phpPackages` were checked and rejected for the same "real tools mixed in" reason (composer, psalm, akregator, ark). openSUSE reuses the same slot again for its hierarchical `<rpm:group>` value — six exact-match groups (`System/Libraries`, `Documentation/HTML`, `Documentation/Other`, `System/X11/Fonts`, `System/Localization`, `Metapackages`) verified safe (15-60 sampled entries each, one real exception found and allowlisted by name — `seidl`, a monitoring client, not an install-time metapackage); `Development/Libraries/*`/`Development/Languages/*` hit the exact same trap as Debian's devel/python/perl/golang sections (clisp, love, act, typescript, codespell, ... mixed in) and were rejected the same way. Slackware reuses the slot again for its package "series" — only two of its 15 values are safe (`l`/libraries, `f`/FAQs-docs; one real exception, `glade`, allowlisted); Solus reuses it for its dotted `PartOf` grouping (115 distinct values) — seven safe after sampling (`debug`, `programming.library`/`desktop.library`/`multimedia.library`, `programming.docs`, `desktop.theme`, `emul32`; one real exception, `dcraw`, allowlisted), and even `programming.devel` (2,070 packages, 98.6% already `-devel`-suffixed and so already caught by name pattern) was rejected once its un-suffixed 1.4% tail turned up real tools (gcc-13, dpkg, mingw-w64) for zero marginal catch. Effective on Debian (~54.3%), Ubuntu (~48.9%), Fedora (~54.7%), openSUSE (~43.3%), Solus (~67.6%, the second-largest single-source cut), and Nixpkgs (~80.0%, by far the largest — the language-ecosystem long tail dominates nixpkgs even more than Debian); much less so on AUR (~7.4%), Arch official (~17.6%), Alpine (~39.4%), Void (~32.3%), Slackware (~33.0%), and Gentoo (~5.0%, the lowest of any source) — Alpine/Void verified to have no Section-equivalent field at all (Alpine's APKINDEX, Void's index.plist), so filtering there is name-pattern only, same situation as AUR/Arch; Slackware has a real signal but its own packaging convention doesn't split `-dev`/`-doc`/`-static` subpackages out the way Debian/Fedora do, so the name-pattern half of the filter has far less to catch regardless; Gentoo reuses the slot for its top-level category — most categories mix real tools with libraries like everywhere else, but `acct-group`/`acct-user` (900 packages, pure system-account definitions) and `virtual` (134, Portage's own provider-selection abstractions) are unambiguous and excluded; found via a data-quality pass on the merged catalog, not proactively — these were surviving the filter and polluting cross-source name matches (e.g. `acct-group/clock` merging into the real Clock app group, before the curator module's match tier also got a `GENERIC_NAME_BLOCKLIST` fix for exactly that class of bug — see `match/group.ts`). Gentoo otherwise, like Slackware, doesn't split dev-file subpackages out by naming convention. Mint, Pop!_OS, Deepin, and MX Linux all reuse Debian's exact Section vocabulary verbatim (each is a Debian/Ubuntu derivative publishing the identical deb822 format) — no new signal needed for any of them; effective at ~0.9% (Mint), ~50.6% (Deepin), and ~47.2% (MX Linux) — Deepin/MX Linux mix in far more libraries/dev-files/localized-docs than Mint's small, deliberately-curated `main` component does; Pop!_OS not separately measured given its small size (77 entries) after the connector's own name-prefix scoping already does most of the narrowing. A reverse-dependency-graph signal and AUR's self-declared Keywords field were both investigated as a further AUR/Arch-specific improvement and found not viable (see the "Filter is far less effective on AUR/Arch" card for the full research writeup) — the ticket stays open for a genuinely new idea. `config/filter-keep.json` and `filter-exclude.json` (in `src/curator/overrides/`) are the manual escape hatch on either side; see that directory's `README.md` for the "would a user launch this on its own" litmus test used to decide `filter-keep.json` entries.
- **Aggregated ratings**: `CatalogApp.rating` is a count-weighted average across every member package's own `SourcedPackage.rating` (`enrich/index.ts`'s `aggregateRating`) — genuinely combined, not picked from one source, since a game sold on GOG and packaged on Flathub carries two real, independent vote pools that both deserve to count. Two sources feed it. **GNOME's ODRS** (`_shared/odrs.ts`, `odrs.gnome.org/1.0/reviews/api/ratings`) is the community-review backend behind GNOME Software and Flathub's own star ratings — one unauthenticated bulk GET returns all 10,700 rated apps (~2MB, no pagination), joined against Flathub/AppCenter's AppStream ids at fetch time. Real, surprising data-quality find along the way: ODRS never migrated old review submissions onto one canonical id shape — the same app can have separate vote pools under its bare AppStream id (`org.mozilla.Firefox`, the dominant real-data convention — 2,561 of 3,348 real Flathub matches) _and_ the older `.desktop`-suffixed GNOME Software convention (`org.mozilla.Firefox.desktop`, a smaller supplementary pool — 197 real Flathub apps have both, with different vote counts each), plus mixed id casing throughout. `pickOdrsRating` checks both forms case-insensitively and sums whichever exist rather than picking one and silently dropping real votes — an initial exact-case, suffix-only join undercounted badly (204/3,348 Flathub matches, 6.1%) until this was caught by comparing the bulk dump against ODRS's own per-app endpoint live; the fixed join covers 2,571/3,348 (77%) of Flathub and 77/158 (49%) of AppCenter. **GOG** exposes `reviewsRating`/`reviewsCount` directly on its catalog API (0-50 scale, e.g. `39` = 3.9/5 — verified live against real product pages) — games only, no join needed, `reviewsCount: 0` (unreviewed) dropped rather than kept as a fake zero. 3,820 of 230,719 apps in the real merged catalog carry an aggregate rating today. Per-source detail needs no new field: each `SourcedPackage.rating` stays readable on `CatalogApp.packages`, and `app`'s detail page now renders a "Ratings by source" row alongside the aggregate badge whenever more than one source has one.
- **Aggregated trends/popularity**: `CatalogApp.popularity` is the mean of the app's best three sources' own `SourcedPackage.popularity` (each source counted once, at its best package), a missing source counting as 0.5, no evidence either way (`enrich/index.ts`'s `aggregatePopularity`). A plain mean of every scored package let an app scored by one source alone (the AUR's top percentiles saturate near 1) outrank Firefox, pulled down by Debian's little-installed non-ESR package; now one source lifts an app to 0.83 at most, and the top goes to apps popular in several places. Each source's own score is normalized to 0-1 _within that source's own distribution_ before reaching here, since the raw signals are on completely incompatible scales otherwise. **AUR** reuses `Popularity`, a field already present in the bulk metadata dump `pacman-aur/fetch.ts` already downloads (no extra request) — a decayed usage-frequency float ranked into a percentile score across all real entries (`rankPopularity` in that connector's `fetch.ts`); only the 26,583 of 117,747 real packages (23%) with any real votes get a score, the rest (never installed via a Popularity-reporting AUR helper) are left unscored rather than assigned a fake bottom value. **Flathub** exposes its own "Popular" collection — the identical ranked list its own frontend renders (`flathub.org/api/v2/collection/popular`, live, unauthenticated, one request, no per-app calls) — its top 250 apps get a score by list position, everything outside the list gets none. 24,752 of 230,733 apps in the real merged catalog carry a popularity score today (`Sober`, `yay`, `paru`, `visual-studio-code-bin` topping real live data — all genuinely popular real-world tools, not noise). Powers the homepage's "Apps & games trends" section (`app`'s `getTrendingApps`, `ORDER BY popularity DESC LIMIT 60`) — previously a placeholder reusing the plain alphabetical listing with an explicit "ranking criteria still TBD" note. **Homebrew** ranks formulae by their 30-day install-on-request count (`formulae.brew.sh/api/analytics/install-on-request/homebrew-core/30d.json`, one request): installs a user asked for, not dependencies. Homebrew doesn't split it by OS, so it is mostly macOS usage, a weaker Linux signal than pkgstats or popcon; it counts as one source among the best three like the others. Casks have no score (the cask analytics weren't fetched, to keep one analytics request). **GitHub stars** ([35]) score the app rather than a package: the stars of its GitHub repository, as a percentile among the 47,629 published apps given some, count as one more source among the best three. GitHub Releases' own packages carry no score of their own, so a repository's stars count once.
- **Software suites**: `CatalogApp.suite` links a bundled "main" app to its separately-installable "component" apps — e.g. LibreOffice's single Flathub flatpak (which the match tiers already fold Debian/Ubuntu/Fedora's own bare `libreoffice` metapackage into, via exact normalized-name matching) alongside `libreoffice-writer`/`-calc`/`-impress`/`-draw`/`-base`, each independently installable on Debian/Ubuntu/Fedora. Deliberately not auto-detected — a small hand-curated list (`config/enrich-suites.json`, same "manual, not heuristic" discipline as `GENERIC_NAME_BLOCKLIST`), joined against the already-built `CatalogApp[]` array by `enrich/suite.ts`'s `applySuites`. Two real suites today: LibreOffice (5 components) and Calligra (5 components — Words/Sheets/Stage/Plan/Karbon; deliberately narrower than every real `calligra`-named package, since Void Linux fragments it into many packaging artifacts — 32-bit variants, `-devtools`, `-handbook`, `-libs`, `-plugins`, `-data` subpackages — that fail `filter-keep.json`'s "would a user launch this on its own" litmus test). Doesn't record which sources are "bundled" vs. "component-only" as a separate field — each app's own `packages` array already answers that directly, so the existing install-CTA logic in `app` needs zero changes to correctly show only the sources a given component (or the bundle) actually has. Caught a real false-merge while shipping the manual AppImage seed source alongside this: `appimage-manual`'s official pCloud Drive entry and AUR's unrelated `pcloud-drive` ("Electron edition", a third-party reimplementation) both normalize to the same name and merged via Tier 2 — fixed via a `match-deny.json` entry, same mechanism as this session's earlier Calculator/Weather false-merge fixes.
- **Fedora/Ubuntu release freshness**: both `fetch.ts`s used to hardcode a release constant (`RELEASE = "44"`, `SUITE = "resolute"`) that would silently go stale every ~6 months as new distro versions shipped — unlike Debian's `dists/stable/` alias, which always resolves server-side to whatever the current release actually is with no code change needed. Neither Fedora nor Ubuntu has an equivalent URL-path alias (checked: `releases/stable/` 404s on Fedora's mirror; Ubuntu's archive only ever uses codenames), but both have a live API that serves the same purpose. Fedora: Bodhi's `/releases/` endpoint marks the currently-supported releases (not EPEL/ELN, which share the same endpoint) `state: "current"` — typically two at once during the post-release overlap window, so `_shared/fedora-release.ts`'s `resolveCurrentFedoraRelease` takes the higher version number, matching what a fresh install gets — shared with `rpm-rpmfusion`, an addon repo tracking the same release number, rather than duplicated. Ubuntu: Launchpad's `/ubuntu/series` endpoint marks exactly one series `status: "Current Stable Release"` at a time (LTS releases stay `"Supported"` long after they stop being current, so that status alone isn't enough) — `deb-ubuntu/fetch.ts`'s `resolveCurrentSuite` reads it directly. Both resolved live at the start of every fetch now, verified against real data (2026-08-17: Fedora 44, Ubuntu resolute/26.04 — both matching the values that used to be hardcoded).
- **Desktop-shell extensions excluded**: `looksLikeSupportPackage` in `filter/rules.ts` now also treats GNOME Shell extensions, KWin effects/styles/decorations, Plasma applets/plasmoids, and COSMIC panel applets as noise — same "needs a host to do anything" reasoning as a library, decided 2026-08-20 rather than building a dedicated "Extensions" section. Verified live before committing to each pattern: `gnome-shell-extension-` is real and large (422 AUR, 1,378 Nixpkgs, 48 Fedora, 41 Debian, among others) — two real standalone tools happen to share the prefix without being extensions themselves (`gnome-shell-extension-manager`, a GTK app; `-installer`, a bash script), rescued via `config/filter-keep.json`. `kwin-effects?-`/`kwin-style-`/`kwin-decoration-` deliberately don't match bare `kwin`/`kwin-x11`/`kwindowsystem` — the compositor and its library, a different category not in scope here. Plasma widget naming shows up as both a prefix (`plasma6-applets-kara`) and a suffix (`kalgebra-plasmoid`, `kclock-plasma-applet`) depending on packager, so the pattern covers both. COSMIC is scoped to `cosmic-ext-applet-` specifically, not the broader `cosmic-ext-` prefix — verified live that the wider prefix also covers real standalone third-party COSMIC apps (`cosmic-ext-calculator`, `cosmic-ext-tweaks`, `cosmic-ext-control-center`, ...), not just panel applets.
- **Kernel modules and SDK libraries excluded**: two more `looksLikeSupportPackage` patterns, decided 2026-08-23. DKMS packages (`nvidia-580xx-dkms`, `acpi-call-dkms`, Ubuntu's own `nvidia-dkms-535-open`, ...) need `insmod`/the kernel as a host, never launched on their own — verified 484+ in AUR alone, no exceptions found; the pattern can't be a strict suffix match since real driver variants tag a version/suffix after `dkms` rather than ending there (`nvidia-340xx-dkms-macbook`). "SDK"-shaped names are overwhelmingly per-service API client libraries or build kits, not launchable tools: `aws-sdk-cpp-<service>` alone is 400+ packages (one per AWS service) across sources, `aliyun-python-sdk` is 490 in Nixpkgs alone, plus `azure-sdk`, `py3-sentry-sdk`/`-slack-sdk`/`-splunk-sdk`, and Snapcraft's KDE/Qt "content snap" SDKs (`kf5-core22-sdk`, ...) — real exceptions are genuine CLI toolchains and are rescued by exact name via `config/filter-keep.json`: `dotnet-sdk` (`dotnet build`/`dotnet run`, across its several per-distro naming schemes — bare, `dotnetN-sdk`, `dotnet-sdk-N.0`), `wasi-sdk` (a clang-based WASI toolchain), `google-cloud-sdk` (the `gcloud` CLI), and bare `android-sdk` (`sdkmanager`) but deliberately not its per-component sub-packages (`android-sdk-build-tools-*`, `-platform-tools`, `-cmake-*`), which are libraries, not the tool itself. Real impact of both patterns together: 230,332 → 228,775 apps.
- **AUR build-variant dedup**: `match/group.ts`'s Tier 2 (exact normalized-name match) now strips AUR's `-git`/`-svn`/`-hg`/`-bzr`/`-cvs`/`-bin` packaging convention before keying — AUR's own submission guidelines reserve those suffixes for an alternate build of the exact same software as the unsuffixed package, not a different project, so treating them as permanent separate apps was a real bug, not a matching gap needing a scored/fuzzy tier. `-git`/`-svn`/`-hg`/`-bzr`/`-cvs` mark a rolling-release snapshot build (`0xtools`/`0xtools-git`, a real user-reported example); `-bin` marks a prebuilt-binary build instead of building from source (4,392 real pairs, e.g. `zen-browser`/`zen-browser-bin` — also user-reported). AUR-only: no equivalent convention verified elsewhere. `pacman-aur/normalize.ts` now also reads the stripped suffix into `SourcedPackage.channel` (its first real populated value — previously typed but unused by any connector), and `app`'s detail page labels a channel-carrying package as e.g. "AUR (git build)" instead of a bare, indistinguishable "AUR" duplicate, and no longer silently prefers a dev build over its official twin in "automatic" install mode. Real impact of `-git`/etc alone: 228,775 → 214,593 apps (spot-checked live for false merges — dupeguru/dupeguru-git, mininet/mininet-git, ulauncher/ulauncher-git, ... all correct pairs); adding `-bin`: 214,593 → 208,288.
- **Zen Browser: a false merge and a false split, found investigating one user report**: Flathub's `app.zen_browser.zen` (display name "Zen"), Snapcraft's `zen-browser-snap`, and AUR's `zen-browser`/`zen-browser-bin`/`zen-browser-git` were four separate apps. Two independent bugs, not one: (1) the `-bin` gap above meant `zen-browser-bin` never joined `zen-browser`/`zen-browser-snap`; (2) Flathub's short "Zen" was instead merging with an unrelated AUR package literally named `zen` ("Reduce your stress with the C language...", nothing to do with the browser) via the exact-name collision `GENERIC_NAME_BLOCKLIST` exists for — now blocklisted, same as `calculator`/`weather`/etc. With `zen` correctly split off, Flathub's real appId and AUR's `zen-browser` family no longer share any name-pattern bridge (a short display name vs. a longer technical one, not a suffix convention), so `config/match-force.json` (Tier 0, empty until now) forces that one specific union instead. Also added `config/enrich-suites.json`'s third entry: seven `zen-browser-<extension>` AUR packages (Bitwarden, Dark Reader, SingleFile, SponsorBlock, uBlock Origin, URL to Desktop, Violentmonkey) are real Zen-specific browser extensions, not standalone apps — same shape as LibreOffice/Calligra, per the user's own suggestion, rather than filter/rules.ts noise (a user might legitimately search for one by name and should land on the real Zen Browser app). `zen-browser-twilight-bin` deliberately left out of the suite — Twilight is a distinctly branded separate release channel (Zen's nightly/beta), not an extension.
- **Source-specific noise conventions**: three more patterns, each verified to mean something different (and non-noise) on other sources before scoping it to the one source where it's actually reliable — a new `looksLikeSourceSpecificNoise(source, name)`, since `looksLikeSupportPackage` is deliberately name-only. Debian-family (`deb-debian`/`deb-ubuntu`/`deb-mint`/`deb-popos`/`deb-deepin`/`deb-mxlinux`) `-source` suffix ships actual source code (kernel-module sources, compiler sources, library archives) — 58 real matches on Debian alone, one exception (`apt-show-source`, a real CLI tool, rescued via `config/filter-keep.json`); checked AUR/Nixpkgs/openSUSE/Fedora too and the same suffix means something else there (real OBS Studio input-source plugins, a real AUR build-variant of a real app), so it's deliberately not source-agnostic. Snapcraft-only `-gadget` suffix is Ubuntu Core's own term for a board's boot-configuration snap (bootloader, device tree, partition layout) — all 6 real matches were board-support packages; checked AUR/Nixpkgs too and found a real exception there (`kubectl-gadget`, a real Kubernetes CLI tool), so also not source-agnostic. AUR-only `android-<arch>-` prefix (verified arches: `aarch64`/`armv7a`/`riscv64`/`x86`/`x86-64`) catches cross-compiled libraries built _for_ Android as a target, not apps — a blanket `android-` prefix was checked and rejected (`android-emulator`/`android-apktool`/`android-file-transfer` are real standalone tools sharing it). 206,806 apps after this pass (208,288 before).
- **App-store/package-manager frontend classification**: `CatalogApp.appStoreFrontend` (new) tags apps whose whole purpose is browsing/installing other software — GNOME Software, KDE Discover, Synaptic, bauh, octopi, pamac, mintinstall, dnfdragora, gnome-packagekit — so they don't get buried under a generic category. Checked a name/description pattern first, per the originating card's own caution, and it genuinely isn't viable: real examples describe themselves too differently for any common phrase to match ("find and install new apps", "managing your applications", "resources management", "Pacman frontend", ...), and generic names collide with unrelated packages (`discover` also matches `haskell-hspec-discover`, `synaptic` as a broad substring matches touchpad drivers). Shipped as a hand-curated exact `{source, name}` list instead (`config/enrich-app-store-tags.json`, `enrich/app-store-frontend.ts`), same discipline as `enrich-suites.json`. 9 real apps tagged on the current catalog, verified live against each entry's actual description before adding it.
