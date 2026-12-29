import type { SourcedPackage } from "../../sources";
import { packageKey, refKey } from "./keys";

/** Whether `pkg` is a publisher page (the `tuxery` source) rather than a package someone ships. */
export function isPublisherPage(pkg: Pick<SourcedPackage, "source">): boolean {
  return pkg.source === "tuxery";
}

/** The packages other sources list, or the pages themselves when a product has nothing else (a page standing alone). */
export function listedPackages(packages: SourcedPackage[]): SourcedPackage[] {
  const listed = packages.filter((pkg) => !isPublisherPage(pkg));
  return listed.length > 0 ? listed : packages;
}

function authorRank(pkg: SourcedPackage): number {
  return pkg.page?.writtenBy === "publisher" ? 0 : 1;
}

/** The publisher's own page ahead of a correction by Tuxery, when a product has both. */
function byAuthor(a: SourcedPackage, b: SourcedPackage): number {
  return authorRank(a) - authorRank(b);
}

export interface AttachedPages {
  /** Every group, pages appended to the one they attach to; a page attaching to nothing is a group of its own. */
  groups: SourcedPackage[][];
  /** Pages whose `attachTo` names no package of this catalog: left out, for the pipeline to report. */
  orphans: SourcedPackage[];
}

/**
 * Puts each publisher page on the product it is about. By the packages it
 * names and nothing else: a page is never matched by name, homepage or
 * id, or one called "Firefox" would take Firefox's page. The first named
 * package the catalog lists decides; a page naming packages of two
 * products doesn't merge them (that is config/match-force.json's job).
 * Pages come last in their group, so they never change which package the
 * group would be named after. Pure.
 */
export function attachPublisherPages(
  groups: SourcedPackage[][],
  pages: SourcedPackage[],
): AttachedPages {
  const groupByKey = new Map<string, SourcedPackage[]>();
  for (const group of groups) {
    for (const pkg of group) groupByKey.set(packageKey(pkg), group);
  }
  const added = new Map<SourcedPackage[], SourcedPackage[]>();
  const alone: SourcedPackage[][] = [];
  const orphans: SourcedPackage[] = [];

  for (const page of pages) {
    const refs = page.page?.attachTo ?? [];
    if (refs.length === 0) {
      alone.push([page]);
      continue;
    }
    const target = refs.map((ref) => groupByKey.get(refKey(ref))).find((group) => group);
    if (!target) {
      orphans.push(page);
      continue;
    }
    const named = refs.map(refKey).find((key) => groupByKey.get(key) === target);
    const lender = target.find((pkg) => packageKey(pkg) === named);
    added.set(target, [
      ...(added.get(target) ?? []),
      page.name ? page : { ...page, name: lender?.name ?? "" },
    ]);
  }

  return {
    groups: [
      ...groups.map((group) => [...group, ...(added.get(group) ?? []).toSorted(byAuthor)]),
      ...alone,
    ],
    orphans,
  };
}

/** The id a group's pages ask for: the publisher's before Tuxery's, `undefined` when none asks. */
export function chosenPageId(members: SourcedPackage[]): string | undefined {
  return members
    .filter(isPublisherPage)
    .toSorted(byAuthor)
    .map((pkg) => pkg.page?.id)
    .find((id) => id !== undefined);
}

/** Publisher pages of `packages` that no group of `apps` carries (see `AttachedPages.orphans`). */
export function orphanPublisherPages(
  packages: SourcedPackage[],
  apps: { packages: SourcedPackage[] }[],
): SourcedPackage[] {
  const placed = new Set(
    apps.flatMap((app) => app.packages.filter(isPublisherPage).map(packageKey)),
  );
  return packages.filter((pkg) => isPublisherPage(pkg) && !placed.has(packageKey(pkg)));
}
