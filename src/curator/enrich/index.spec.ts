import { describe, expect, it } from "vitest";
import type { SourcedPackage } from "../../sources";
import type { MatchedApp } from "../match/group";
import { TO_CLASSIFY } from "./category";
import { aggregatePopularity, enrichApps, isGameToolDespiteGenre } from "./index";
import type { LlmClassificationEntry } from "./llm-classifications";

function pkg(overrides: Partial<SourcedPackage>): SourcedPackage {
  return {
    source: "flatpak-flathub",
    name: "Example",
    description: "An example package.",
    version: "1.0.0",
    ...overrides,
  };
}

/** The first enriched app, with only the LLM classifications injected (every other config file real). */
function withLlm(matched: MatchedApp[], entries: LlmClassificationEntry[]) {
  return enrichApps(
    matched,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    entries,
  )[0];
}

describe("enrichApps", () => {
  it("uses the sole package's fields for a single-source group", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:org.example.solo",
        packages: [
          pkg({
            name: "Solo",
            description: "The only source.",
            homepage: "https://example.com",
            appId: "org.example.solo",
          }),
        ],
      },
    ];

    const [app] = enrichApps(matched);

    expect(app).toMatchObject({
      id: "flathub:org.example.solo",
      name: "Solo",
      shortDescription: "The only source.",
      homepage: "https://example.com",
    });
    expect(app?.packages).toHaveLength(1);
  });

  it("uses SlackBuilds.org's directory only when nothing else gives a category, and its names last", () => {
    const [alone, shared] = enrichApps([
      {
        id: "slackbuilds:tapiir",
        packages: [pkg({ source: "slackbuilds", name: "tapiir", section: "slackbuilds/audio" })],
      },
      {
        id: "pacman-aur:zzz-example",
        packages: [
          pkg({ source: "pacman-aur", name: "zzz-example" }),
          pkg({ source: "guix", name: "python-zzz-example", section: "guix/mail" }),
        ],
      },
    ]);

    expect(alone?.category).toBe("Music & Audio");
    // Not "Developer Tools", what the `python-` name rule would say.
    expect(shared?.category).toBe("Email");
  });

  it("prefers Flathub over native sources for display fields", () => {
    const matched: MatchedApp[] = [
      {
        id: "aur:example",
        packages: [
          pkg({ source: "pacman-aur", name: "example", description: "terse packager description" }),
          pkg({
            source: "flatpak-flathub",
            name: "Example",
            description: "Human-readable summary.",
          }),
        ],
      },
    ];

    const [app] = enrichApps(matched);

    expect(app?.name).toBe("Example");
    expect(app?.shortDescription).toBe("Human-readable summary.");
    expect(app?.packages).toHaveLength(2);
  });

  it("prefers Snapcraft over other native sources when Flathub is absent", () => {
    const matched: MatchedApp[] = [
      {
        id: "aur:example",
        packages: [
          pkg({ source: "pacman-aur", name: "example", description: "terse" }),
          pkg({ source: "snap-snapcraft", name: "Example", description: "Snap summary." }),
        ],
      },
    ];

    const [app] = enrichApps(matched);

    expect(app?.name).toBe("Example");
    expect(app?.shortDescription).toBe("Snap summary.");
  });

  it("falls back to the first package when no priority source is present", () => {
    const matched: MatchedApp[] = [
      {
        id: "aur:example",
        packages: [
          pkg({ source: "pacman-aur", name: "example-aur", description: "aur desc" }),
          pkg({ source: "deb-debian", name: "example-debian", description: "debian desc" }),
        ],
      },
    ];

    const [app] = enrichApps(matched);

    expect(app?.name).toBe("example-aur");
  });

  it("names a group without a priority source as most sources do, not after an AUR variant", () => {
    const [app] = enrichApps([
      {
        id: "pacman-aur:waybar-git",
        packages: [
          pkg({ source: "pacman-aur", name: "waybar-active-last", flavors: ["active-last"] }),
          pkg({ source: "pacman-aur", name: "waybar-git", risk: "git" }),
          pkg({ source: "deb-debian", name: "waybar", homepage: undefined }),
          pkg({ source: "pacman-arch", name: "waybar", homepage: "https://waybar.example" }),
        ],
      },
    ]);

    expect(app?.name).toBe("waybar");
    expect(app?.homepage).toBe("https://waybar.example");
  });

  it("counts a name once per source, so one source's many packages don't outvote the others", () => {
    const [app] = enrichApps([
      {
        id: "pacman-aur:pass-git",
        packages: [
          pkg({ source: "nix-nixpkgs", name: "password-store" }),
          pkg({ source: "nix-nixpkgs", name: "password-store" }),
          pkg({ source: "nix-nixpkgs", name: "password-store" }),
          pkg({ source: "deb-debian", name: "pass" }),
          pkg({ source: "pacman-arch", name: "pass" }),
        ],
      },
    ]);

    expect(app?.name).toBe("pass");
  });

  it("falls back to a lower-priority source's description when the priority source's is blank", () => {
    const matched: MatchedApp[] = [
      {
        id: "appimage:Dygmalab/Bazecor",
        packages: [
          pkg({ source: "appimage", name: "Bazecor", description: "" }),
          pkg({
            source: "pacman-aur",
            name: "bazecor",
            description: "Graphical configurator for Dygma keyboards",
          }),
        ],
      },
    ];

    const [app] = enrichApps(matched);

    // Name/homepage still come from the priority source (appimage), only
    // the description falls back — see pickDescription's doc comment.
    expect(app?.name).toBe("Bazecor");
    expect(app?.shortDescription).toBe("Graphical configurator for Dygma keyboards");
  });

  it("uses an empty description when no package in the group has one", () => {
    const matched: MatchedApp[] = [
      {
        id: "appimage:example",
        packages: [pkg({ source: "appimage", name: "Example", description: "" })],
      },
    ];

    const [app] = enrichApps(matched);

    expect(app?.shortDescription).toBe("");
  });

  it("sets kind to gui when any member package has hasDesktopFile", () => {
    const matched: MatchedApp[] = [
      {
        id: "fedora:0ad",
        packages: [
          pkg({ source: "pacman-aur", name: "0ad" }),
          pkg({ source: "rpm-fedora", name: "0ad", hasDesktopFile: true }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.kind).toBe("gui");
  });

  it("leaves kind undefined when no member package has hasDesktopFile evidence", () => {
    const matched: MatchedApp[] = [
      {
        id: "aur:example",
        packages: [pkg({ source: "pacman-aur", name: "example" })],
      },
    ];

    expect(enrichApps(matched)[0]?.kind).toBeUndefined();
  });

  it("sets kind to gui from Debian/Ubuntu's Section heuristic when no hasDesktopFile evidence exists", () => {
    const matched: MatchedApp[] = [
      {
        id: "debian:abiword",
        packages: [pkg({ source: "deb-debian", name: "abiword", section: "editors" })],
      },
    ];

    expect(enrichApps(matched)[0]?.kind).toBe("gui");
  });

  it("does not apply the Debian/Ubuntu Section heuristic to other sources reusing the same section slot", () => {
    const matched: MatchedApp[] = [
      {
        id: "gentoo:example",
        packages: [pkg({ source: "ebuild-gentoo", name: "example", section: "games-strategy" })],
      },
    ];

    expect(enrichApps(matched)[0]?.kind).toBeUndefined();
  });

  it("sets contentType to game from Flathub/AppCenter's direct hasGameCategory signal", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:0ad",
        packages: [pkg({ source: "flatpak-flathub", name: "0 A.D.", hasGameCategory: true })],
      },
    ];

    expect(enrichApps(matched)[0]?.contentType).toBe("game");
  });

  it("sets contentType to game from the Section-based heuristic when no hasGameCategory evidence exists", () => {
    const matched: MatchedApp[] = [
      {
        id: "gentoo:0ad",
        packages: [pkg({ source: "ebuild-gentoo", name: "0ad", section: "games-strategy" })],
      },
    ];

    expect(enrichApps(matched)[0]?.contentType).toBe("game");
  });

  it("overrides contentType to undefined (app) when Game co-occurs with a tool category and no game genre resolves", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:heroic",
        packages: [
          pkg({
            source: "flatpak-flathub",
            name: "Heroic",
            description: "Play Epic, GOG and Amazon Games",
            categories: ["Game", "PackageManager"],
            hasGameCategory: true,
          }),
        ],
      },
    ];

    const app = enrichApps(matched)[0];
    expect(app?.contentType).toBeUndefined();
    expect(app?.category).toBe("Gaming Tools");
  });

  it("does not override contentType when Game co-occurs with a real game-genre category", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          pkg({
            source: "flatpak-flathub",
            name: "Example",
            categories: ["Game", "StrategyGame", "Utility"],
            hasGameCategory: true,
          }),
        ],
      },
    ];

    const app = enrichApps(matched)[0];
    expect(app?.contentType).toBe("game");
    expect(app?.category).toBe("Strategy");
  });

  it("overrides contentType to undefined (app) when a game-tagged package's own description names a game-adjacent tool", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:some-emulator",
        packages: [
          pkg({
            source: "flatpak-flathub",
            name: "Some Emulator",
            description: "A Super Nintendo emulator",
            hasGameCategory: true,
          }),
        ],
      },
    ];

    const app = enrichApps(matched)[0];
    expect(app?.contentType).toBeUndefined();
    expect(app?.category).toBe("Gaming Tools");
  });

  it("overrides contentType to undefined (app) when the tool phrase is only in the name, not the description", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:anime-game-launcher",
        packages: [
          pkg({
            source: "flatpak-flathub",
            name: "An Anime Game Launcher",
            description: "Play your favorite anime game on Linux",
            hasGameCategory: true,
          }),
        ],
      },
    ];

    const app = enrichApps(matched)[0];
    expect(app?.contentType).toBeUndefined();
  });

  it("leaves contentType undefined when no member package has game evidence", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [pkg({ source: "flatpak-flathub", name: "example", hasGameCategory: false })],
      },
    ];

    expect(enrichApps(matched)[0]?.contentType).toBeUndefined();
  });

  it("sets contentType to game from exact package-name literal evidence when no other signal applies", () => {
    const matched: MatchedApp[] = [
      {
        id: "deb-debian:junior-games-net",
        packages: [
          pkg({
            source: "deb-debian",
            name: "junior-games-net",
            description: "Debian Jr. Network Games",
            section: "metapackages",
            hasGameCategory: false,
          }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.contentType).toBe("game");
  });

  it("sets appStoreFrontend to true when a member package is on the hand-curated list, undefined otherwise", () => {
    const frontend: MatchedApp[] = [
      {
        id: "deb-debian:gnome-software",
        packages: [pkg({ source: "deb-debian", name: "gnome-software" })],
      },
    ];
    const notFrontend: MatchedApp[] = [
      { id: "flathub:firefox", packages: [pkg({ source: "flatpak-flathub", name: "Firefox" })] },
    ];

    expect(enrichApps(frontend)[0]?.appStoreFrontend).toBe(true);
    expect(enrichApps(notFrontend)[0]?.appStoreFrontend).toBeUndefined();
  });

  it("sets compatibilityWarnings, scoped to the affected source only, when a member package is on the hand-curated list", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:boxes",
        packages: [
          pkg({ source: "snap-snapcraft", name: "GNOME Boxes" }),
          pkg({ source: "flatpak-flathub", name: "Boxes" }),
          pkg({ source: "deb-debian", name: "gnome-boxes" }),
        ],
      },
    ];

    const warnings = enrichApps(matched)[0]?.compatibilityWarnings;
    expect(warnings).toHaveLength(2);
    const sources = warnings?.map((w) => w.source) ?? [];
    // oxlint-disable-next-line unicorn/no-array-sort -- `sources` is a fresh array; toSorted needs ES2023 lib
    expect(sources.sort()).toEqual(["flatpak-flathub", "snap-snapcraft"]);
    // The unaffected deb-debian source shouldn't carry a warning of its own.
    expect(warnings?.some((w) => w.source === "deb-debian")).toBe(false);
  });

  it("leaves compatibilityWarnings undefined for an app with no known issue", () => {
    const matched: MatchedApp[] = [
      { id: "flathub:firefox", packages: [pkg({ source: "flatpak-flathub", name: "Firefox" })] },
    ];

    expect(enrichApps(matched)[0]?.compatibilityWarnings).toBeUndefined();
  });

  it("evaluates kind and contentType independently — a GUI app group isn't assumed to be a game", () => {
    const matched: MatchedApp[] = [
      {
        id: "fedora:gimp",
        packages: [pkg({ source: "rpm-fedora", name: "gimp", hasDesktopFile: true })],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.kind).toBe("gui");
    expect(app?.contentType).toBeUndefined();
  });

  it("carries the full packages array through unchanged", () => {
    const packages = [
      pkg({ source: "flatpak-flathub", appId: "org.example.a" }),
      pkg({ source: "snap-snapcraft", appId: "example" }),
    ];
    const matched: MatchedApp[] = [{ id: "flathub:org.example.a", packages }];

    const [app] = enrichApps(matched);

    expect(app?.packages).toBe(packages);
  });

  it("sets category from the representative package's categories", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:gimp",
        packages: [pkg({ source: "flatpak-flathub", name: "GIMP", categories: ["Graphics"] })],
      },
    ];

    expect(enrichApps(matched)[0]?.category).toBe("Graphics & Design");
  });

  it("falls back to a non-representative package's categories when the representative has none", () => {
    // AppCenter isn't in SOURCE_PRIORITY, so Snapcraft wins as
    // representative here — but only AppCenter carries category data.
    const matched: MatchedApp[] = [
      {
        id: "snap:example",
        packages: [
          pkg({ source: "snap-snapcraft", name: "example" }),
          pkg({ source: "flatpak-appcenter", name: "example", categories: ["Office"] }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.category).toBe("Productivity");
  });

  it("falls back to To Classify when no member package has category data", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];

    expect(enrichApps(matched)[0]?.category).toBe(TO_CLASSIFY);
  });

  it("falls back to To Classify for a Game-tagged package with no recognized genre", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          pkg({
            source: "flatpak-flathub",
            name: "example",
            hasGameCategory: true,
            categories: ["Game"],
          }),
        ],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.contentType).toBe("game");
    expect(app?.category).toBe(TO_CLASSIFY);
  });

  it("draws the display name from the vendor's own repo over a packager-style name", () => {
    const matched: MatchedApp[] = [
      {
        id: "pacman-aur:brave-origin-beta-bin",
        packages: [
          pkg({ source: "pacman-aur", name: "brave-origin-beta-bin", description: "" }),
          pkg({ source: "vendor-repos", name: "Brave Origin", description: "The web browser" }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.name).toBe("Brave Origin");
  });

  it("applies a stored LLM classification to an app the heuristics left unclassified", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];
    const llmClassifications: LlmClassificationEntry[] = [
      {
        id: "aur:example",
        type: "app",
        category: "Utilities",
        confidence: "high",
        reason: "test fixture",
        model: "test",
      },
    ];

    const app = enrichApps(
      matched,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      llmClassifications,
    )[0];
    expect(app?.category).toBe("Utilities");
  });

  it("lets a stored LLM `game` entry turn a non-game app into a game", () => {
    // The entry's own `type` is the LLM's game-or-app verdict: `game` on an
    // app the heuristics left unclassified makes it a game.
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];
    const llmClassifications: LlmClassificationEntry[] = [
      {
        id: "aur:example",
        type: "game",
        category: "Strategy",
        confidence: "high",
        reason: "test fixture",
        model: "test",
      },
    ];

    const app = enrichApps(
      matched,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      llmClassifications,
    )[0];
    expect(app?.category).toBe("Strategy");
    expect(app?.contentType).toBe("game");
  });

  it("lets a stored LLM `app` entry turn a game-flagged app into a non-game", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          pkg({
            source: "flatpak-flathub",
            name: "example",
            hasGameCategory: true,
            categories: ["Game"],
          }),
        ],
      },
    ];
    const llmClassifications: LlmClassificationEntry[] = [
      {
        id: "flathub:example",
        type: "app",
        category: "System Tools",
        confidence: "medium",
        reason: "test fixture",
        model: "test",
      },
    ];

    const app = enrichApps(
      matched,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      llmClassifications,
    )[0];
    expect(app?.category).toBe("System Tools");
    expect(app?.contentType).toBeUndefined();
  });

  it("ignores a stored LLM classification the LLM itself rated low-confidence", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];
    const llmClassifications: LlmClassificationEntry[] = [
      {
        id: "aur:example",
        type: "app",
        category: "Utilities",
        confidence: "low",
        reason: "test fixture",
        model: "test",
      },
    ];

    const app = enrichApps(
      matched,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      llmClassifications,
    )[0];
    expect(app?.category).toBe(TO_CLASSIFY);
  });

  describe("LLM precedence: upstream categories > LLM > heuristics", () => {
    const fixture = { reason: "test fixture", model: "test" } as const;
    // A category-rules.json name match (→ Utilities) with no upstream
    // categories: an app decided by in-house heuristics alone.
    const heuristicApp: MatchedApp[] = [
      {
        id: "aur:proton-cachyos-native",
        packages: [pkg({ source: "pacman-aur", name: "proton-cachyos-native" })],
      },
    ];

    it("keeps an upstream game genre against an LLM `app` verdict", () => {
      const app = withLlm(
        [
          {
            id: "flathub:example",
            packages: [
              pkg({
                source: "flatpak-flathub",
                name: "example",
                hasGameCategory: true,
                categories: ["Game", "ArcadeGame"],
              }),
            ],
          },
        ],
        [
          {
            id: "flathub:example",
            type: "app",
            category: "Utilities",
            confidence: "high",
            ...fixture,
          },
        ],
      );
      expect(app?.contentType).toBe("game");
      expect(app?.category).toBe("Arcade");
    });

    it("lets an LLM `game` verdict override a heuristics-only app", () => {
      const app = withLlm(heuristicApp, [
        {
          id: "aur:proton-cachyos-native",
          type: "game",
          category: "Strategy",
          confidence: "medium",
          ...fixture,
        },
      ]);
      expect(app?.contentType).toBe("game");
      expect(app?.category).toBe("Strategy");
    });

    it("keeps the rule-based category when the LLM confirms the type", () => {
      const app = withLlm(heuristicApp, [
        {
          id: "aur:proton-cachyos-native",
          type: "app",
          category: "System Tools",
          confidence: "high",
          ...fixture,
        },
      ]);
      expect(app?.contentType).toBeUndefined();
      expect(app?.category).toBe("Gaming Tools");
    });

    it("hides an app the LLM calls a library with high confidence, even with upstream categories", () => {
      const app = withLlm(
        [
          {
            id: "flathub:libfoo",
            packages: [pkg({ source: "flatpak-flathub", name: "libfoo", categories: ["Science"] })],
          },
        ],
        [{ id: "flathub:libfoo", type: "library", confidence: "high", ...fixture }],
      );
      expect(app?.excluded).toBe("library");
      expect(app?.category).toBe("Science");
    });

    describe("a verdict inherited from a member package", () => {
      const common = pkg({
        source: "deb-debian",
        name: "example3-common",
        appId: "example3-common",
        description: "Shared files for Example",
      });
      const hides: LlmClassificationEntry = {
        id: "deb-debian:example3-common",
        type: "other",
        confidence: "high",
        ...fixture,
      };

      it("hides a group with no formal evidence of being an application", () => {
        const app = withLlm(
          [{ id: "example", packages: [common, pkg({ source: "pacman-arch", name: "example" })] }],
          [hides],
        );
        expect(app?.excluded).toBe("other");
      });

      it("doesn't hide a group one of whose packages ships a desktop file", () => {
        const app = withLlm(
          [
            {
              id: "example",
              packages: [
                common,
                pkg({ source: "pacman-arch", name: "example", hasDesktopFile: true }),
              ],
            },
          ],
          [hides],
        );
        expect(app?.excluded).toBeUndefined();
      });

      it("doesn't hide a group one of whose packages is an AppStream desktop application", () => {
        const app = withLlm(
          [
            {
              id: "example",
              packages: [
                common,
                pkg({
                  source: "deb-debian-appstream",
                  name: "Example",
                  formal: { componentType: "desktop-application" },
                }),
              ],
            },
          ],
          [hides],
        );
        expect(app?.excluded).toBeUndefined();
      });

      it("still hides on the group's own verdict, whatever the evidence", () => {
        const app = withLlm(
          [
            {
              id: "example",
              packages: [
                common,
                pkg({ source: "pacman-arch", name: "example", hasDesktopFile: true }),
              ],
            },
          ],
          [{ id: "example", type: "library", confidence: "high", ...fixture }],
        );
        expect(app?.excluded).toBe("library");
      });

      it("prefers a member's `app` or `game` verdict over another member's `other`", () => {
        const app = withLlm(
          [
            {
              id: "example",
              packages: [common, pkg({ source: "pacman-arch", name: "example", appId: "example" })],
            },
          ],
          [
            hides,
            {
              id: "pacman-arch:example",
              type: "game",
              category: "Strategy",
              confidence: "high",
              ...fixture,
            },
          ],
        );
        expect(app?.excluded).toBeUndefined();
        expect(app?.contentType).toBe("game");
      });
    });

    it("leaves an app visible under its deterministic type when `library`/`other` is only medium", () => {
      const app = withLlm(heuristicApp, [
        { id: "aur:proton-cachyos-native", type: "other", confidence: "medium", ...fixture },
      ]);
      expect(app?.excluded).toBeUndefined();
      expect(app?.category).toBe("Gaming Tools");
    });
  });

  it("falls back to a category-rules.json name-pattern match when no member package has any category data", () => {
    const matched: MatchedApp[] = [
      {
        id: "aur:proton-cachyos-native",
        packages: [pkg({ source: "pacman-aur", name: "proton-cachyos-native" })],
      },
    ];

    expect(enrichApps(matched)[0]?.category).toBe("Gaming Tools");
  });

  it("prefers real upstream category data over a category-rules.json name match", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:proton-something",
        packages: [
          pkg({ source: "flatpak-flathub", name: "proton-something", categories: ["Science"] }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.category).toBe("Science");
  });

  it("does not apply a category-rules.json name match to a game — the ruleset only ever holds app-taxonomy labels", () => {
    const matched: MatchedApp[] = [
      {
        id: "aur:proton-game",
        packages: [pkg({ source: "pacman-aur", name: "proton-game", hasGameCategory: true })],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.contentType).toBe("game");
    expect(app?.category).toBe(TO_CLASSIFY);
  });

  it("falls back to a Debian/Ubuntu Section-based category when no upstream category and no category-rules.json name match exist", () => {
    const matched: MatchedApp[] = [
      {
        id: "debian:obs-studio",
        packages: [pkg({ source: "deb-debian", name: "OBS Studio", section: "video" })],
      },
    ];

    expect(enrichApps(matched)[0]?.category).toBe("Photo & Video");
  });

  it("prefers a category-rules.json name match over a Debian Section-based one", () => {
    const matched: MatchedApp[] = [
      {
        id: "deb-debian:proton-something",
        packages: [pkg({ source: "deb-debian", name: "proton-something", section: "video" })],
      },
    ];

    expect(enrichApps(matched)[0]?.category).toBe("Gaming Tools");
  });

  it("does not apply a Debian Section-based category match to a game", () => {
    const matched: MatchedApp[] = [
      {
        id: "deb-debian:example-game",
        packages: [
          pkg({ source: "deb-debian", name: "example", section: "video", hasGameCategory: true }),
        ],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.contentType).toBe("game");
    expect(app?.category).toBe(TO_CLASSIFY);
  });

  it("maps a Game-tagged package's genre through the game taxonomy, not the app one", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example-strategy",
        packages: [
          pkg({
            source: "flatpak-flathub",
            name: "example",
            hasGameCategory: true,
            categories: ["Game", "StrategyGame"],
          }),
        ],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.contentType).toBe("game");
    expect(app?.category).toBe("Strategy");
  });

  it("falls back to a Gentoo games-* subcategory genre when no upstream genre exists", () => {
    const matched: MatchedApp[] = [
      {
        id: "gentoo:gnubg",
        packages: [pkg({ source: "ebuild-gentoo", name: "gnubg", section: "games-board" })],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.contentType).toBe("game");
    expect(app?.category).toBe("Board & Cards");
  });

  it("does not apply a Gentoo games-* genre fallback to a non-game app", () => {
    const matched: MatchedApp[] = [
      {
        id: "gentoo:example",
        packages: [pkg({ source: "ebuild-gentoo", name: "example", section: "media-sound" })],
      },
    ];

    // media-sound isn't a games-* section, so gameGenreFromGentooSection
    // never applies regardless — this app should resolve through the
    // Gentoo app-category fallback instead.
    expect(enrichApps(matched)[0]?.category).toBe("Music & Audio");
  });

  it("sets iconUrl, license, developer, longDescription, screenshots, languages, changelog, and approxSizeBytes from the representative package", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          pkg({
            source: "flatpak-flathub",
            iconUrl: "https://dl.flathub.org/media/example/icon.png",
            license: "GPL-3.0+",
            developer: "Example Team",
            longDescription: "A longer description.",
            screenshots: ["https://dl.flathub.org/media/example/1.png"],
            languages: ["en_US", "fr"],
            changelog: "Fixed a crash on startup.",
            approxSizeBytes: 125_546_324,
          }),
        ],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.iconUrl).toBe("https://dl.flathub.org/media/example/icon.png");
    expect(app?.license).toBe("GPL-3.0+");
    expect(app?.developer).toBe("Example Team");
    expect(app?.longDescription).toBe("A longer description.");
    expect(app?.screenshots).toEqual(["https://dl.flathub.org/media/example/1.png"]);
    expect(app?.languages).toEqual(["en_US", "fr"]);
    expect(app?.changelog).toBe("Fixed a crash on startup.");
    expect(app?.approxSizeBytes).toBe(125_546_324);
  });

  it("falls back to a non-representative package's rich fields, same as category — AppCenter isn't in SOURCE_PRIORITY either", () => {
    const matched: MatchedApp[] = [
      {
        id: "snap:example",
        packages: [
          pkg({ source: "snap-snapcraft", name: "example" }),
          pkg({
            source: "flatpak-appcenter",
            name: "example",
            license: "MIT",
            developer: "AppCenter Dev",
          }),
        ],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.license).toBe("MIT");
    expect(app?.developer).toBe("AppCenter Dev");
  });

  it("leaves rich fields undefined when no member package has them, never guessed", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];

    const [app] = enrichApps(matched);
    expect(app?.iconUrl).toBeUndefined();
    expect(app?.license).toBeUndefined();
    expect(app?.developer).toBeUndefined();
    expect(app?.longDescription).toBeUndefined();
    expect(app?.screenshots).toBeUndefined();
    expect(app?.languages).toBeUndefined();
    expect(app?.changelog).toBeUndefined();
  });

  it("leaves screenshots/languages undefined (not an empty array) when a member package's array is empty", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [pkg({ source: "flatpak-flathub", screenshots: [], languages: [] })],
      },
    ];

    const [app] = enrichApps(matched);
    expect(app?.screenshots).toBeUndefined();
    expect(app?.languages).toBeUndefined();
  });

  it("combines every member package's rating into one count-weighted average", () => {
    const matched: MatchedApp[] = [
      {
        id: "gog:lantern-keep",
        packages: [
          pkg({ source: "gog", rating: { average: 4, count: 100 } }),
          pkg({ source: "lutris", rating: { average: 2, count: 50 } }),
        ],
      },
    ];

    // (4*100 + 2*50) / 150 = 3.333...
    expect(enrichApps(matched)[0]?.rating).toEqual({ average: 500 / 150, count: 150 });
  });

  it("counts a store listing's rating and installs once, however many branches it has (real case: org.winehq.Wine)", () => {
    const branch = (version: string) =>
      pkg({
        source: "flatpak-flathub",
        appId: "org.winehq.Wine",
        version,
        rating: { average: 2.7, count: 864 },
        installsTotal: 1_433_333,
        installsLast7Days: 5_643,
      });
    const matched: MatchedApp[] = [
      {
        id: "org.winehq.Wine",
        packages: [
          branch("11.0"),
          branch("8.0.2"),
          branch("7.0"),
          pkg({ source: "snap-snapcraft", appId: "wine", rating: { average: 4, count: 136 } }),
        ],
      },
    ];

    const app = enrichApps(matched)[0];
    expect(app?.rating?.count).toBe(1000);
    expect(app?.rating?.average).toBeCloseTo((2.7 * 864 + 4 * 136) / 1000);
    expect(app?.installsTotal).toBe(1_433_333);
    expect(app?.installsLast7Days).toBe(5_643);
  });

  it("counts ODRS's votes once when Flathub and AppCenter both carry them (real case: AppEditor)", () => {
    const matched: MatchedApp[] = [
      {
        id: "com.github.donadigo.appeditor",
        packages: [
          pkg({ source: "flatpak-flathub", rating: { average: 3.08, count: 26 } }),
          pkg({ source: "flatpak-appcenter", rating: { average: 3.08, count: 26 } }),
          pkg({ source: "gog", rating: { average: 5, count: 4 } }),
        ],
      },
    ];

    const app = enrichApps(matched)[0];
    expect(app?.rating?.count).toBe(30);
    expect(app?.rating?.average).toBeCloseTo((3.08 * 26 + 5 * 4) / 30);
  });

  it("leaves rating undefined when no member package has one, never a synthetic 0", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];

    expect(enrichApps(matched)[0]?.rating).toBeUndefined();
  });

  it("ignores a rating with a zero count rather than folding it into the average", () => {
    const matched: MatchedApp[] = [
      {
        id: "gog:example",
        packages: [pkg({ source: "gog", rating: { average: 0, count: 0 } })],
      },
    ];

    expect(enrichApps(matched)[0]?.rating).toBeUndefined();
  });

  it("averages the best three sources' popularity, a missing one counting as 0.5", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          pkg({ source: "flatpak-flathub", popularity: 1 }),
          pkg({ source: "pacman-aur", popularity: 0.8 }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.popularity).toBeCloseTo((1 + 0.8 + 0.5) / 3);
  });

  it("ranks an app popular in several sources above one scored by a single source", () => {
    const broad = aggregatePopularity([
      pkg({ source: "pacman-arch", popularity: 0.95 }),
      pkg({ source: "deb-debian", popularity: 0.9 }),
      pkg({ source: "deb-debian", popularity: 0.1 }),
      pkg({ source: "flatpak-flathub", popularity: 0.92 }),
      pkg({ source: "nix-nixpkgs", popularity: 0.2 }),
    ]);
    const single = aggregatePopularity([pkg({ source: "pacman-aur", popularity: 0.999 })]);

    expect(broad).toBeCloseTo((0.95 + 0.92 + 0.9) / 3);
    expect(single).toBeCloseTo((0.999 + 0.5 + 0.5) / 3);
    expect(broad).toBeGreaterThan(single as number);
  });

  it("leaves popularity undefined when no member package has a score", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];

    expect(enrichApps(matched)[0]?.popularity).toBeUndefined();
  });

  it("unions store-collection tags across member packages, deduplicated", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          pkg({ source: "flatpak-flathub", storeCollections: ["verified", "recently-updated"] }),
          pkg({ source: "snap-snapcraft", storeCollections: ["featured", "verified"] }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.storeCollections).toEqual([
      "verified",
      "recently-updated",
      "featured",
    ]);
  });

  it("leaves storeCollections undefined when no member package has any tag", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];

    expect(enrichApps(matched)[0]?.storeCollections).toBeUndefined();
  });

  it("picks the most recent lastUpdated across member packages, not the highest-priority source's", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          // flatpak-flathub outranks flatpak-appcenter in source priority,
          // but its date here is the *older* one — the max must win, not
          // pickField's usual priority pick.
          pkg({ source: "flatpak-flathub", lastUpdated: "2026-01-01T00:00:00.000Z" }),
          pkg({ source: "flatpak-appcenter", lastUpdated: "2026-08-10T00:00:00.000Z" }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.lastUpdated).toBe("2026-08-10T00:00:00.000Z");
  });

  it("leaves lastUpdated undefined when no member package has one", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];

    expect(enrichApps(matched)[0]?.lastUpdated).toBeUndefined();
  });

  it("sums installsTotal and installsLast7Days across member packages, unlike popularity's mean", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          pkg({
            source: "flatpak-flathub",
            installsTotal: 1_000_000,
            installsLast7Days: 5_000,
          }),
          pkg({ source: "flatpak-appcenter", installsTotal: 200_000, installsLast7Days: 800 }),
        ],
      },
    ];

    const app = enrichApps(matched)[0];
    expect(app?.installsTotal).toBe(1_200_000);
    expect(app?.installsLast7Days).toBe(5_800);
  });

  it("keeps the stable listing's installs when a beta row of the same listing follows it", () => {
    const matched: MatchedApp[] = [
      {
        id: "flathub:example",
        packages: [
          pkg({ source: "flatpak-flathub", appId: "org.example.App", installsTotal: 1_000_000 }),
          pkg({ source: "flatpak-flathub", appId: "org.example.App", risk: "beta" }),
        ],
      },
    ];

    expect(enrichApps(matched)[0]?.installsTotal).toBe(1_000_000);
  });

  it("leaves installsTotal/installsLast7Days undefined when no member package reports either", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];

    const app = enrichApps(matched)[0];
    expect(app?.installsTotal).toBeUndefined();
    expect(app?.installsLast7Days).toBeUndefined();
  });

  it("applies injected suite overrides across the whole enriched batch", () => {
    const matched: MatchedApp[] = [
      { id: "flatpak-flathub:org.example.Suite", packages: [pkg({ name: "Suite" })] },
      {
        id: "deb-debian:suite-writer",
        packages: [pkg({ source: "deb-debian", name: "suite-writer" })],
      },
    ];

    const apps = enrichApps(matched, [
      {
        suiteId: "example-suite",
        suiteName: "Example Suite",
        mainAppId: "flatpak-flathub:org.example.Suite",
        components: [{ appId: "deb-debian:suite-writer", name: "Example Writer" }],
        reason: "test",
      },
    ]);

    expect(apps.find((app) => app.id === "flatpak-flathub:org.example.Suite")?.suite?.role).toBe(
      "main",
    );
    expect(apps.find((app) => app.id === "deb-debian:suite-writer")?.suite?.role).toBe("component");
  });

  it("leaves suite undefined when no override is passed (defaults to the real overrides file, which won't match synthetic ids)", () => {
    const matched: MatchedApp[] = [
      { id: "aur:example", packages: [pkg({ source: "pacman-aur", name: "example" })] },
    ];

    expect(enrichApps(matched)[0]?.suite).toBeUndefined();
  });
});

describe("game launchers carrying game genres", () => {
  it("files Prism Launcher, tagged with genres and PackageManager, as a Gaming Tools app", () => {
    const [app] = enrichApps([
      {
        id: "org.prismlauncher.PrismLauncher",
        packages: [
          pkg({
            name: "Prism Launcher",
            description:
              "Custom Minecraft Launcher to easily manage multiple Minecraft installations at once",
            categories: ["Game", "ActionGame", "AdventureGame", "Simulation", "PackageManager"],
            hasGameCategory: true,
          }),
        ],
      },
    ]);
    expect(app?.contentType).toBeUndefined();
    expect(app?.category).toBe("Gaming Tools");
  });

  it("keeps a game whose own launcher it is", () => {
    const [app] = enrichApps([
      {
        id: "openrsc",
        packages: [
          pkg({
            name: "OpenRSC",
            description: "Launcher for OpenRSC Servers",
            categories: ["Game", "RolePlaying"],
            hasGameCategory: true,
          }),
        ],
      },
    ]);
    expect(app?.contentType).toBe("game");
  });
});

const withKeys = (...categories: string[]) => [pkg({ categories }), pkg({})];

describe("isGameToolDespiteGenre", () => {
  it("takes an emulator its store tags Emulator out of the games, whatever member carries the key", () => {
    expect(
      isGameToolDespiteGenre(
        withKeys("Game", "ArcadeGame", "Emulator"),
        "MAME is a multi-purpose emulation framework.",
      ),
    ).toBe(true);
    expect(
      isGameToolDespiteGenre(
        withKeys("Game", "Emulator"),
        "Interpreter for numerous adventure games",
      ),
    ).toBe(true);
  });

  it("keeps a game that only carries a stray Emulator key", () => {
    expect(
      isGameToolDespiteGenre(
        withKeys("Game", "Simulation", "Emulator"),
        "Open source simulation game based upon Transport Tycoon Deluxe",
      ),
    ).toBe(false);
  });

  it("takes an editor or a server for a game out, not a game's installer", () => {
    expect(isGameToolDespiteGenre([pkg({})], "Ruleset editor for the Freeciv game")).toBe(true);
    expect(isGameToolDespiteGenre([pkg({})], "Server component for the Freeciv game")).toBe(true);
    expect(isGameToolDespiteGenre([pkg({})], "An installer for the GOG version of the game.")).toBe(
      false,
    );
  });
});
