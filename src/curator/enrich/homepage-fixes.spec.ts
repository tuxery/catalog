import { describe, expect, it } from "vitest";
import type { SourcedPackage } from "../../sources";
import { fixHomepages, loadHomepageFixes } from "./homepage-fixes";

const FIX = { host: "old.example", replacement: "https://github.com/o/app", reason: "test" };

function pkg(homepage?: string): SourcedPackage {
  return { source: "deb-debian", name: "app", description: "", version: "1.0", homepage };
}

describe("fixHomepages", () => {
  it("replaces the listed host on every package, with or without www", () => {
    const [app] = fixHomepages(
      [{ id: "app", packages: [pkg("http://www.old.example/"), pkg("https://old.example/app")] }],
      [FIX],
    );
    expect(app?.packages.map((p) => p.homepage)).toEqual([FIX.replacement, FIX.replacement]);
  });

  it("leaves other hosts, missing and malformed homepages alone", () => {
    const matched = [
      {
        id: "app",
        packages: [pkg("https://not-old.example/"), pkg(), pkg("old.example")],
      },
    ];
    expect(fixHomepages(matched, [FIX])).toEqual(matched);
  });

  it("accepts the committed file", () => {
    expect(() => loadHomepageFixes()).not.toThrow();
  });
});
