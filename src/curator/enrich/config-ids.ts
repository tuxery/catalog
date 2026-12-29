import { toMapByKey } from "helpers4/map";
import { isBuildVariant } from "../match/group";
import { standaloneAppId } from "../match/keys";
import type { CatalogApp } from "./types";

/**
 * Finds the app a hand-kept config entry was written for, by the id it was
 * written under: the app's id, else the id one of its default builds would
 * have alone. An app's id moves (its group gains a Snap, a publisher page
 * asks for a shorter one: `midnight-commander` for `pacman-aur:mc-git`),
 * and an entry must keep applying when it does. An app's own id always
 * wins over a member's.
 */
export function appFinder(apps: CatalogApp[]): (id: string) => CatalogApp | undefined {
  const byId = toMapByKey(apps, (app) => app.id);
  const byMemberId = new Map<string, CatalogApp>();
  for (const app of apps) {
    for (const pkg of app.packages) {
      if (!isBuildVariant(pkg)) byMemberId.set(standaloneAppId(pkg), app);
    }
  }
  return (id) => byId.get(id) ?? byMemberId.get(id);
}
