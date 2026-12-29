import type { SourcedPackage } from "../types";
import type { GithubReleasesCacheEntry } from "./types";

// Repositories named for their place in the owner's organization rather
// than for the app: `zen-browser/desktop`, `standardnotes/app`, `miniflux/v2`.
const ROLE_NAME =
  /^(?:agent|apps?|application|browser|cli|client|code|connect|console|core|desktop|desktop-app|gui|launcher|mail|main|server|studio|terminal|v\d+|web)$/i;

/** A repository's name as an app's: with its owner's when alone it names no app ("httpie desktop"). Pure. */
export function appName(repo: string, name: string): string {
  return ROLE_NAME.test(name) ? `${repo.split("/")[0]} ${name}` : name;
}

export function normalize(entries: GithubReleasesCacheEntry[]): SourcedPackage[] {
  return entries.map((entry) => ({
    source: "github-releases",
    name: appName(entry.repo, entry.name),
    description: entry.description,
    version: entry.version,
    appId: entry.repo,
    homepage: entry.releaseUrl,
    license: entry.license,
    topics: entry.topics,
    pushedAt: entry.pushedAt,
    lastUpdated: entry.releasedAt,
  }));
}
