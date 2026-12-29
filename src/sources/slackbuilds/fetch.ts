import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { writeMetadata } from "../_shared/metadata";
import { writeNdjson } from "../_shared/ndjson";
import { withSparseClone } from "../_shared/sparse-clone";
import type { SlackBuildsCacheEntry, SlackBuildsFetchMetadata } from "./types";

// The project's own GitHub mirror, never slackbuilds.org itself: its
// robots.txt disallows /slackbuilds/. The default branch is the repository
// for the current Slackware release (15.0). One clone, no API.
const REPOSITORY_URL = "https://github.com/SlackBuildsOrg/slackbuilds.git";
const SPARSE_PATTERNS = ["/*/*/*.info", "/*/*/slack-desc", "/*/*/*.desktop"];
// Far below the 8,784 scripts of 2026-12-29: fewer means a broken clone or
// a moved layout, and the previous cache is better kept.
const MIN_ENTRIES = 5_000;
/** What `DOWNLOAD_x86_64` holds when the software doesn't build there. */
const UNSUPPORTED = "UNSUPPORTED";

/** One `KEY="value"` of an `.info` file; a value may span lines with a trailing backslash. */
function infoValue(info: string, key: string): string {
  const value = info.match(new RegExp(`^${key}="([^"]*)"`, "m"))?.[1] ?? "";
  return value.replaceAll(/\\?\r?\n/g, " ").trim();
}

/**
 * The one-line description of a `slack-desc`: its first line is always
 * `<name>: <name> (<short description>)`, and the part between the
 * parentheses is what a person reads. Pure — no I/O.
 */
export function parseSummary(name: string, slackDesc: string): string {
  const first =
    slackDesc
      .split(/\r?\n/)
      .filter((line) => line.startsWith(`${name}:`))
      .map((line) => line.slice(name.length + 1).trim())
      .find((line) => line.length > 0) ?? "";
  return first.match(/^\S+\s*\((.+)\)\.?$/)?.[1]?.trim() ?? first;
}

/** The `Categories=` values of `.desktop` files, without duplicates. Pure — no I/O. */
export function parseDesktopCategories(desktopFiles: string[]): string[] {
  const values = desktopFiles.flatMap((text) =>
    [...text.matchAll(/^Categories\s*=(.*)$/gm)].flatMap((match) => (match[1] ?? "").split(";")),
  );
  return [
    ...new Set(values.map((value) => value.trim()).filter((value) => /^[\w-]+$/.test(value))),
  ];
}

/** One script's directory, as read from disk. */
export interface SlackBuildFiles {
  category: string;
  info: string;
  slackDesc: string;
  desktopFiles: string[];
}

/**
 * Turns one script's files into a cache row, or `undefined` when its
 * `.info` says the software doesn't build on x86_64, the only architecture
 * the catalog tracks: a technical fact, like nixpkgs' `broken`. `UNTESTED`
 * ones are kept. Pure — no I/O.
 */
export function mapSlackBuild(files: SlackBuildFiles): SlackBuildsCacheEntry | undefined {
  const { category, info, slackDesc, desktopFiles } = files;
  const name = infoValue(info, "PRGNAM");
  if (!name || infoValue(info, "DOWNLOAD_x86_64") === UNSUPPORTED) return undefined;
  const homepage = infoValue(info, "HOMEPAGE");
  const desktopCategories = parseDesktopCategories(desktopFiles);
  return {
    name,
    category,
    version: infoValue(info, "VERSION") || "unknown",
    summary: parseSummary(name, slackDesc),
    homepage: /^https?:\/\//.test(homepage) ? homepage : undefined,
    hasDesktopFile: desktopFiles.length > 0 ? true : undefined,
    desktopCategories: desktopCategories.length > 0 ? desktopCategories : undefined,
  };
}

/** The directories directly under `path`, dot-directories left out, in a stable order. */
function directories(path: string): string[] {
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .toSorted();
}

/** A file's text. */
function read(path: string): string {
  return readFileSync(path, "utf8");
}

/** Every script directory of a checkout (`<category>/<name>/`). */
function readSlackBuilds(checkout: string): SlackBuildFiles[] {
  return directories(checkout).flatMap((category) =>
    directories(join(checkout, category)).flatMap((name) => {
      const dir = join(checkout, category, name);
      const infoPath = join(dir, `${name}.info`);
      const slackDescPath = join(dir, "slack-desc");
      if (!existsSync(infoPath) || !existsSync(slackDescPath)) return [];
      return [
        {
          category,
          info: read(infoPath),
          slackDesc: read(slackDescPath),
          desktopFiles: readdirSync(dir)
            .filter((file) => file.endsWith(".desktop"))
            .toSorted()
            .map((file) => read(join(dir, file))),
        },
      ];
    }),
  );
}

/**
 * Reads every build script's metadata from a sparse clone of
 * SlackBuilds.org's GitHub mirror and writes it to `cachePath` as NDJSON.
 * See docs/sources.md.
 */
export async function fetchSlackBuilds(cachePath: string): Promise<number> {
  return withSparseClone(REPOSITORY_URL, SPARSE_PATTERNS, ({ path, commit }) => {
    const scripts = readSlackBuilds(path);
    if (scripts.length < MIN_ENTRIES) {
      throw new Error(
        `SlackBuilds: only ${scripts.length} scripts read, below ${MIN_ENTRIES}: layout changed or clone incomplete`,
      );
    }
    const entries = scripts
      .map((files) => mapSlackBuild(files))
      .filter((entry): entry is SlackBuildsCacheEntry => entry !== undefined);

    writeNdjson(cachePath, entries);
    writeMetadata<SlackBuildsFetchMetadata>(cachePath, {
      source: "slackbuilds",
      fetchedAt: new Date().toISOString(),
      url: REPOSITORY_URL,
      entryCount: entries.length,
      commit,
      unsupported: scripts.length - entries.length,
    });
    return entries.length;
  });
}
