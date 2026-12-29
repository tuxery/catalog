import { makeCacheSearch } from "../_shared/search";
import { normalize } from "./normalize";
import type { SlackBuildsCacheEntry } from "./types";

/**
 * Searches SlackBuilds.org's build scripts for packages matching `query`.
 *
 * Reads the git-committed cache (see AGENTS.md's "Source cache") rather
 * than the network.
 */
export const searchSlackBuilds = makeCacheSearch<SlackBuildsCacheEntry>("slackbuilds", normalize);
