import { makeCacheSearch } from "../_shared/search";
import { normalize } from "./normalize";
import type { GuixCacheEntry } from "./types";

/**
 * Searches Guix's packages for ones matching `query`.
 *
 * Reads the git-committed cache (see AGENTS.md's "Source cache") rather
 * than the network.
 */
export const searchGuix = makeCacheSearch<GuixCacheEntry>("guix", normalize);
