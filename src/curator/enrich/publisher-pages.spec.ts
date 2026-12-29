import { describe, expect, it } from "vitest";
import type { PublisherPageInfo, SourcedPackage } from "../../sources";
import { filterPackages } from "../filter";
import type { MatchedApp } from "../match/group";
import { enrichApps } from "./index";

function pkg(overrides: Partial<SourcedPackage>): SourcedPackage {
  return {
    source: "flatpak-flathub",
    name: "Example",
    description: "An example package.",
    version: "1.0.0",
    ...overrides,
  };
}

function page(info: Partial<PublisherPageInfo>, fields: Partial<SourcedPackage> = {}) {
  return pkg({
    source: "tuxery",
    name: "Invented Browser",
    description: "",
    version: "unknown",
    appId: "invented-browser",
    page: { writtenBy: "publisher", ...info },
    ...fields,
  });
}

const FLATHUB = pkg({
  name: "Invented Browser",
  appId: "org.example.Browser",
  description: "Flathub's one line.",
  longDescription: "Flathub's long text.",
  homepage: "https://flathub.example/browser",
  license: "GPL-3.0-or-later",
  developer: "Flathub's developer",
  iconUrl: "https://flathub.example/icon.png",
  screenshots: ["https://flathub.example/shot.png"],
  categories: ["Network", "WebBrowser"],
});

/** The one app enriched from `packages`, with no LLM verdict (every other config file real). */
function enrich(packages: SourcedPackage[], id = "org.example.Browser") {
  const matched: MatchedApp[] = [{ id, packages }];
  const [app] = enrichApps(
    matched,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    [],
  );
  if (!app) throw new Error("no app enriched");
  return app;
}

describe("publisher pages in enrichApps", () => {
  it("puts what the page states ahead of every other source", () => {
    const app = enrich([
      FLATHUB,
      page(
        { named: true },
        {
          name: "Invented Browser 2",
          description: "The publisher's one line.",
          longDescription: "The publisher's long text.",
          homepage: "https://browser.example/",
          license: "MPL-2.0",
          developer: "The Invented Browser team",
          iconUrl: "https://browser.example/icon.png",
          screenshots: ["https://browser.example/a.png", "https://browser.example/b.png"],
        },
      ),
    ]);

    expect(app).toMatchObject({
      name: "Invented Browser 2",
      shortDescription: "The publisher's one line.",
      longDescription: "The publisher's long text.",
      homepage: "https://browser.example/",
      license: "MPL-2.0",
      licenseSpdx: "MPL-2.0",
      licenseKind: "free",
      developer: "The Invented Browser team",
      iconUrl: "https://browser.example/icon.png",
      screenshots: ["https://browser.example/a.png", "https://browser.example/b.png"],
      screenshotsOrigin: { source: "tuxery" },
    });
  });

  it("leaves every field the page doesn't state to the other sources", () => {
    const app = enrich([
      FLATHUB,
      page({ id: "invented-browser" }, { name: "invented-browser-git" }),
    ]);

    expect(app).toMatchObject({
      name: "Invented Browser",
      shortDescription: "Flathub's one line.",
      longDescription: "Flathub's long text.",
      homepage: "https://flathub.example/browser",
      license: "GPL-3.0-or-later",
      developer: "Flathub's developer",
      iconUrl: "https://flathub.example/icon.png",
      screenshots: ["https://flathub.example/shot.png"],
      category: "Web Browsers",
    });
  });

  it("doesn't read a page that disagrees with the sources as a doubtful merge", () => {
    const withPage = enrich([
      FLATHUB,
      page({ named: true }, { name: "Another Name", license: "LicenseRef-proprietary" }),
    ]);

    expect(withPage.dataConfidence).toEqual(enrich([FLATHUB]).dataConfidence);
  });

  it("takes the type and category the page states, whatever the sources and the rules say", () => {
    const app = enrich([FLATHUB, page({ type: "game", category: "Arcade" })]);

    expect(app.contentType).toBe("game");
    expect(app.category).toBe("Arcade");
  });

  it("stops on a category Tuxery doesn't have for that type", () => {
    expect(() => enrich([FLATHUB, page({ type: "app", category: "Arcade" })])).toThrow(
      /"Arcade" is not one of Tuxery's app categories/,
    );
  });

  it("makes a page of its own from a page alone", () => {
    const app = enrich(
      [
        page(
          { id: "sample-notes", named: true, type: "app", category: "Productivity" },
          {
            name: "Sample Notes",
            description: "Notes that stay on your computer.",
            homepage: "https://notes.example/",
          },
        ),
      ],
      "sample-notes",
    );

    expect(app).toMatchObject({
      id: "sample-notes",
      name: "Sample Notes",
      shortDescription: "Notes that stay on your computer.",
      homepage: "https://notes.example/",
      category: "Productivity",
      excluded: undefined,
    });
  });
});

describe("publisher pages in filterPackages", () => {
  it("keeps a page whatever its name or description looks like", () => {
    const pages = [page({}, { name: "libexample-dev", description: "Development files" })];

    expect(filterPackages(pages, { keep: new Set(), exclude: new Set() })).toEqual(pages);
  });
});
