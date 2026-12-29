import { describe, expect, it, vi } from "vitest";
import { RateLimitedError, type GraphqlResponse, type PostQuery } from "../github-stars/fetch";
import {
  midDate,
  nextDate,
  searchPages,
  searchRanges,
  type FetchPage,
  type RepoNode,
} from "./search";

function node(nameWithOwner: string): RepoNode {
  return {
    nameWithOwner,
    name: nameWithOwner.split("/")[1] ?? "",
    url: `https://github.com/${nameWithOwner}`,
    stargazerCount: 1,
    isArchived: false,
    isFork: false,
  };
}

async function collect(from: string, to: string, fetchPage: FetchPage) {
  const ranges = [];
  for await (const range of searchRanges(from, to, fetchPage)) ranges.push(range);
  return ranges;
}

describe("midDate/nextDate", () => {
  it("splits a range at its midpoint, rounding down", () => {
    expect(midDate("2020-01-01", "2020-01-11")).toBe("2020-01-06");
  });

  it("carries over month/year boundaries", () => {
    expect(nextDate("2020-01-31")).toBe("2020-02-01");
    expect(nextDate("2020-12-31")).toBe("2021-01-01");
  });
});

describe("searchRanges", () => {
  it("follows the pages of a range that fits under the 1,000-result cap", async () => {
    const fetchPage = vi.fn<FetchPage>(async (_from, _to, after) =>
      after
        ? { nodes: [node("o/b")], totalCount: 2 }
        : { nodes: [node("o/a")], totalCount: 2, next: "c1" },
    );
    const ranges = await collect("2020-01-01", "2020-12-31", fetchPage);
    expect(ranges).toEqual([{ to: "2020-12-31", nodes: [node("o/a"), node("o/b")] }]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("splits a range above the cap into adjacent ones, oldest first", async () => {
    const fetchPage = vi.fn<FetchPage>(async (from, to) =>
      from === "2020-01-01" && to === "2020-01-11"
        ? { nodes: [node("o/ignored")], totalCount: 1500 }
        : { nodes: [node(`o/${from}`)], totalCount: 1 },
    );
    expect(await collect("2020-01-01", "2020-01-11", fetchPage)).toEqual([
      { to: "2020-01-06", nodes: [node("o/2020-01-01")] },
      { to: "2020-01-11", nodes: [node("o/2020-01-07")] },
    ]);
  });

  it("terminates when every range stays above the cap", async () => {
    const fetchPage = vi.fn<FetchPage>(async () => ({ nodes: [], totalCount: 999_999 }));
    expect((await collect("2020-01-01", "2020-01-04", fetchPage)).length).toBe(4);
  });
});

const ok = (names: string[]): GraphqlResponse => ({
  status: 200,
  body: { data: { search: { repositoryCount: names.length, nodes: names.map(node) } } },
});

describe("searchPages", () => {
  it("asks a page GitHub finds too costly again at half the size", async () => {
    const post = vi
      .fn<PostQuery>()
      .mockResolvedValueOnce({ status: 502 })
      .mockResolvedValueOnce({
        status: 200,
        body: {
          data: { search: { repositoryCount: 1, nodes: [] } },
          errors: [{ type: "RESOURCE_LIMITS_EXCEEDED" }],
        },
      })
      .mockResolvedValueOnce(ok(["o/a"]));
    const page = await searchPages("topic:x", post)("2020-01-01", "2020-02-01");
    expect(page.nodes.map((repo) => repo.nameWithOwner)).toEqual(["o/a"]);
    expect(post.mock.calls.map(([query]) => /first: (\d+)\)/.exec(query)?.[1])).toEqual([
      "50",
      "25",
      "12",
    ]);
    expect(post.mock.calls[0]?.[0]).toContain(
      "topic:x archived:false created:2020-01-01..2020-02-01",
    );
  });

  it("waits as long as GitHub says on a rate limit, then gives up", async () => {
    const wait = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const post = vi.fn<PostQuery>(async () => ({ status: 403, retryAfter: 7 }));
    await expect(
      searchPages("topic:x", post, wait)("2020-01-01", "2020-02-01"),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(wait.mock.calls).toEqual([[7000], [7000], [7000]]);
  });

  it("fails on a page that never works rather than returning it empty", async () => {
    const post = vi.fn<PostQuery>(async () => ({ status: 502 }));
    await expect(
      searchPages("topic:x", post, async () => {})("2020-01-01", "2020-02-01"),
    ).rejects.toThrow("502");
  });
});
