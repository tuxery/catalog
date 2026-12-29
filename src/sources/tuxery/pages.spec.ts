import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { normalize } from "./normalize";
import { readPublisherPages } from "./pages";

const OWN_PAGE = {
  writtenBy: "publisher",
  id: "sample-notes",
  name: "Sample Notes",
  summary: "Notes that stay on your computer.",
  homepage: "https://notes.example/",
  type: "app",
  category: "Productivity",
};

function pagesDir(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "publisher-pages-"));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), JSON.stringify(content));
  }
  return dir;
}

describe("readPublisherPages", () => {
  it("reads one page per JSON file, keyed by the file's name, in key order", () => {
    const dir = pagesDir({
      "sample-notes.json": OWN_PAGE,
      "invented-browser.json": {
        writtenBy: "tuxery",
        attachTo: [{ source: "pacman-aur", appId: "invented-browser-git" }],
        id: "invented-browser",
      },
      "README.md": "not a page",
    });

    const pages = readPublisherPages(dir);

    expect(pages.map((entry) => entry.key)).toEqual(["invented-browser", "sample-notes"]);
    expect(pages[1]?.page.attachTo).toEqual([]);
  });

  it("reads a missing folder as no pages", () => {
    expect(readPublisherPages(join(tmpdir(), "no-such-publisher-pages"))).toEqual([]);
  });

  it("stops on a page that attaches to nothing and leaves out what no other source can give", () => {
    const { category: _category, ...withoutCategory } = OWN_PAGE;
    const dir = pagesDir({ "sample-notes.json": withoutCategory });

    expect(() => readPublisherPages(dir)).toThrow(/sample-notes\.json: category: required/);
  });

  it.each(["pacman-aur:mc", "org.example.Notes", "Sample-Notes", "sample--notes"])(
    "stops on an id that could meet a source's own id: %s",
    (id) => {
      const dir = pagesDir({ "sample-notes.json": { ...OWN_PAGE, id } });
      expect(() => readPublisherPages(dir)).toThrow(/sample-notes\.json: id/);
    },
  );

  it("stops on a field it doesn't know, rather than dropping it silently", () => {
    const dir = pagesDir({ "sample-notes.json": { ...OWN_PAGE, sumary: "typo" } });

    expect(() => readPublisherPages(dir)).toThrow(/sample-notes\.json/);
  });

  it("stops on a link that isn't https", () => {
    const dir = pagesDir({
      "sample-notes.json": { ...OWN_PAGE, homepage: "http://notes.example/" },
    });

    expect(() => readPublisherPages(dir)).toThrow(/sample-notes\.json: homepage/);
  });

  it("stops when two pages ask for the same id", () => {
    const dir = pagesDir({ "a.json": OWN_PAGE, "b.json": OWN_PAGE });

    expect(() => readPublisherPages(dir)).toThrow(
      /a\.json and b\.json both ask for the id "sample-notes"/,
    );
  });
});

describe("normalize", () => {
  it("turns a page into a tuxery package carrying only what the page states", () => {
    const [own, correction] = normalize([
      {
        key: "sample-notes",
        page: { ...OWN_PAGE, writtenBy: "publisher", type: "app", attachTo: [] },
      },
      {
        key: "invented-browser",
        page: {
          writtenBy: "tuxery",
          attachTo: [{ source: "pacman-aur", appId: "invented-browser-git" }],
          id: "invented-browser",
        },
      },
    ]);

    expect(own).toEqual({
      source: "tuxery",
      name: "Sample Notes",
      description: "Notes that stay on your computer.",
      version: "unknown",
      appId: "sample-notes",
      homepage: "https://notes.example/",
      page: {
        writtenBy: "publisher",
        id: "sample-notes",
        named: true,
        type: "app",
        category: "Productivity",
      },
    });
    expect(correction).toEqual({
      source: "tuxery",
      name: "",
      description: "",
      version: "unknown",
      appId: "invented-browser",
      page: {
        writtenBy: "tuxery",
        attachTo: [{ source: "pacman-aur", appId: "invented-browser-git" }],
        id: "invented-browser",
      },
    });
  });
});
