import { describe, expect, it } from "vitest";
import { mapPackages, moduleOf, plainSynopsis } from "./fetch";

describe("plainSynopsis", () => {
  it("removes Texinfo markup, keeping a command's first argument", () => {
    expect(plainSynopsis("Emacs text editor with @code{pgtk} frames")).toBe(
      "Emacs text editor with pgtk frames",
    );
    expect(plainSynopsis("@acronym{IRC, Internet Relay Chat} client")).toBe("IRC client");
    expect(plainSynopsis("Tool for @dfn{nested @code{markup}}")).toBe("Tool for nested markup");
    expect(plainSynopsis("AST build for Golang @code{interface{}}")).toBe(
      "AST build for Golang interface{}",
    );
    expect(plainSynopsis("Classes for B.Sc.@: theses, a@@b")).toBe("Classes for B.Sc. theses, a@b");
  });

  it("puts a synopsis written over two lines on one, and leaves a lone @ alone", () => {
    expect(plainSynopsis("The extensible\ntext editor")).toBe("The extensible text editor");
    expect(plainSynopsis("Proper preservation of $@")).toBe("Proper preservation of $@");
  });
});

describe("moduleOf", () => {
  it("names the module a package is defined in", () => {
    expect(moduleOf("gnu/packages/games.scm:1234")).toBe("games");
    expect(moduleOf("guix/build-system/gnu.scm:12:3")).toBe("guix/build-system/gnu");
  });
});

/** One entry as `packages.json` writes it. */
function raw(name: string, version: string) {
  return {
    name,
    version,
    synopsis: `${name} ${version}`,
    homepage: "https://example.org",
    location: "gnu/packages/zig.scm:1",
  };
}

describe("mapPackages", () => {
  it("keeps each package's newest version, sorted by name", () => {
    const entries = mapPackages([raw("zig", "0.9.1"), raw("zig", "0.16.0"), raw("abc", "1")]);
    expect(entries.map((entry) => [entry.name, entry.version])).toEqual([
      ["abc", "1"],
      ["zig", "0.16.0"],
    ]);
  });

  it("leaves out a missing or placeholder homepage", () => {
    const [entry] = mapPackages([{ ...raw("a", "1"), homepage: "" }]);
    expect(entry).toEqual({ name: "a", version: "1", synopsis: "a 1", module: "zig" });
  });
});
