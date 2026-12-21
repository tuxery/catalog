import { describe, expect, it } from "vitest";
import { readSourceTerms } from "./source-terms";

describe("readSourceTerms", () => {
  it("reads config/source-terms.json, one record per source", () => {
    const terms = readSourceTerms();
    expect(terms?.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(terms?.sources["ebuild-gentoo"]?.verdict).toBe("clear");
  });

  // The file is public and app shows it on tuxery.store: replies are
  // summarised by organisation and role. Names, addresses and the full
  // wording stay in the private tuxery/source-cache repository
  // (correspondence/source-terms-evidence.json).
  it("names no one: no email address anywhere in the file", () => {
    const text = JSON.stringify(readSourceTerms());
    expect(text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g)).toBeNull();
  });

  it("reads as undefined when the file can't be read", () => {
    expect(readSourceTerms(new URL("file:///nonexistent/source-terms.json"))).toBeUndefined();
  });
});
