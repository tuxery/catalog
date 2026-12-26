import { describe, expect, it } from "vitest";
import { TO_CLASSIFY } from "./category";
import {
  applyScreenshotOverrides,
  loadScreenshotOverrides,
  ScreenshotOverridesListSchema,
  type ScreenshotOverride,
} from "./screenshot-overrides";
import type { CatalogApp } from "./types";

const FLATHUB = ["https://flathub.example/1.png", "https://flathub.example/2.png"];
const FOUND = "https://example.org/shot.png";

function app(overrides: Partial<CatalogApp> = {}): CatalogApp {
  return {
    id: "example",
    name: "Example",
    shortDescription: "",
    category: TO_CLASSIFY,
    packages: [],
    dataConfidence: { score: 0, signals: [] },
    ...overrides,
  };
}

function sourced(): CatalogApp {
  return app({ screenshots: FLATHUB, screenshotsOrigin: { source: "flatpak-flathub" } });
}

function use(overrides: Partial<Extract<ScreenshotOverride, { action: "use" }>> = {}) {
  return {
    appId: "example",
    action: "use" as const,
    images: [FOUND],
    page: "https://example.org/",
    addedBy: "llm" as const,
    checkedOn: "2026-12-24",
    ...overrides,
  };
}

const hide = { appId: "example", action: "hide" as const, checkedOn: "2026-12-24", reason: "test" };

const SOURCE_VIDEO = "https://flathub.example/demo.webm";
const FOUND_VIDEO = "https://example.org/demo.mp4";

function video(overrides: Partial<Extract<ScreenshotOverride, { action: "video" }>> = {}) {
  return {
    appId: "example",
    action: "video" as const,
    videos: [FOUND_VIDEO],
    page: "https://example.org/",
    addedBy: "llm" as const,
    checkedOn: "2026-12-26",
    ...overrides,
  };
}

function valid(entries: unknown[]): boolean {
  return ScreenshotOverridesListSchema.safeParse(entries).success;
}

describe("applyScreenshotOverrides", () => {
  it("fills an app without screenshots with an LLM's find, marked automatic", () => {
    const bare = app();
    applyScreenshotOverrides([bare], [use()]);
    expect(bare.screenshots).toEqual([FOUND]);
    expect(bare.screenshotsOrigin).toEqual({ page: "https://example.org/", automatic: true });
  });

  it("drops the automatic mark once a human reviewed the find", () => {
    const bare = app();
    applyScreenshotOverrides([bare], [use({ reviewed: true })]);
    expect(bare.screenshotsOrigin).toEqual({ page: "https://example.org/" });
  });

  it("never lets an LLM's find replace a source's screenshots, reviewed or not", () => {
    const listed = sourced();
    applyScreenshotOverrides([listed], [use({ reviewed: true })]);
    expect(listed.screenshots).toEqual(FLATHUB);
    expect(listed.screenshotsOrigin).toEqual({ source: "flatpak-flathub" });
  });

  it("lets a human's pick replace a source's screenshots", () => {
    const listed = sourced();
    applyScreenshotOverrides([listed], [use({ addedBy: "human" })]);
    expect(listed.screenshots).toEqual([FOUND]);
    expect(listed.screenshotsOrigin).toEqual({ page: "https://example.org/" });
  });

  it("hides the listed images only, keeping the source's credit", () => {
    const listed = sourced();
    applyScreenshotOverrides([listed], [{ ...hide, images: FLATHUB.slice(0, 1) }]);
    expect(listed.screenshots).toEqual(FLATHUB.slice(1));
    expect(listed.screenshotsOrigin).toEqual({ source: "flatpak-flathub" });
  });

  it("hides every image when none is listed, leaving no credit behind", () => {
    const listed = sourced();
    applyScreenshotOverrides([listed], [hide]);
    expect(listed.screenshots).toBeUndefined();
    expect(listed.screenshotsOrigin).toBeUndefined();
  });

  it("fills the gap hidden images leave, whatever the entries' order", () => {
    const listed = sourced();
    applyScreenshotOverrides([listed], [use(), hide]);
    expect(listed.screenshots).toEqual([FOUND]);
  });

  it("follows an app whose id changed through its member packages", () => {
    const renamed = app({
      id: "org.example.Example",
      packages: [{ source: "deb-debian", name: "example", description: "", version: "1.0" }],
    });
    applyScreenshotOverrides([renamed], [use({ appId: "deb-debian:example" })]);
    expect(renamed.screenshots).toEqual([FOUND]);
  });

  it("gives an LLM's video to an app that has none, beside its source's screenshots", () => {
    const listed = sourced();
    applyScreenshotOverrides([listed], [video()]);
    expect(listed.videos).toEqual([FOUND_VIDEO]);
    expect(listed.screenshots).toEqual(FLATHUB);
    expect(listed.screenshotsOrigin).toEqual({ source: "flatpak-flathub" });
  });

  it("keeps a source's video over an LLM's find, and lets a human's pick replace it", () => {
    const found = app({ videos: [SOURCE_VIDEO] });
    applyScreenshotOverrides([found], [video()]);
    expect(found.videos).toEqual([SOURCE_VIDEO]);

    const picked = app({ videos: [SOURCE_VIDEO] });
    applyScreenshotOverrides([picked], [video({ addedBy: "human" })]);
    expect(picked.videos).toEqual([FOUND_VIDEO]);
  });

  it("changes nothing for a search without result or an id that no longer resolves", () => {
    const listed = sourced();
    applyScreenshotOverrides(
      [listed],
      [
        { appId: "example", action: "none", checkedOn: "2026-12-24" },
        use({ appId: "gone", addedBy: "human" }),
      ],
    );
    expect(listed).toEqual(sourced());
  });
});

describe("ScreenshotOverridesListSchema", () => {
  it("rejects a plain http image and two entries doing the same thing to one app", () => {
    expect(valid([use(), hide])).toBe(true);
    expect(valid([use({ images: ["http://example.org/shot.png"] })])).toBe(false);
    expect(valid([use(), use({ addedBy: "human" })])).toBe(false);
  });

  it("accepts videos beside images for one app, as https links only", () => {
    expect(valid([use(), video()])).toBe(true);
    expect(valid([video({ videos: ["http://example.org/demo.mp4"] })])).toBe(false);
    expect(valid([video(), video({ addedBy: "human" })])).toBe(false);
  });

  it("accepts the committed file", () => {
    expect(() => loadScreenshotOverrides()).not.toThrow();
  });
});
