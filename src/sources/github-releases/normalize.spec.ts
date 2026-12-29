import { describe, expect, it } from "vitest";
import { appName, normalize } from "./normalize";
import type { GithubReleasesCacheEntry } from "./types";

describe("github-releases normalize", () => {
  it("maps a cache entry to a SourcedPackage, using the Release page as homepage, stars left to github-stars", () => {
    const entry: GithubReleasesCacheEntry = {
      name: "superfile",
      description: "Pretty fancy and modern terminal file manager",
      repo: "yorukot/superfile",
      version: "v1.3.1",
      homepage: "https://github.com/yorukot/superfile",
      releaseUrl: "https://github.com/yorukot/superfile/releases/tag/v1.3.1",
      stars: 22800,
      license: "MIT",
      topics: ["linux-app", "tui"],
      pushedAt: "2026-10-10T08:00:00Z",
      releasedAt: "2026-09-30T12:00:00Z",
    };

    expect(normalize([entry])).toEqual([
      {
        source: "github-releases",
        name: "superfile",
        description: "Pretty fancy and modern terminal file manager",
        version: "v1.3.1",
        appId: "yorukot/superfile",
        homepage: "https://github.com/yorukot/superfile/releases/tag/v1.3.1",
        license: "MIT",
        topics: ["linux-app", "tui"],
        pushedAt: "2026-10-10T08:00:00Z",
        lastUpdated: "2026-09-30T12:00:00Z",
      },
    ]);
  });
});

describe("appName", () => {
  it("adds the owner to a name that says no more than the repository's role", () => {
    expect(appName("zen-browser/desktop", "desktop")).toBe("zen-browser desktop");
    expect(appName("miniflux/v2", "v2")).toBe("miniflux v2");
    expect(appName("tiddly-gittly/TidGi-Desktop", "TidGi-Desktop")).toBe("TidGi-Desktop");
  });
});
