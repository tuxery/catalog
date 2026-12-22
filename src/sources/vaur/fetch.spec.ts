import { describe, expect, it } from "vitest";
import { parseReview, parseSrcinfo, resolveNames, type RawReview } from "./fetch";

describe("parseReview", () => {
  it("reads a real review with findings", () => {
    const review = parseReview(
      [
        "score = 3",
        'reviewed_by = ["gpt-6.3-astra xhigh", "claude-mythos-5-2 xhigh"]',
        "findings = [\"Upstream's rolling release has moved on and the checksums no longer match, so it won't build.\"]",
      ].join("\n"),
    );

    expect(review).toEqual({
      score: 3,
      reviewedBy: ["gpt-6.3-astra xhigh", "claude-mythos-5-2 xhigh"],
      findings: [
        "Upstream's rolling release has moved on and the checksums no longer match, so it won't build.",
      ],
    });
  });

  it("reads multi-line arrays and escapes, and no findings as none", () => {
    const review = parseReview(
      [
        "score = 1",
        "reviewed_by = [",
        '    "gpt-6.2-sol high",',
        '    "a \\"quoted\\" one",',
        "]",
      ].join("\n"),
    );

    expect(review).toEqual({
      score: 1,
      reviewedBy: ["gpt-6.2-sol high", 'a "quoted" one'],
      findings: [],
    });
  });

  it("allows a review without a score", () => {
    expect(parseReview('reviewed_by = ["someone"]').score).toBeUndefined();
  });

  it("refuses what VAUR's own publish script refuses", () => {
    expect(() => parseReview('score = 11\nreviewed_by = ["x"]')).toThrow(/score/);
    expect(() => parseReview('score = 2.5\nreviewed_by = ["x"]')).toThrow(/score/);
    expect(() => parseReview("score = 2\nreviewed_by = []")).toThrow(/reviewed_by/);
    expect(() => parseReview('reviewed_by = ["x"]\nfindings = [" "]')).toThrow(/findings/);
    expect(() => parseReview('reviewed_by = ["x"]\nverdict = "ok"')).toThrow(/unknown keys/);
  });
});

describe("parseSrcinfo", () => {
  it("reads the names and the pkgbase section's version", () => {
    const srcinfo = parseSrcinfo(
      [
        "pkgbase = firefox-esr-i18n",
        "\tpkgdesc = Language packs",
        "\tpkgver = 140.6.0",
        "\tpkgrel = 1",
        "\tepoch = 2",
        "\tarch = any",
        "",
        "pkgname = firefox-esr-i18n-de",
        "\tpkgdesc = German language pack",
        "",
        "pkgname = firefox-esr-i18n-fr",
        "\tpkgver = 9.9",
      ].join("\n"),
    );

    expect(srcinfo).toEqual({
      names: ["firefox-esr-i18n-de", "firefox-esr-i18n-fr"],
      version: "2:140.6.0-1",
    });
  });

  it("leaves out an epoch of 0", () => {
    const text = "pkgbase = yay\n\tpkgver = 12.5.0\n\tpkgrel = 1\n\tepoch = 0\npkgname = yay\n";
    expect(parseSrcinfo(text).version).toBe("12.5.0-1");
  });

  it("gives no version when a key holds two values or pkgrel is missing", () => {
    expect(
      parseSrcinfo("pkgbase = a\n\tpkgver = 1\n\tpkgver = 2\n\tpkgrel = 1\npkgname = a\n").version,
    ).toBeUndefined();
    expect(parseSrcinfo("pkgbase = a\n\tpkgver = 1\npkgname = a\n").version).toBeUndefined();
  });
});

function raw(status: RawReview["status"], base: string, names: string[]): RawReview {
  return {
    status,
    base,
    review: { score: 2, reviewedBy: ["model high"], findings: [] },
    srcinfo: { names, version: "1.0-1" },
  };
}

describe("resolveNames", () => {
  it("makes one row per review, sorted by base, findings left out when empty", () => {
    const { entries, skipped } = resolveNames([
      raw("safe", "yay", ["yay"]),
      {
        ...raw("unsafe", "syca", ["syca"]),
        review: { score: 9, reviewedBy: ["model high"], findings: ["Replaces sudo."] },
      },
    ]);

    expect(entries).toEqual([
      {
        base: "syca",
        names: ["syca"],
        status: "unsafe",
        version: "1.0-1",
        score: 9,
        reviewedBy: ["model high"],
        findings: ["Replaces sudo."],
      },
      {
        base: "yay",
        names: ["yay"],
        status: "safe",
        version: "1.0-1",
        score: 2,
        reviewedBy: ["model high"],
        findings: undefined,
      },
    ]);
    expect(skipped).toEqual([]);
  });

  it("gives a name in several folders of one status to none of them", () => {
    const { entries, skipped } = resolveNames([
      raw("safe", "a", ["shared", "a"]),
      raw("safe", "b", ["Shared"]),
    ]);

    expect(entries.map((entry) => [entry.base, entry.names])).toEqual([["a", ["a"]]]);
    expect(skipped).toEqual(["safe/b: no package name of its own"]);
  });

  it("keeps a safe or unsafe verdict over a held one, and unsafe over safe", () => {
    const { entries } = resolveNames([
      raw("held", "pending", ["pending", "listed"]),
      raw("safe", "listed", ["listed", "both"]),
      raw("unsafe", "bad", ["both"]),
    ]);

    expect(entries.map((entry) => [entry.status, entry.base, entry.names])).toEqual([
      ["unsafe", "bad", ["both"]],
      ["safe", "listed", ["listed"]],
      ["held", "pending", ["pending"]],
    ]);
  });
});
