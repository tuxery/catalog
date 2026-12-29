import { flattenHtmlDescription } from "../_shared/dep11";
import { nameAxes } from "../_shared/name-axes";
import type { SourcedPackage } from "../types";
import type { AppImageCacheEntry } from "./types";

// AppImage names are display names with `_` or spaces between words
// (`Thunderbird_Beta`, `Firefox_ESR`, `OpenComic_Nightly`): read their
// trailing risk words like an AUR name's, plus the two track words.
const TRACK_WORDS = new Set(["esr", "lts"]);

/** The track and risk an AppImage's display name ends with. Pure. */
export function appImageAxes(name: string): Pick<SourcedPackage, "track" | "risk"> {
  const dashed = name.toLowerCase().replaceAll(/[\s_]+/g, "-");
  const last = dashed.split("-").at(-1) ?? "";
  if (dashed.includes("-") && TRACK_WORDS.has(last)) return { track: last };
  const { risk } = nameAxes(dashed);
  return risk ? { risk } : {};
}

/** Past this, a first paragraph is cut to its first sentence to serve as the one-line summary. */
const MAX_SUMMARY_LENGTH = 200;

/**
 * About one feed entry in ten carries its AppStream description, as
 * `<p>`/`<ul>` markup, instead of a one-line text: split it into a summary
 * (its first paragraph) and, when it says more, the long description. Pure.
 */
export function splitDescription(
  description: string,
): Pick<SourcedPackage, "description" | "longDescription"> {
  if (!/<(?:p|ul|ol)\b/i.test(description)) return { description };
  // The markup is wrapped at the author's line length: only tags break lines.
  const text = flattenHtmlDescription(description.replaceAll(/\s+/g, " "));
  const paragraph = (text.split("\n\n")[0] ?? "").replaceAll("\n", " ");
  const summary =
    paragraph.length > MAX_SUMMARY_LENGTH
      ? (/^.{20,}?[.!?](?=\s)/.exec(paragraph)?.[0] ?? paragraph)
      : paragraph;
  return text === summary
    ? { description: summary }
    : { description: summary, longDescription: text };
}

export function normalize(entries: AppImageCacheEntry[]): SourcedPackage[] {
  return entries.map((entry) => ({
    source: "appimage",
    name: entry.name,
    ...splitDescription(entry.description),
    version: entry.version ?? "unknown",
    appId: entry.repo,
    ...appImageAxes(entry.name),
    iconFilename: entry.iconFilename,
    iconUrl: entry.iconUrl,
    screenshots: entry.screenshots,
    license: entry.license,
    developer: entry.developer,
    links: entry.links,
    homepage: entry.homepage,
  }));
}
