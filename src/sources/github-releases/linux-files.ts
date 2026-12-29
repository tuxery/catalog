/** The formats a Linux user can install straight from a Release page. */
export type LinuxFile = "appimage" | "flatpak" | "deb" | "rpm";

const EXTENSIONS: readonly [RegExp, LinuxFile][] = [
  [/\.appimage$/i, "appimage"],
  [/\.flatpak$/i, "flatpak"],
  [/\.deb$/i, "deb"],
  [/(?<!\.src)\.rpm$/i, "rpm"],
];

// Jailbroken iPhones and Termux (Android) use `.deb` too: their files say
// so in the architecture (`_iphoneos-arm64.deb`) or the scheme.
const NOT_LINUX = /iphoneos|rootless|roothide|(?<![a-z])ios(?![a-z])|termux|android/i;

// ...or only the repository's topics do (UTM's `UTM.deb`).
const JAILBREAK_TOPICS = new Set(["jailbreak", "theos", "trollstore", "tweak", "cydia"]);

/**
 * The Linux formats among a release's file names, in `EXTENSIONS` order.
 * `topics` are the repository's: a lone `.deb` under a jailbreak topic is
 * for iPhones. Pure.
 */
export function linuxFiles(names: readonly string[], topics: readonly string[] = []): LinuxFile[] {
  const usable = names.filter((name) => !NOT_LINUX.test(name));
  const files = EXTENSIONS.filter(([extension]) => usable.some((name) => extension.test(name))).map(
    ([, file]) => file,
  );
  const debOnly = files.length === 1 && files[0] === "deb";
  return debOnly && topics.some((topic) => JAILBREAK_TOPICS.has(topic)) ? [] : files;
}

// `Ventoy_AppImage`, `OBS-Studio-AppImage`, `xemu-AppImage-Enhanced`,
// `MasterPDFEditor_AppImage_4`.
const REPACK_NAME = /.[-_.]app-?images?(?:[-_.](?:enhanced|\d+))?$/i;
// "Unofficial AppImage of mpv", "AppImage builds for Discord", "Ventoy in AppImage"
// (short ones only: an app of its own can be "distributed as an AppImage").
const REPACK_DESCRIPTION =
  /^(?:the )?(?:unofficial )?app-?images?(?: (?:builds?|versions?|packages?))? (?:of|for|do)\b|^.{1,40}\b(?:in|as) (?:an? )?\.?app-?images?(?: format)?\W*$/i;

/**
 * Whether a repository only repackages someone else's app as an AppImage:
 * it would stand next to the app itself as a second card, published by
 * someone who isn't its developer. Pure.
 */
export function isAppImageRepack(name: string, description: string): boolean {
  return REPACK_NAME.test(name) || REPACK_DESCRIPTION.test(description.trim());
}
