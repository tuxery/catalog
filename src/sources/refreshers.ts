import { fetchAlpine } from "./apk-alpine/fetch";
import { fetchAppCenter } from "./flatpak-appcenter/fetch";
import { fetchAppImage } from "./appimage/fetch";
import { fetchManualAppImages } from "./appimage-manual/fetch";
import { fetchAppImageHub } from "./appimagehub/fetch";
import { fetchArch } from "./pacman-arch/fetch";
import { fetchArchAppstream } from "./pacman-arch-appstream/fetch";
import { fetchAur } from "./pacman-aur/fetch";
import { fetchDebian } from "./deb-debian/fetch";
import { fetchDebianAppstream } from "./deb-debian-appstream/fetch";
import { fetchDeepin } from "./deb-deepin/fetch";
import { fetchFedora } from "./rpm-fedora/fetch";
import { fetchFlathub } from "./flatpak-flathub/fetch";
import { fetchGentoo } from "./ebuild-gentoo/fetch";
import { fetchGithubReleases } from "./github-releases/fetch";
import { fetchGithubStars } from "./github-stars/fetch";
import { fetchGuix } from "./guix/fetch";
import { fetchHomebrew } from "./brew-homebrew/fetch";
import { fetchLutris } from "./lutris/fetch";
import { fetchMint } from "./deb-mint/fetch";
import { fetchMxLinux } from "./deb-mxlinux/fetch";
import { fetchNixpkgs } from "./nix-nixpkgs/fetch";
import { fetchOpenSuse } from "./rpm-opensuse/fetch";
import { fetchOpenSuseAppstream } from "./rpm-opensuse-appstream/fetch";
import { fetchFedoraAppstream } from "./rpm-fedora-appstream/fetch";
import { fetchRpmFusion } from "./rpm-rpmfusion/fetch";
import { fetchPopOs } from "./deb-popos/fetch";
import { fetchSlackBuilds } from "./slackbuilds/fetch";
import { fetchSlackware } from "./slackware/fetch";
import { fetchSnapcraft } from "./snap-snapcraft/fetch";
import { fetchSolus } from "./eopkg-solus/fetch";
import { fetchUbuntu } from "./deb-ubuntu/fetch";
import { fetchUbuntuAppstream } from "./deb-ubuntu-appstream/fetch";
import { fetchVendorRepos } from "./vendor-repos/fetch";
import { fetchVaur } from "./vaur/fetch";
import { fetchVoid } from "./xbps-void/fetch";
import { fetchWikidata } from "./wikidata/fetch";
import { readNdjson } from "./_shared/ndjson";

/**
 * A refresher for a source whose fetch is paused: it calls nothing, keeps
 * the cache as it is and says why in the refresh log. The source's own
 * `fetch.ts` stays, for when it resumes.
 */
function paused(source: string, reason: string): (cachePath: string) => Promise<number> {
  return async (cachePath) => {
    console.log(`${source}: fetch paused, cache kept. ${reason}`);
    return readNdjson(cachePath).length;
  };
}

/**
 * Every source's cache refresher, by source id: the single list the
 * `refresh` CLI, `pnpm reset-caches` and the scheduled workflow all derive
 * from (the workflow via `refresh.ts --list`), so a new source can't be
 * refreshed by one and silently skipped by another — which is how both
 * AppStream caches (Fedora, Arch) went 29 days stale.
 */
export const REFRESHERS: Record<string, (cachePath: string) => Promise<number>> = {
  "flatpak-flathub": fetchFlathub,
  "flatpak-appcenter": fetchAppCenter,
  "snap-snapcraft": fetchSnapcraft,
  appimage: fetchAppImage,
  "appimage-manual": fetchManualAppImages,
  appimagehub: fetchAppImageHub,
  "pacman-aur": fetchAur,
  // Not a package source: VAUR's security reviews of AUR recipes, which
  // `pacman-aur` attaches to its packages by name.
  vaur: fetchVaur,
  "deb-debian": fetchDebian,
  "deb-ubuntu": fetchUbuntu,
  "rpm-fedora": fetchFedora,
  "pacman-arch": fetchArch,
  "pacman-arch-appstream": fetchArchAppstream,
  "nix-nixpkgs": fetchNixpkgs,
  "rpm-opensuse": fetchOpenSuse,
  "rpm-opensuse-appstream": fetchOpenSuseAppstream,
  "rpm-fedora-appstream": fetchFedoraAppstream,
  "rpm-rpmfusion": fetchRpmFusion,
  "apk-alpine": fetchAlpine,
  "xbps-void": fetchVoid,
  slackware: fetchSlackware,
  slackbuilds: fetchSlackBuilds,
  guix: fetchGuix,
  "eopkg-solus": fetchSolus,
  "ebuild-gentoo": fetchGentoo,
  "deb-mint": fetchMint,
  "deb-popos": fetchPopOs,
  "deb-deepin": fetchDeepin,
  "deb-mxlinux": fetchMxLinux,
  "deb-debian-appstream": fetchDebianAppstream,
  "deb-ubuntu-appstream": fetchUbuntuAppstream,
  // GOG's User Agreement (9 March 2026, §11.1(e)) forbids "extraction tools
  // ... that collect information about GOG services": paused, and its
  // packages withheld from the dataset (`WITHHELD_SOURCES`), until GOG
  // answers. Not resumable as is: `./gog/fetch` asks api.gog.com for about
  // 1,400 products, 8 at a time, where GOG's affiliate page allows 200
  // requests an hour per IP and we told GOG we'd stay under that, for new
  // games only. Pace it first.
  gog: paused(
    "gog",
    "GOG's User Agreement §11.1(e) forbids extraction tools; paused 2026-11-10 until GOG answers.",
  ),
  lutris: fetchLutris,
  "github-releases": fetchGithubReleases,
  "vendor-repos": fetchVendorRepos,
  "brew-homebrew": fetchHomebrew,
  // Not a package source: the identity links `pnpm wikidata-suggest` reads.
  wikidata: fetchWikidata,
  // Last: it reads every other source's cache for the GitHub repositories
  // their packages point to, so it sees this run's fresh ones (the
  // workflow refreshes in this order, see `refresh.ts --list`).
  "github-stars": fetchGithubStars,
};
