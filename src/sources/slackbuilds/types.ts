import type { FetchMetadata } from "../_shared/metadata";

/**
 * One build script of SlackBuilds.org, read from the `.info` and
 * `slack-desc` files next to it. Maintainers' names and emails, the README
 * and the script itself are left out on purpose (config/source-terms.json).
 */
export interface SlackBuildsCacheEntry {
  /** The script's name (`PRGNAM`), unique across categories: what `sbopkg -i` and `sboinstall` take. */
  name: string;
  /** The directory the script is filed under (`games`, `libraries`, `python`, ...) — see `SourcedPackage.section`. */
  category: string;
  version: string;
  /** What `slack-desc`'s first line says between parentheses. */
  summary: string;
  homepage?: string;
  /** Whether a `.desktop` file ships next to the script: the package installs a menu entry. Only ever `true`. */
  hasDesktopFile?: true;
  /** `Categories=` of those `.desktop` files, freedesktop.org menu spec values. */
  desktopCategories?: string[];
}

export interface SlackBuildsFetchMetadata extends FetchMetadata {
  /** The mirror's commit the entries were read from. */
  commit: string;
  /** Scripts left out because their `.info` says they don't build on x86_64. */
  unsupported: number;
}
