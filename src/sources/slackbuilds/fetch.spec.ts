import { describe, expect, it } from "vitest";
import { mapSlackBuild, parseDesktopCategories, parseSummary } from "./fetch";

const INFO = `PRGNAM="0ad"
VERSION="0.27.0"
HOMEPAGE="https://play0ad.com/"
DOWNLOAD="https://releases.example/0ad-0.27.0-unix-build.tar.xz \\
          https://releases.example/extra.tar.xz"
MD5SUM="eed38373348856d4af17aed31e7e02f7"
DOWNLOAD_x86_64=""
MD5SUM_x86_64=""
REQUIRES="0ad-data enet"
MAINTAINER="Some Person"
EMAIL="someone@example.org"
`;

const SLACK_DESC = `# HOW TO EDIT THIS FILE:
   |-----handy-ruler------------------------------------------------------|
0ad: 0ad (RTS Game of Ancient Warfare)
0ad:
0ad: 0 A.D. is a free, open-source, cross-platform strategy game.
`;

describe("parseSummary", () => {
  it("takes what the first line says between parentheses", () => {
    expect(parseSummary("0ad", SLACK_DESC)).toBe("RTS Game of Ancient Warfare");
  });

  it("keeps nested parentheses, and the whole line when there are none", () => {
    expect(parseSummary("zubr", "zubr: zubr (LALR(1) parser generator)\n")).toBe(
      "LALR(1) parser generator",
    );
    expect(parseSummary("foo", "foo: a tool\n")).toBe("a tool");
    expect(parseSummary("foo", "")).toBe("");
  });
});

describe("parseDesktopCategories", () => {
  it("reads every file's Categories, without duplicates or empty values", () => {
    expect(
      parseDesktopCategories([
        "[Desktop Entry]\nCategories=Game;ArcadeGame;\n",
        "[Desktop Entry]\nCategories = Game; Emulator;\n",
        "[Desktop Entry]\nName=No categories\n",
      ]),
    ).toEqual(["Game", "ArcadeGame", "Emulator"]);
  });
});

const files = { category: "games", info: INFO, slackDesc: SLACK_DESC, desktopFiles: [] };

function withX64(value: string) {
  const info = INFO.replace('DOWNLOAD_x86_64=""', `DOWNLOAD_x86_64="${value}"`);
  return mapSlackBuild({ ...files, info });
}

describe("mapSlackBuild", () => {
  it("maps a script's files to a cache entry, without its maintainer's name or email", () => {
    expect(mapSlackBuild(files)).toEqual({
      name: "0ad",
      category: "games",
      version: "0.27.0",
      summary: "RTS Game of Ancient Warfare",
      homepage: "https://play0ad.com/",
    });
  });

  it("notes a menu entry and its categories", () => {
    const entry = mapSlackBuild({ ...files, desktopFiles: ["Categories=Game;StrategyGame;"] });
    expect(entry).toMatchObject({
      hasDesktopFile: true,
      desktopCategories: ["Game", "StrategyGame"],
    });
  });

  it("drops a script that doesn't build on x86_64, keeps an untested one", () => {
    expect(withX64("UNSUPPORTED")).toBeUndefined();
    expect(withX64("UNTESTED")?.name).toBe("0ad");
  });

  it("leaves out a homepage that isn't a web address", () => {
    const info = INFO.replace('HOMEPAGE="https://play0ad.com/"', 'HOMEPAGE="none"');
    expect(mapSlackBuild({ ...files, info })?.homepage).toBeUndefined();
  });
});
