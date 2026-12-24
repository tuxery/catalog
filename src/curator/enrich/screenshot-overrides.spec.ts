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

  it("accepts the committed file", () => {
    expect(() => loadScreenshotOverrides()).not.toThrow();
  });
});
