import { describe, expect, it } from "vitest";
import {
  broadLabels,
  computeSearchSuggest,
  MAX_APPS_PER_LABEL,
  searchKeywords,
  searchProminence,
} from "./search-index";
import type { AppRecord } from "./turso-client";

function app(id: string, overrides: Partial<AppRecord> = {}): AppRecord {
  return {
    id,
    name: id,
    shortDescription: "",
    dataConfidence: { score: 0, signals: [] },
    packages: [{ source: "deb-debian", name: id }],
    ...overrides,
  };
}

const GIMP = app("gimp", {
  name: "GIMP",
  shortDescription: "High-end image creation and manipulation",
  category: "Graphics & Design",
  subcategory: "Image Viewers & Tools",
  developer: "The GIMP team",
  packages: [
    { source: "deb-debian", name: "gimp" },
    { source: "pacman-aur", name: "gimp-git" },
    { source: "flatpak-flathub", name: "GNU Image Manipulation Program" },
  ],
});

describe("searchKeywords", () => {
  it("puts the terms picked for the app first, between brackets, then where it sits, who makes it and its packages", () => {
    const keywords = searchKeywords(GIMP, {
      apps: { gimp: ["photoshop", "photo editor"] },
      categories: { "Graphics & Design": ["graphisme"] },
      subcategories: { "Graphics & Design > Image Viewers & Tools": ["visionneuse"] },
    });
    expect(keywords).toBe(
      "[photoshop] | [photo editor] | Image Viewers & Tools | visionneuse | Graphics & Design | graphisme | The GIMP team | gimp-git | GNU Image Manipulation Program",
    );
  });

  it("leaves out a developer or package name the app's own text already has", () => {
    expect(searchKeywords(app("vlc", { name: "VLC", developer: "VideoLAN" }))).toBe("VideoLAN");
    expect(searchKeywords(app("vlc", { name: "VLC", developer: "vlc" }))).toBeNull();
  });

  it("keeps a category's own terms even when the description says the same", () => {
    const firefox = app("firefox", {
      shortDescription: "Fast web browser",
      category: "Web Browsers",
    });
    // Every browser gets "browser" the same way, so it never orders them.
    expect(searchKeywords(firefox, { categories: { "Web Browsers": ["browser"] } })).toBe(
      "Web Browsers | browser",
    );
  });

  it("leaves out a label too broad to tell apps apart, and its terms with it", () => {
    const tool = app("make", { category: "Developer Tools", subcategory: "Build & Packaging" });
    const keywords = searchKeywords(
      tool,
      { categories: { "Developer Tools": ["programming"] } },
      new Set(["Developer Tools"]),
    );
    expect(keywords).toBe("Build & Packaging");
  });

  it("never lets a term carry the characters the keyword text gives a meaning to", () => {
    expect(searchKeywords(app("x"), { apps: { x: ["a | b", "[c]"] } })).toBe("[a b] | [c]");
  });

  it("stops before the text gets too long to read on every match", () => {
    const many = Array.from({ length: 200 }, (_, index) => `keyword number ${index}`);
    const keywords = searchKeywords(app("x"), { apps: { x: many } }) ?? "";
    expect(keywords.length).toBeLessThanOrEqual(600);
    expect(keywords.endsWith("]")).toBe(true);
  });
});

describe("broadLabels", () => {
  it("names the categories and subcategories shared by too many apps, and To Classify", () => {
    const apps = [
      ...Array.from({ length: MAX_APPS_PER_LABEL + 1 }, (_, index) =>
        app(`lib-${index}`, {
          category: "Developer Tools",
          subcategory: index % 2 ? "Languages & Runtimes" : "Build & Packaging",
        }),
      ),
      app("firefox", { category: "Web Browsers" }),
    ];
    expect([...broadLabels(apps)].toSorted()).toEqual(["Developer Tools", "To Classify"]);
  });
});

describe("searchProminence", () => {
  const none = new Set<string>();

  it("ranks a rated desktop app far above a command-line tool every system has", () => {
    const firefox = app("firefox", {
      popularity: 0.98,
      kind: "gui",
      iconUrl: "https://example.org/firefox.png",
      screenshots: ["https://example.org/1.png"],
      rating: { average: 4.5, count: 2444 },
      storeCollections: ["verified"],
      packages: [{ source: "flatpak-flathub", name: "Firefox" }],
    });
    const xz = app("xz", { popularity: 0.998 });
    expect(searchProminence(firefox, none)).toBe(99);
    expect(searchProminence(xz, none)).toBe(40);
  });

  it("counts ratings on a log scale, full at 1,000", () => {
    const scores = [10, 100, 1000, 50_000].map((count) =>
      searchProminence(app("x", { rating: { average: 4, count } }), none),
    );
    expect(scores).toEqual([9, 17, 25, 25]);
  });

  it("gives a must-have app the same bonus as a store's own collection", () => {
    expect(searchProminence(app("gimp"), new Set(["gimp"]))).toBe(5);
    expect(searchProminence(app("gimp", { storeCollections: ["featured"] }), none)).toBe(5);
    expect(searchProminence(app("gimp"), none)).toBe(0);
  });
});

describe("computeSearchSuggest", () => {
  it("lists the most prominent apps first, one per name, ties by id", () => {
    const apps = [
      app("b", { name: "Notes" }),
      app("a", { name: "notes" }),
      app("firefox", { name: "Firefox" }),
      app("c", { name: "Calc" }),
    ];
    const prominence = new Map([
      ["a", 10],
      ["b", 10],
      ["firefox", 99],
      ["c", 50],
    ]);
    expect(computeSearchSuggest(apps, prominence).map(([id]) => id)).toEqual(["firefox", "c", "a"]);
    expect(computeSearchSuggest(apps, prominence, { size: 2 })).toHaveLength(2);
  });

  it("gives each app the label of where it sits, and the first ones their icon", () => {
    const apps = [
      app("firefox", { name: "Firefox", category: "Web Browsers", iconUrl: "https://x/f.png" }),
      app("vlc", {
        name: "VLC",
        category: "Photo & Video",
        subcategory: "Video Players & Media Centers",
        iconUrl: "https://x/v.png",
      }),
      app("xz", { name: "xz", category: "To Classify" }),
      app("gimp", { name: "GIMP", category: "Graphics & Design", iconUrl: "https://x/g.png" }),
    ];
    const prominence = new Map([
      ["firefox", 99],
      ["vlc", 98],
      ["xz", 40],
      ["gimp", 30],
    ]);
    expect(computeSearchSuggest(apps, prominence, { size: 10, icons: 3 })).toEqual([
      ["firefox", "Firefox", "Web Browsers", "https://x/f.png"],
      ["vlc", "VLC", "Video Players & Media Centers", "https://x/v.png"],
      ["xz", "xz", ""],
      // Past the first three: no icon, whatever the app has.
      ["gimp", "GIMP", "Graphics & Design"],
    ]);
  });

  it("gives an app the terms picked for it, after its icon or an empty one", () => {
    const apps = [
      app("firefox", { name: "Firefox", category: "Web Browsers", iconUrl: "https://x/f.png" }),
      app("gimp", { name: "GIMP", category: "Graphics & Design" }),
      app("vlc", { name: "VLC", iconUrl: "https://x/v.png" }),
    ];
    const prominence = new Map([
      ["firefox", 99],
      ["gimp", 90],
      ["vlc", 80],
    ]);
    const pickedTerms = {
      firefox: ["browser", "navigateur", "browser"],
      gimp: ["photoshop"],
      missing: ["never listed"],
    };
    expect(computeSearchSuggest(apps, prominence, { pickedTerms })).toEqual([
      ["firefox", "Firefox", "Web Browsers", "https://x/f.png", ["browser", "navigateur"]],
      ["gimp", "GIMP", "Graphics & Design", "", ["photoshop"]],
      ["vlc", "VLC", "", "https://x/v.png"],
    ]);
  });
});
