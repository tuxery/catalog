import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeNdjson } from "../_shared/ndjson";
import { readVaurChecks, vaurPageUrl } from "./index";
import type { VaurCacheEntry } from "./types";

describe("vaurPageUrl", () => {
  it("links the package's page on VAUR's site, its name encoded", () => {
    expect(vaurPageUrl("yay")).toBe("https://vaur.butterfly.so/packages/yay");
    expect(vaurPageUrl("c++utils")).toBe("https://vaur.butterfly.so/packages/c%2B%2Butils");
  });
});

describe("readVaurChecks", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("gives each package name of a review its own check, linked to its own page", () => {
    dir = mkdtempSync(join(tmpdir(), "vaur-spec-"));
    const cachePath = join(dir, "vaur.ndjson");
    const entry: VaurCacheEntry = {
      base: "zen-browser-twilight-bin",
      names: ["zen-browser-twilight-bin"],
      status: "unsafe",
      version: "1.19t-1",
      score: 3,
      reviewedBy: ["gpt-6.3-astra xhigh", "claude-mythos-5-2 xhigh"],
      findings: ["The checksums no longer match, so it won't build."],
    };
    writeNdjson(cachePath, [entry, { ...entry, base: "split", names: ["split-a", "split-b"] }]);

    const checks = readVaurChecks(cachePath);

    expect(checks.get("zen-browser-twilight-bin")).toEqual({
      checker: "vaur",
      version: "1.19t-1",
      status: "unsafe",
      score: 3,
      reviewedBy: ["gpt-6.3-astra xhigh", "claude-mythos-5-2 xhigh"],
      findings: ["The checksums no longer match, so it won't build."],
      url: "https://vaur.butterfly.so/packages/zen-browser-twilight-bin",
    });
    expect(checks.get("split-b")?.url).toBe("https://vaur.butterfly.so/packages/split-b");
    expect(checks.size).toBe(3);
  });

  it("reads a missing cache as no checks", () => {
    expect(readVaurChecks("/nonexistent/vaur.ndjson").size).toBe(0);
  });
});
