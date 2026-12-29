import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const GIT_TIMEOUT_MS = 20 * 60_000;

/** A temporary checkout of a repository's default branch. */
export interface SparseCheckout {
  /** The checkout's directory, removed once `withSparseClone`'s callback is done. */
  path: string;
  /** The commit checked out. */
  commit: string;
}

/**
 * Clones `url` blobless, sparse and shallow into a temporary directory:
 * only the files matching `patterns` (gitignore syntax) at the tip of the
 * default branch are downloaded, in one batch and without any API. Calls
 * `read` with the checkout, then removes it.
 */
export async function withSparseClone<T>(
  url: string,
  patterns: readonly string[],
  read: (checkout: SparseCheckout) => T | Promise<T>,
): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "tuxery-clone-"));
  try {
    const path = join(dir, "repo");
    const git = (cwd: string, ...args: string[]) =>
      run("git", ["-C", cwd, ...args], { timeout: GIT_TIMEOUT_MS, maxBuffer: 1 << 20 });
    await git(
      dir,
      "clone",
      "--quiet",
      "--depth=1",
      "--filter=blob:none",
      "--no-checkout",
      url,
      "repo",
    );
    await git(path, "sparse-checkout", "set", "--no-cone", ...patterns);
    await git(path, "checkout", "--quiet");
    const commit = (await git(path, "rev-parse", "HEAD")).stdout.trim();
    return await read({ path, commit });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
