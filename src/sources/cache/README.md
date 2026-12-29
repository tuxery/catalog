# Source cache

Git-committed NDJSON snapshots of each upstream source's raw data — one
file per source (`appimage.ndjson`, `xbps-void.ndjson`, `deb-debian.ndjson`,
...), one JSON object per line, typed in that source's own
`../src/<source>/types.ts` (deliberately not a shared schema, since
upstream shapes differ).

Read by each source's `index.ts` by default (offline, no network — see the
root `AGENTS.md`'s "Source cache" section). Written by that source's
`fetch.ts`, once implemented, on a schedule rather than on every push.

Sources whose data must not be redistributed (`RESTRICTED_SOURCES`:
AppImageHub, Flathub, GOG, Snap) are not here but in the private
tuxery/source-cache repository.

## Licenses

Each file keeps its source's own terms; the AGPL that covers this
repository's code doesn't cover them. `../../../config/source-terms.json`
records what is known for every source. The sources whose license asks for
its notice to travel with copies:

| File                                          | License                                                                                 | Notice                                                                                                                                                                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `appimage.ndjson`                             | MIT, from AppImage/appimage.github.io                                                   | [LICENSES/appimage.MIT.txt](LICENSES/appimage.MIT.txt)                                                                                                                                                                         |
| `nix-nixpkgs.ndjson`                          | MIT, from NixOS/nixpkgs                                                                 | [LICENSES/nix-nixpkgs.MIT.txt](LICENSES/nix-nixpkgs.MIT.txt)                                                                                                                                                                   |
| `xbps-void.ndjson`                            | BSD-2-Clause style, from void-linux/void-packages                                       | [LICENSES/xbps-void.BSD-2-Clause.txt](LICENSES/xbps-void.BSD-2-Clause.txt)                                                                                                                                                     |
| `ebuild-gentoo.ndjson`                        | GPL-2.0, from the Gentoo ebuild repository (Copyright Gentoo Authors)                   | [LICENSES/GPL-2.0.txt](LICENSES/GPL-2.0.txt)                                                                                                                                                                                   |
| `brew-homebrew.ndjson`                        | BSD-2-Clause, from Homebrew/homebrew-core (formulae) and Homebrew/homebrew-cask (casks) | [LICENSES/brew-homebrew.homebrew-core.BSD-2-Clause.txt](LICENSES/brew-homebrew.homebrew-core.BSD-2-Clause.txt), [LICENSES/brew-homebrew.homebrew-cask.BSD-2-Clause.txt](LICENSES/brew-homebrew.homebrew-cask.BSD-2-Clause.txt) |
| `eopkg-solus.ndjson`                          | GPL-2.0 or MPL-2.0 depending on the recipe, from getsolus/packages                      | [LICENSES/GPL-2.0.txt](LICENSES/GPL-2.0.txt), [LICENSES/MPL-2.0.txt](LICENSES/MPL-2.0.txt)                                                                                                                                     |
| `pacman-aur.ndjson`                           | GPL-3.0 where a recipe names no license, from the AUR's contributors                    | [LICENSES/GPL-3.0.txt](LICENSES/GPL-3.0.txt)                                                                                                                                                                                   |
| `guix.ndjson`                                 | GPL-3.0-or-later, from GNU Guix's package definitions                                   | [LICENSES/GPL-3.0.txt](LICENSES/GPL-3.0.txt)                                                                                                                                                                                   |
| `pacman-arch.ndjson`, `popularity` field only | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)                         | Derived from [pkgstats.archlinux.de](https://pkgstats.archlinux.de/): its user counts turned into a percentile. This field is shared under the same license.                                                                   |
