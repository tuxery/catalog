import { describe, expect, it } from "vitest";
import type { PublisherPageInfo, SourcedPackage } from "../../sources";
import { groupPackages } from "./group";
import type { MatchOverrides } from "./overrides";
import { orphanPublisherPages } from "./publisher-pages";

function pkg(overrides: Partial<SourcedPackage>): SourcedPackage {
  return {
    source: "flatpak-flathub",
    name: "Example",
    description: "",
    version: "1.0.0",
    ...overrides,
  };
}

function page(key: string, info: Partial<PublisherPageInfo>, fields: Partial<SourcedPackage> = {}) {
  return pkg({
    source: "tuxery",
    name: "",
    version: "unknown",
    appId: key,
    page: { writtenBy: "publisher", ...info },
    ...fields,
  });
}

const NO_OVERRIDES: MatchOverrides = { force: [], denyPairs: new Set() };

function group(packages: SourcedPackage[]) {
  return groupPackages(packages, NO_OVERRIDES);
}

describe("publisher pages in groupPackages", () => {
  it("puts a page on the product whose package it names, last in the group", () => {
    const groups = group([
      page("invented-browser", {
        attachTo: [{ source: "snap-snapcraft", appId: "invented-browser" }],
      }),
      pkg({ source: "snap-snapcraft", name: "invented-browser", appId: "invented-browser" }),
      pkg({ source: "deb-debian", name: "invented-browser", appId: "invented-browser" }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.id).toBe("invented-browser");
    expect(groups[0]?.packages.map((member) => member.source)).toEqual([
      "snap-snapcraft",
      "deb-debian",
      "tuxery",
    ]);
  });

  it("never matches a page by name, id or homepage: a page called like a product doesn't take its page", () => {
    const groups = group([
      pkg({
        source: "snap-snapcraft",
        name: "Invented Browser",
        appId: "invented-browser",
        homepage: "https://browser.example",
      }),
      page(
        "invented-browser",
        { id: "invented-browser-notes", named: true },
        { name: "Invented Browser", homepage: "https://browser.example" },
      ),
    ]);

    expect(groups.map((app) => app.id)).toEqual(["invented-browser", "invented-browser-notes"]);
    expect(groups.map((app) => app.packages.length)).toEqual([1, 1]);
  });

  it("makes a page that attaches to nothing a product of its own, under the id it asks for", () => {
    const groups = group([page("sample-notes", { id: "sample-notes", named: true })]);

    expect(groups).toEqual([
      { id: "sample-notes", packages: [expect.objectContaining({ source: "tuxery" })] },
    ]);
  });

  it("gives the product the id its page asks for, in place of the one its packages name", () => {
    const groups = group([
      pkg({
        source: "pacman-aur",
        name: "invented-commander-git",
        appId: "invented-commander-git",
      }),
      page("invented-commander", {
        writtenBy: "tuxery",
        attachTo: [{ source: "pacman-aur", appId: "invented-commander-git" }],
        id: "invented-commander",
      }),
    ]);

    expect(groups.map((app) => app.id)).toEqual(["invented-commander"]);
  });

  it("keeps the packages' own id when the page asks for none", () => {
    const groups = group([
      pkg({
        source: "pacman-aur",
        name: "invented-commander-git",
        appId: "invented-commander-git",
      }),
      page("invented-commander", {
        attachTo: [{ source: "pacman-aur", appId: "invented-commander-git" }],
      }),
    ]);

    expect(groups.map((app) => app.id)).toEqual(["pacman-aur:invented-commander-git"]);
  });

  it("lets the page keep a chosen id a snap is named after too: the snap's product takes its long id", () => {
    const groups = group([
      pkg({ source: "snap-snapcraft", name: "sample-notes", appId: "sample-notes" }),
      page("sample-notes", { id: "sample-notes", named: true }, { name: "Sample Notes" }),
    ]);

    expect(groups.map((app) => app.id)).toEqual(["snap-snapcraft:sample-notes", "sample-notes"]);
  });

  it("lends a page with no name the name of the package it attaches to", () => {
    const [app] = group([
      pkg({
        source: "pacman-aur",
        name: "invented-commander-git",
        appId: "invented-commander-git",
      }),
      page("invented-commander", {
        attachTo: [
          { source: "deb-debian", appId: "gone" },
          { source: "pacman-aur", appId: "invented-commander-git" },
        ],
      }),
    ]);

    expect(app?.packages.at(-1)?.name).toBe("invented-commander-git");
  });

  it("puts the publisher's page ahead of Tuxery's own correction, and takes its id", () => {
    const attachTo = [{ source: "snap-snapcraft", appId: "invented-browser" }];
    const [app] = group([
      pkg({ source: "snap-snapcraft", name: "invented-browser", appId: "invented-browser" }),
      page("a-correction", { writtenBy: "tuxery", attachTo, id: "browser-by-tuxery" }),
      page("b-publisher", { writtenBy: "publisher", attachTo, id: "browser-by-publisher" }),
    ]);

    expect(app?.id).toBe("browser-by-publisher");
    expect(app?.packages.map((member) => member.appId)).toEqual([
      "invented-browser",
      "b-publisher",
      "a-correction",
    ]);
  });

  it("doesn't merge two products a page names: the first one listed gets the page", () => {
    const groups = group([
      pkg({ source: "snap-snapcraft", name: "one", appId: "one" }),
      pkg({ source: "snap-snapcraft", name: "two", appId: "two" }),
      page("both", {
        attachTo: [
          { source: "snap-snapcraft", appId: "two" },
          { source: "snap-snapcraft", appId: "one" },
        ],
      }),
    ]);

    expect(groups.map((app) => [app.id, app.packages.length])).toEqual([
      ["one", 1],
      ["two", 2],
    ]);
  });

  it("leaves out a page whose packages are all gone, and reports it", () => {
    const packages = [
      pkg({ source: "snap-snapcraft", name: "one", appId: "one" }),
      page("lost", { attachTo: [{ source: "snap-snapcraft", appId: "gone" }], id: "lost" }),
    ];

    const groups = group(packages);

    expect(groups.map((app) => app.id)).toEqual(["one"]);
    expect(orphanPublisherPages(packages, groups).map((orphan) => orphan.appId)).toEqual(["lost"]);
  });
});
