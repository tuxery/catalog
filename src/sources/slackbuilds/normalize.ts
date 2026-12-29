import type { SourcedPackage } from "../types";
import type { SlackBuildsCacheEntry } from "./types";

// Menu categories a tool for games carries next to `Game`: emulators,
// launchers, editors.
const TOOL_CATEGORIES = new Set(["Emulator", "Utility"]);

// How SlackBuilds.org names another build of a script it also has (measured
// 2026-12-29: 76 `-bin`, 22 `-legacy`, 16 `-opt`, one `-nightly`): the
// project's own binaries, an older line kept for old systems, a newer
// version than Slackware's own installed under /opt. `match/group.ts`
// folds them into the plain name.
export const BUILD_SUFFIX = /-(bin|nightly|opt|legacy)\d*$/i;

/** The product-family fields a script's name declares through `BUILD_SUFFIX`. Pure. */
function buildAxes(
  name: string,
): Pick<SourcedPackage, "track" | "risk" | "flavors" | "provenance"> {
  const suffix = name.match(BUILD_SUFFIX)?.[1]?.toLowerCase();
  if (suffix === "legacy") return { track: "legacy" };
  if (suffix === "nightly") return { risk: "nightly" };
  if (suffix === "bin") return { flavors: ["bin"], provenance: "community-repack" };
  return suffix ? { flavors: [suffix] } : {};
}

export function normalize(entries: SlackBuildsCacheEntry[]): SourcedPackage[] {
  return entries.map((entry) => {
    // Written by each script's packager, often loosely (a video downloader
    // under `Network`), so they aren't `categories`, which outrank the LLM's
    // verdict: 141 apps already listed would have changed category. `Game`
    // is reliable enough to be game evidence.
    const menu = entry.desktopCategories ?? [];
    const isGame = menu.includes("Game") && !menu.some((value) => TOOL_CATEGORIES.has(value));
    return {
      source: "slackbuilds",
      name: entry.name,
      description: entry.summary,
      version: entry.version,
      // Unique across the repository's categories, and what the install
      // tools take (`sbopkg -i <name>`, `sboinstall <name>`).
      appId: entry.name,
      ...buildAxes(entry.name),
      homepage: entry.homepage,
      // Prefixed: a bare "python" or "games" would read as Debian's
      // Section of the same name in the curator's rules.
      section: `slackbuilds/${entry.category}`,
      hasDesktopFile: entry.hasDesktopFile,
      hasGameCategory: isGame || undefined,
    };
  });
}
