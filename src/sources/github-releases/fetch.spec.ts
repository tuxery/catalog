import { describe, expect, it, vi } from "vitest";
import { RateLimitedError, type PostQuery } from "../github-stars/fetch";
import { lookupRepos, mergeEntries, repoLicense, sweep, toEntry, withNetworkErrors } from "./fetch";
import type { FetchPage, RepoNode } from "./search";
import type { GithubReleasesCacheEntry } from "./types";

function repo(overrides: Partial<RepoNode> = {}, files: string[] = ["app.AppImage"]): RepoNode {
  return {
    nameWithOwner: "owner/example",
    name: "example",
    description: "An example app",
    url: "https://github.com/owner/example",
    stargazerCount: 42,
    isArchived: false,
    isFork: false,
    latestRelease: {
      tagName: "v1.2.3",
      publishedAt: "2026-09-30T12:00:00Z",
      url: "https://github.com/owner/example/releases/tag/v1.2.3",
      releaseAssets: { nodes: files.map((name) => ({ name })) },
    },
    ...overrides,
  };
}

const topics = (...names: string[]) => ({ nodes: names.map((name) => ({ topic: { name } })) });

function row(name: string, stars = 1): GithubReleasesCacheEntry {
  return {
    name,
    description: "",
    repo: `owner/${name}`,
    version: "v0",
    homepage: "",
    releaseUrl: "",
    stars,
  };
}

describe("toEntry", () => {
  it("builds a cache entry from a repo whose latest Release has a Linux file", () => {
    const node = repo({
      licenseInfo: { spdxId: "GPL-3.0" },
      repositoryTopics: topics("electron"),
      pushedAt: "2026-10-10T08:00:00Z",
    });
    expect(toEntry(node)).toEqual({
      name: "example",
      description: "An example app",
      repo: "owner/example",
      version: "v1.2.3",
      homepage: "https://github.com/owner/example",
      releaseUrl: "https://github.com/owner/example/releases/tag/v1.2.3",
      stars: 42,
      files: ["appimage"],
      license: "GPL-3.0",
      topics: ["electron"],
      pushedAt: "2026-10-10T08:00:00Z",
      releasedAt: "2026-09-30T12:00:00Z",
    });
  });

  it("asks for a Linux file, except from a repo tagged linux-app", () => {
    expect(toEntry(repo({}, ["app.dmg"]))).toBeUndefined();
    const tagged = toEntry(repo({ repositoryTopics: topics("linux-app") }, ["app.tar.gz"]));
    expect(tagged?.repo).toBe("owner/example");
    expect(tagged?.files).toBeUndefined();
  });

  it("leaves out archived repos, forks, repos without a Release and AppImage repacks", () => {
    expect(toEntry(repo({ isArchived: true }))).toBeUndefined();
    expect(toEntry(repo({ isFork: true }))).toBeUndefined();
    expect(toEntry(repo({ latestRelease: null }))).toBeUndefined();
    expect(toEntry(repo({ name: "mpv-AppImage" }))).toBeUndefined();
  });
});

describe("repoLicense", () => {
  it("keeps GitHub's SPDX id and drops NOASSERTION and absence", () => {
    expect(repoLicense({ spdxId: "MIT" })).toBe("MIT");
    expect(repoLicense({ spdxId: "NOASSERTION" })).toBeUndefined();
    expect(repoLicense(null)).toBeUndefined();
  });
});

// Ranges of more than ten days are above the cap, one page each otherwise.
const fetchPage: FetchPage = async (from, to) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return days > 10
    ? { nodes: [], totalCount: 5000 }
    : { nodes: [repo({ nameWithOwner: `owner/${from}` })], totalCount: 1 };
};

const limited: FetchPage = async () => {
  throw new RateLimitedError(403, 4);
};

describe("sweep", () => {
  it("stops after its page budget, on a range's end, and resumes there", async () => {
    const seen: string[] = [];
    const add = (nodes: readonly RepoNode[]) =>
      seen.push(...nodes.map((node) => node.nameWithOwner));
    const cursor = await sweep("2020-01-01", "2020-01-31", fetchPage, 3, add);
    expect(cursor).toBe("2020-01-09");
    expect(await sweep("2020-01-09", "2020-01-31", fetchPage, Infinity, add)).toBeUndefined();
    expect(seen[0]).toBe("owner/2020-01-01");
    expect(seen[1]).toBe("owner/2020-01-09");
  });

  it("keeps its place when GitHub keeps refusing", async () => {
    expect(await sweep("2020-01-09", "2020-01-31", limited, 10, () => {})).toBe("2020-01-09");
  });
});

describe("withNetworkErrors", () => {
  it("answers a dropped connection as a gateway error, and lets other errors through", async () => {
    const dropped = withNetworkErrors(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await dropped("query")).toEqual({ status: 503, errorText: "fetch failed" });
    const noToken = withNetworkErrors(async () => {
      throw new Error("needs a token");
    });
    await expect(noToken("query")).rejects.toThrow("needs a token");
  });
});

describe("lookupRepos", () => {
  it("tells a repo GitHub doesn't serve from one it didn't answer for", async () => {
    const post = vi
      .fn<PostQuery>()
      .mockResolvedValueOnce({
        status: 200,
        body: {
          data: { r0: { ...repo() }, r1: null },
          errors: [{ type: "NOT_FOUND", path: ["r1"] }],
        },
      })
      .mockResolvedValue({ status: 403, retryAfter: 1 });
    const repos = [
      "owner/example",
      "owner/gone",
      ...Array.from({ length: 24 }, (_, i) => `o/${i}`),
    ];
    const results = await lookupRepos(repos, post, async () => {});
    expect(results.get("owner/example")?.name).toBe("example");
    expect(results.get("owner/gone")).toBeNull();
    expect(results.has("o/23")).toBe(false);
  });
});

describe("mergeEntries", () => {
  it("keeps the previous row only of a repo GitHub gave no answer for", () => {
    const entries = mergeEntries(
      [repo({ nameWithOwner: "owner/found" }), repo({ nameWithOwner: "owner/nofile" }, [])],
      new Map([["owner/gone", null]]),
      [row("found"), row("nofile"), row("gone"), row("unanswered", 100)],
    );
    expect(entries.map((entry) => [entry.repo, entry.version])).toEqual([
      ["owner/unanswered", "v0"],
      ["owner/found", "v1.2.3"],
    ]);
  });

  it("moves a renamed repository to its new name", () => {
    const entries = mergeEntries([], new Map([["owner/old", repo()]]), [row("old")]);
    expect(entries.map((entry) => entry.repo)).toEqual(["owner/example"]);
  });
});
