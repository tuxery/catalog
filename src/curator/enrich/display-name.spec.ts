import { describe, expect, it } from "vitest";
import { TO_CLASSIFY } from "./category";
import { applyDisplayNames } from "./display-name";
import type { CatalogApp } from "./types";

function app(id: string, name: string): CatalogApp {
  return {
    id,
    name,
    shortDescription: "",
    category: TO_CLASSIFY,
    packages: [],
    dataConfidence: { score: 0, signals: [] },
  };
}

describe("applyDisplayNames", () => {
  it("renames the listed app only", () => {
    const gimp = app("gimp", "GNU Image Manipulation Program");
    const eog = app("eog", "Eye of GNOME");

    applyDisplayNames([gimp, eog], [{ appId: "gimp", name: "GIMP", reason: "test" }]);

    expect(gimp.name).toBe("GIMP");
    expect(eog.name).toBe("Eye of GNOME");
  });

  it("follows an app whose id moved, by the id one of its packages would give it", () => {
    const commander = app("invented-commander", "Invented Commander editor");
    commander.packages = [
      {
        source: "pacman-aur",
        name: "invented-commander-git",
        appId: "invented-commander-git",
        description: "",
        version: "1",
      },
    ];

    applyDisplayNames(
      [commander],
      [{ appId: "pacman-aur:invented-commander-git", name: "Invented Commander", reason: "test" }],
    );

    expect(commander.name).toBe("Invented Commander");
  });

  it("leaves a name the app's publisher stated on their page", () => {
    const notes = app("sample-notes", "Sample Notes");
    notes.packages = [
      {
        source: "tuxery",
        name: "Sample Notes",
        appId: "sample-notes",
        description: "",
        version: "unknown",
        page: { writtenBy: "publisher", named: true },
      },
    ];

    applyDisplayNames([notes], [{ appId: "sample-notes", name: "Notes", reason: "test" }]);

    expect(notes.name).toBe("Sample Notes");
  });

  it("skips an id that no longer resolves", () => {
    const gimp = app("gimp", "GNU Image Manipulation Program");
    applyDisplayNames([gimp], [{ appId: "gone", name: "Gone", reason: "test" }]);
    expect(gimp.name).toBe("GNU Image Manipulation Program");
  });
});
