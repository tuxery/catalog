import { describe, expect, it } from "vitest";
import { normalize } from "./normalize";

describe("guix normalize", () => {
  it("maps a cache entry to a SourcedPackage, the module as a prefixed section", () => {
    expect(
      normalize([
        {
          name: "zile",
          version: "2.6.4",
          synopsis: "Lightweight Emacs clone",
          homepage: "https://www.gnu.org/software/zile/",
          module: "zile",
        },
      ]),
    ).toEqual([
      {
        source: "guix",
        name: "zile",
        description: "Lightweight Emacs clone",
        version: "2.6.4",
        appId: "zile",
        homepage: "https://www.gnu.org/software/zile/",
        section: "guix/zile",
      },
    ]);
  });

  it("marks Guix's reduced builds with a flavor", () => {
    const base = { version: "1", synopsis: "", module: "m" };
    const [minimal, full] = normalize([
      { ...base, name: "git-minimal" },
      { ...base, name: "git" },
    ]);
    expect(minimal?.flavors).toEqual(["minimal"]);
    expect(full?.flavors).toBeUndefined();
  });
});
