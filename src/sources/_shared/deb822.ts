import { parseDeb822 as parseDeb822Document } from "helpers4/package";
import type { FormalSignals } from "../types";
import { positiveInt } from "./epoch";
import { compactFormal, debRelationNames, relationName } from "./formal";

/** One deb822 stanza, its fields keyed by their own spelling (`Package`, `Installed-Size`). */
export interface Deb822Stanza {
  /**
   * Each field's first line only: for `Description`, exactly the short
   * summary a store wants. What every connector reads.
   */
  fields: Record<string, string>;
  /**
   * Each field's whole value, continuation lines joined with `\n`, for
   * the rare field that wraps and is read whole (Debian's `Tag:`, see
   * `parseDebtags`).
   */
  values: Record<string, string>;
}

/**
 * Parses a deb822 document (Debian's `Packages` files, and the
 * derivatives like Ubuntu that publish the exact same format) with
 * helpers4's parser: Debian Policy §5.1, comments and `\r\n` included, a
 * repeated field's last occurrence wins. Stanzas with no field are dropped.
 */
export function parseDeb822Stanzas(text: string): Deb822Stanza[] {
  const stanzas: Deb822Stanza[] = [];

  for (const { entries } of parseDeb822Document(text)) {
    if (entries.length === 0) continue;
    const fields: Record<string, string> = {};
    const values: Record<string, string> = {};
    for (const { name, value } of entries) {
      values[name] = value;
      fields[name] = value.split("\n", 1)[0] ?? "";
    }
    stanzas.push({ fields, values });
  }

  return stanzas;
}

/**
 * Parses a deb822 document into plain field maps, each field's first line
 * only (see `parseDeb822Stanzas`). What most connectors want.
 */
export function parseDeb822(text: string): Record<string, string>[] {
  return parseDeb822Stanzas(text).map((stanza) => stanza.fields);
}

/**
 * Splits a `Tag:` value into its tags. Debian embeds its own archive-wide
 * Debtags database in its Packages files this way (e.g. "game::strategy,
 * interface::graphical, ..., use::gameplaying"; verified live 2026-09-04
 * on ~37% of Debian stable main's packages, stripped from Ubuntu's and
 * Mint's). The value usually wraps across continuation lines, so pass it
 * whole (`Deb822Stanza.values.Tag`). Pure, no I/O.
 */
export function parseDebtags(tag: string | undefined): string[] {
  if (!tag) return [];

  return tag
    .split("\n")
    .map((line) => line.trim())
    .join(" ")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
}

/** A Packages stanza's `Installed-Size` (KiB) in bytes, `undefined` when absent or not a positive whole number. */
export function debInstalledSizeBytes(fields: Record<string, string>): number | undefined {
  const kib = positiveInt(fields["Installed-Size"]);
  return kib === undefined ? undefined : kib * 1024;
}

/**
 * The formal relations a Packages stanza declares (`Source`, `Provides`,
 * `Conflicts`, `Replaces`, `Depends` + `Pre-Depends`, `Enhances`) — see
 * `FormalSignals`. `Source` may carry its own version in parentheses
 * (`firefox-esr (115.0-1)`) when it differs from the binary's. Shared by
 * every deb822 connector. Pure — no I/O.
 */
export function debFormalSignals(fields: Record<string, string>): FormalSignals | undefined {
  const name = fields.Package ?? "";
  return compactFormal(name, {
    base: fields.Source ? relationName(fields.Source) : undefined,
    provides: debRelationNames(fields.Provides, name),
    conflicts: debRelationNames(fields.Conflicts, name),
    replaces: debRelationNames(fields.Replaces, name),
    depends: debRelationNames(
      [fields["Pre-Depends"], fields.Depends].filter(Boolean).join(","),
      name,
    ),
    enhances: debRelationNames(fields.Enhances, name),
  });
}
