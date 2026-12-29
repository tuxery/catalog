import { describe, expect, it } from "vitest";
import { appImageAxes, normalize, splitDescription } from "./normalize";
import type { AppImageCacheEntry } from "./types";

describe("appimage normalize", () => {
  it("maps a cache entry to a SourcedPackage", () => {
    const entry: AppImageCacheEntry = {
      name: "krita",
      description: "Digital painting, illustration, and animation",
      repo: "KDE/krita",
      version: "5.2.2",
      iconFilename: "krita.png",
      iconUrl: "https://appimage.github.io/database/Krita/icons/512x512/krita.png",
      screenshots: ["https://appimage.github.io/database/Krita/screenshot.png"],
      license: "GPL-3.0-or-later",
      developer: "KDE",
      links: { "vcs-browser": "https://github.com/KDE/krita" },
      homepage: "https://krita.org",
    };

    expect(normalize([entry])).toEqual([
      {
        source: "appimage",
        name: "krita",
        description: "Digital painting, illustration, and animation",
        version: "5.2.2",
        appId: "KDE/krita",
        iconFilename: "krita.png",
        iconUrl: "https://appimage.github.io/database/Krita/icons/512x512/krita.png",
        screenshots: ["https://appimage.github.io/database/Krita/screenshot.png"],
        license: "GPL-3.0-or-later",
        developer: "KDE",
        links: { "vcs-browser": "https://github.com/KDE/krita" },
        homepage: "https://krita.org",
      },
    ]);
  });

  it('falls back to "unknown" when the version is missing', () => {
    const entry: AppImageCacheEntry = { name: "app", description: "An app", repo: "owner/app" };

    expect(normalize([entry])[0]?.version).toBe("unknown");
  });
});

describe("appImageAxes", () => {
  it("reads a trailing risk or track word from a display name", () => {
    expect(appImageAxes("Thunderbird_Beta")).toEqual({ risk: "beta" });
    expect(appImageAxes("OpenComic Nightly")).toEqual({ risk: "nightly" });
    expect(appImageAxes("Firefox_ESR")).toEqual({ track: "esr" });
    expect(appImageAxes("Firefox")).toEqual({});
    expect(appImageAxes("ESR")).toEqual({});
  });
});

describe("splitDescription", () => {
  it("leaves a plain one-line description alone", () => {
    expect(splitDescription("Compare a < b in CSV files")).toEqual({
      description: "Compare a < b in CSV files",
    });
  });

  it("uses a single paragraph as the summary, on one line, without a long description", () => {
    expect(splitDescription("<p>An IDE for Rust.\n    It&apos;s local.</p>")).toEqual({
      description: "An IDE for Rust. It's local.",
    });
  });

  it("keeps the whole text as the long description when there is more", () => {
    expect(
      splitDescription("<p>An image viewer.</p>\n<p>Features:</p>\n<ul>\n <li>Resize</li>\n</ul>"),
    ).toEqual({
      description: "An image viewer.",
      longDescription: "An image viewer.\n\nFeatures:\n\n- Resize",
    });
  });

  it("cuts a long first paragraph to its first sentence", () => {
    const first = "Version 2.0 of a file manager for everyone.";
    const paragraph = `${first} ${"It does many things. ".repeat(12)}`.trim();
    expect(splitDescription(`<p>${paragraph}</p>`)).toEqual({
      description: first,
      longDescription: paragraph,
    });
  });
});
