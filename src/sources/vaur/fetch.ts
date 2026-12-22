import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse as parseToml } from "smol-toml";
import { writeMetadata } from "../_shared/metadata";
import { writeNdjson } from "../_shared/ndjson";
import type { PackageCheckStatus } from "../types";
import type { VaurCacheEntry, VaurFetchMetadata } from "./types";

const run = promisify(execFile);

// VAUR's reviews live in its Git repository, ~122,000 folders of a
// review.toml, the recipe and its history (~70,000 files at the first
// look, more since): a blobless, sparse, shallow clone fetches only the
// two small files read here, ~2 minutes and no API. Its own site
// (vaur.butterfly.so) serves the same data one package at a time.
const REPOSITORY_URL = "https://github.com/bflycomputer/vaur.git";
const SPARSE_PATTERNS = ["/packages/*/*/review.toml", "/packages/*/*/recipe/.SRCINFO"];
// The folders under `packages/`, strongest first: a name VAUR lists as
// safe or unsafe is never also listed as held (see `resolveNames`).
const STATUSES: readonly PackageCheckStatus[] = ["unsafe", "safe", "held"];
// Far below the ~122,000 reviews of 2026-12-21: fewer means a broken
// clone or a moved layout, and the previous cache is better kept.
const MIN_REVIEWS = 50_000;
const GIT_TIMEOUT_MS = 20 * 60_000;

/** A review as `review.toml` states it. */
export interface Review {
  score?: number;
  reviewedBy: string[];
  findings: string[];
}

/** A list of non-blank strings, as `review.toml`'s lists must be. */
function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => typeof item === "string" && item.trim().length > 0)
  );
}

/**
 * Reads one `review.toml`, with the checks VAUR's own publish script
 * makes (`scripts/publish.py`'s `read_review`): only `score`,
 * `reviewed_by` and `findings`, a score from 1 to 10 when there is one, at
 * least one reviewer. Throws on anything else. Pure — no I/O.
 */
export function parseReview(text: string): Review {
  const review = parseToml(text) as Record<string, unknown>;
  const unknown = Object.keys(review).filter(
    (key) => !["score", "reviewed_by", "findings"].includes(key),
  );
  if (unknown.length > 0) throw new Error(`unknown keys: ${unknown.join(", ")}`);
  const { score, reviewed_by: reviewedBy, findings = [] } = review;
  if (
    score !== undefined &&
    (typeof score !== "number" || !Number.isInteger(score) || score < 1 || score > 10)
  ) {
    throw new Error("score must be an integer from 1 to 10");
  }
  if (!isStringList(reviewedBy) || reviewedBy.length === 0) {
    throw new Error("reviewed_by must be a non-empty list of strings");
  }
  if (!isStringList(findings)) throw new Error("findings must be a list of strings");
  return { score, reviewedBy, findings };
}

/** What the review keeps of the reviewed recipe's `.SRCINFO`. */
export interface Srcinfo {
  /** Every `pkgname`, in order. */
  names: string[];
  /** `[epoch:]pkgver-pkgrel` from the `pkgbase` section, as the AUR spells versions. */
  version?: string;
}

/**
 * Reads the package names and the version of a `.SRCINFO`. The version is
 * VAUR's (`scripts/srcinfo.py`'s `version`): the `pkgbase` section's
 * epoch, pkgver and pkgrel, an epoch of 0 left out, none when a key holds
 * two values or pkgver or pkgrel is missing. Pure — no I/O.
 */
export function parseSrcinfo(text: string): Srcinfo {
  const names: string[] = [];
  const base = new Map<string, string[]>();
  let inBase = false;
  for (const line of text.split("\n")) {
    const match = /^\s*([a-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const [, key = "", value = ""] = match;
    if (key === "pkgbase") inBase = true;
    else if (key === "pkgname") {
      inBase = false;
      names.push(value);
    } else if (inBase) base.set(key, [...(base.get(key) ?? []), value]);
  }
  const single = (key: string): string | undefined | null => {
    const values = new Set(base.get(key));
    return values.size > 1 ? null : [...values][0];
  };
  const [epoch, pkgver, pkgrel] = [single("epoch"), single("pkgver"), single("pkgrel")];
  const version =
    epoch === null || !pkgver || !pkgrel
      ? undefined
      : `${epoch && epoch !== "0" ? `${epoch}:` : ""}${pkgver}-${pkgrel}`;
  return { names, version };
}

/** One review folder as read from disk, before names are resolved. */
export interface RawReview {
  status: PackageCheckStatus;
  base: string;
  review: Review;
  srcinfo: Srcinfo;
}

/**
 * Turns review folders into cache rows, giving each AUR package name to
 * one review at most, the way VAUR's own listing does
 * (`scripts/publish.py`'s `listed_entries`): a name in several folders of
 * one status goes to none of them, and a held name VAUR also lists as
 * safe or unsafe stays with that verdict. VAUR refuses to publish a name
 * both safe and unsafe; here unsafe wins. A folder left with no name is
 * skipped, with the reason. Names compare case-insensitively, as VAUR's
 * do. Pure — no I/O.
 */
export function resolveNames(reviews: RawReview[]): {
  entries: VaurCacheEntry[];
  skipped: string[];
} {
  const entries: VaurCacheEntry[] = [];
  const skipped: string[] = [];
  const taken = new Set<string>();
  for (const status of STATUSES) {
    const inStatus = reviews.filter((review) => review.status === status);
    const owners = new Map<string, number>();
    for (const { srcinfo } of inStatus) {
      for (const name of new Set(srcinfo.names.map((n) => n.toLowerCase()))) {
        owners.set(name, (owners.get(name) ?? 0) + 1);
      }
    }
    const claimed: string[] = [];
    for (const { base, review, srcinfo } of inStatus) {
      const names = [...new Set(srcinfo.names)].filter((name) => {
        const folded = name.toLowerCase();
        return owners.get(folded) === 1 && !taken.has(folded);
      });
      claimed.push(...names.map((name) => name.toLowerCase()));
      if (names.length === 0) {
        skipped.push(`${status}/${base}: no package name of its own`);
        continue;
      }
      entries.push({
        base,
        names,
        status,
        version: srcinfo.version,
        score: review.score,
        reviewedBy: review.reviewedBy,
        findings: review.findings.length > 0 ? review.findings : undefined,
      });
    }
    for (const name of claimed) taken.add(name);
  }
  entries.sort((a, b) => (a.base < b.base ? -1 : a.base > b.base ? 1 : 0));
  return { entries, skipped };
}

/** Every review folder of a checkout, with the reason for each one that can't be read. */
function readReviews(checkout: string): { reviews: RawReview[]; skipped: string[] } {
  const reviews: RawReview[] = [];
  const skipped: string[] = [];
  for (const status of STATUSES) {
    const dir = join(checkout, "packages", status);
    if (!existsSync(dir)) continue;
    for (const base of readdirSync(dir)) {
      const reviewPath = join(dir, base, "review.toml");
      const srcinfoPath = join(dir, base, "recipe", ".SRCINFO");
      if (!existsSync(reviewPath) || !existsSync(srcinfoPath)) {
        skipped.push(`${status}/${base}: no review.toml or .SRCINFO`);
        continue;
      }
      try {
        reviews.push({
          status,
          base,
          review: parseReview(readFileSync(reviewPath, "utf8")),
          srcinfo: parseSrcinfo(readFileSync(srcinfoPath, "utf8")),
        });
      } catch (error) {
        skipped.push(
          `${status}/${base}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
  return { reviews, skipped };
}

/**
 * Clones VAUR's repository (blobless, sparse, shallow: the review and
 * `.SRCINFO` of each folder only) into a temporary directory, reads every
 * review and writes them to `cachePath` as NDJSON, one row per package
 * base. Weekly, with the other sources (permission from VAUR's maintainer,
 * see `config/source-terms.json`).
 */
export async function fetchVaur(cachePath: string): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), "vaur-"));
  try {
    const git = (...args: string[]) =>
      run("git", ["-C", dir, ...args], { timeout: GIT_TIMEOUT_MS, maxBuffer: 1 << 20 });
    await git(
      "clone",
      "--quiet",
      "--depth=1",
      "--filter=blob:none",
      "--no-checkout",
      REPOSITORY_URL,
      "repo",
    );
    const checkout = join(dir, "repo");
    const inRepo = (...args: string[]) =>
      run("git", ["-C", checkout, ...args], { timeout: GIT_TIMEOUT_MS, maxBuffer: 1 << 20 });
    await inRepo("sparse-checkout", "set", "--no-cone", ...SPARSE_PATTERNS);
    await inRepo("checkout", "--quiet");
    const commit = (await inRepo("rev-parse", "HEAD")).stdout.trim();

    const read = readReviews(checkout);
    if (read.reviews.length < MIN_REVIEWS) {
      throw new Error(
        `VAUR: only ${read.reviews.length} reviews read, below ${MIN_REVIEWS}: layout changed or clone incomplete`,
      );
    }
    const { entries, skipped } = resolveNames(read.reviews);

    writeNdjson(cachePath, entries);
    writeMetadata<VaurFetchMetadata>(cachePath, {
      source: "vaur",
      fetchedAt: new Date().toISOString(),
      url: REPOSITORY_URL,
      entryCount: entries.length,
      commit,
      reviewsRead: read.reviews.length + read.skipped.length,
      skipped: [...read.skipped, ...skipped].toSorted(),
    });
    return entries.length;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
