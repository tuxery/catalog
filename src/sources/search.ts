import { WITHHELD_SOURCES } from "./_shared/cache-path";
import { withDefaultProvenance } from "./_shared/provenance";
import { searchAlpine } from "./apk-alpine";
import { searchAppCenter } from "./flatpak-appcenter";
import { searchAppImage } from "./appimage";
import { searchManualAppImages } from "./appimage-manual";
import { searchAppImageHub } from "./appimagehub";
import { searchArch } from "./pacman-arch";
import { searchArchAppstream } from "./pacman-arch-appstream";
import { searchAur } from "./pacman-aur";
import { searchDebian } from "./deb-debian";
import { searchDebianAppstream } from "./deb-debian-appstream";
import { searchUbuntuAppstream } from "./deb-ubuntu-appstream";
import { searchDeepin } from "./deb-deepin";
import { searchFedora } from "./rpm-fedora";
import { searchFlathub } from "./flatpak-flathub";
import { searchGentoo } from "./ebuild-gentoo";
import { searchGithubReleases } from "./github-releases";
import { searchGog } from "./gog";
import { searchGuix } from "./guix";
import { searchHomebrew } from "./brew-homebrew";
import { searchLutris } from "./lutris";
import { searchMint } from "./deb-mint";
import { searchVendorRepos } from "./vendor-repos";
import { searchMxLinux } from "./deb-mxlinux";
import { searchNixpkgs } from "./nix-nixpkgs";
import { searchOpenSuse } from "./rpm-opensuse";
import { searchOpenSuseAppstream } from "./rpm-opensuse-appstream";
import { searchFedoraAppstream } from "./rpm-fedora-appstream";
import { searchRpmFusion } from "./rpm-rpmfusion";
import { searchPopOs } from "./deb-popos";
import { searchSlackBuilds } from "./slackbuilds";
import { searchSlackware } from "./slackware";
import { searchSnapcraft } from "./snap-snapcraft";
import { searchSolus } from "./eopkg-solus";
import { searchTuxery } from "./tuxery";
import type { SourcedPackage } from "./types";
import { searchUbuntu } from "./deb-ubuntu";
import { searchVoid } from "./xbps-void";

/**
 * Queries every known source in parallel and returns the combined,
 * un-deduplicated results — pass this to the curator module's
 * `filterPackages` then `groupPackages` to get a catalog of unified apps.
 * A withheld source's packages (`WITHHELD_SOURCES`) are left out.
 */
export async function searchAllSources(query: string): Promise<SourcedPackage[]> {
  const results = await Promise.all([
    searchFlathub(query),
    searchAppCenter(query),
    searchSnapcraft(query),
    searchAppImage(query),
    searchManualAppImages(query),
    searchAppImageHub(query),
    searchAur(query),
    searchDebian(query),
    searchUbuntu(query),
    searchFedora(query),
    searchArch(query),
    searchArchAppstream(query),
    searchNixpkgs(query),
    searchOpenSuse(query),
    searchOpenSuseAppstream(query),
    searchFedoraAppstream(query),
    searchRpmFusion(query),
    searchAlpine(query),
    searchVoid(query),
    searchSlackware(query),
    searchSolus(query),
    searchGentoo(query),
    searchMint(query),
    searchVendorRepos(query),
    searchPopOs(query),
    searchDeepin(query),
    searchMxLinux(query),
    searchDebianAppstream(query),
    searchUbuntuAppstream(query),
    searchGog(query),
    searchLutris(query),
    searchGithubReleases(query),
    // After every Linux-native source: a group without a Snap or Flatpak
    // package takes its id and its display name from its first member.
    searchHomebrew(query),
    // Added last (2026-12-29), so a group they join keeps the id it had.
    searchSlackBuilds(query),
    searchGuix(query),
    // Last: a publisher page joins a group the others formed, it never starts one of theirs.
    searchTuxery(query),
  ]);

  return results
    .flat()
    .filter((pkg) => !WITHHELD_SOURCES.has(pkg.source))
    .map(withDefaultProvenance);
}
