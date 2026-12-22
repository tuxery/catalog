import { makeCacheSearch } from "../_shared/search";
import { readVaurChecks } from "../vaur";
import { normalize } from "./normalize";
import type { AurCacheEntry } from "./types";

/**
 * Searches the AUR for packages matching `query`, each with VAUR's review
 * of its recipe when there is one (`../vaur`).
 *
 * Reads the git-committed caches (see AGENTS.md's "Source cache") rather
 * than the network.
 */
export const searchAur = makeCacheSearch<AurCacheEntry>("pacman-aur", (entries) =>
  normalize(entries, readVaurChecks()),
);
