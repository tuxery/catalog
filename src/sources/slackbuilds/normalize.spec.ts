import { describe, expect, it } from "vitest";
import { normalize } from "./normalize";
import type { SlackBuildsCacheEntry } from "./types";

const entry = (overrides: Partial<SlackBuildsCacheEntry>): SlackBuildsCacheEntry => ({
  name: "thonny",
  category: "python",
  version: "4.1.7",
  summary: "simple Python IDE",
  ...overrides,
});

describe("slackbuilds normalize", () => {
  it("maps a cache entry to a SourcedPackage, the directory as a prefixed section", () => {
    expect(normalize([entry({ homepage: "https://thonny.org/", hasDesktopFile: true })])).toEqual([
      {
        source: "slackbuilds",
        name: "thonny",
        description: "simple Python IDE",
        version: "4.1.7",
        appId: "thonny",
        homepage: "https://thonny.org/",
        section: "slackbuilds/python",
        hasDesktopFile: true,
      },
    ]);
  });

  it("reads a game from its menu entry, not an emulator or a tool", () => {
    const [game, emulator, tool] = normalize([
      entry({ desktopCategories: ["Game", "ArcadeGame"] }),
      entry({ desktopCategories: ["Game", "Emulator"] }),
      entry({ desktopCategories: ["Qt", "Utility"] }),
    ]);
    expect(game?.hasGameCategory).toBe(true);
    expect(emulator?.hasGameCategory).toBeUndefined();
    expect(tool?.hasGameCategory).toBeUndefined();
    // Not upstream categories: they'd outrank the LLM's verdict.
    expect(game?.categories).toBeUndefined();
  });

  it("reads the build a name's suffix declares", () => {
    const [bin, legacy, nightly, opt, plain] = normalize(
      ["fzf-bin", "love-legacy072", "mupen64plus-nightly", "cmake-opt", "robin"].map((name) =>
        entry({ name }),
      ),
    );
    expect(bin).toMatchObject({ flavors: ["bin"], provenance: "community-repack" });
    expect(legacy?.track).toBe("legacy");
    expect(nightly?.risk).toBe("nightly");
    expect(opt?.flavors).toEqual(["opt"]);
    expect(plain?.flavors).toBeUndefined();
  });
});
