import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ProcessRunner from "../processRunner.ts";
import { explicitBareRepositoryEnv, unsetInheritedRepositoryEnv } from "../vcs/VcsProcess.ts";

/**
 * A bare container is a folder holding a bare repository in `.bare`, a `.git` file pointing at
 * it, and one checkout per branch next to them. New worktrees go next to the checkouts, and the
 * project uses the default branch's checkout.
 */
export interface BareContainer {
  readonly container: string;
  readonly bareDir: string;
}

export class BareContainerError extends Schema.TaggedError<BareContainerError>()(
  "BareContainerError",
  { container: Schema.String, detail: Schema.String },
) {
  override get message(): string {
    return `Cannot prepare the bare repository folder "${this.container}": ${this.detail}`;
  }
}

const unsafeCharacters = /[/\\<>|"?*:]/g;
const windowsDeviceName = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

/** The folder name for a branch, matching the grove CLI so both find the same checkout. */
export const sanitizeBranchName = (branch: string): string => {
  const name = branch.replace(unsafeCharacters, "-");
  const dot = name.indexOf(".");
  const stem = dot === -1 ? name : name.slice(0, dot);
  if (!windowsDeviceName.test(stem)) return name;
  return dot === -1 ? `${name}_` : `${stem}_${name.slice(dot)}`;
};

const isDirectory = Effect.fn("BareContainer.isDirectory")(function* (target: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.stat(target).pipe(
    Effect.map((info) => info.type === "Directory"),
    Effect.orElseSucceed(() => false),
  );
});

const pointsAtBareDir = Effect.fn("BareContainer.pointsAtBareDir")(function* (folder: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const contents = yield* fileSystem
    .readFileString(path.join(folder, ".git"))
    .pipe(Effect.orElseSucceed(() => ""));
  const firstLine = contents.split(/\r?\n/u, 1)[0] ?? "";
  if (!firstLine.startsWith("gitdir:")) return false;
  const target = path.resolve(folder, firstLine.slice("gitdir:".length).trim());
  return target === path.join(folder, ".bare");
});

/** The nearest folder at or above `start` that is a bare container. */
export const findBareContainer = Effect.fn("BareContainer.find")(function* (start: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  let folder = yield* fileSystem
    .realPath(start)
    .pipe(Effect.orElseSucceed(() => path.resolve(start)));
  while (true) {
    const bareDir = path.join(folder, ".bare");
    if ((yield* isDirectory(bareDir)) && (yield* pointsAtBareDir(folder)))
      return Option.some<BareContainer>({ container: folder, bareDir });
    const parent = path.dirname(folder);
    if (parent === folder) return Option.none<BareContainer>();
    folder = parent;
  }
});

/** The first free `<container>/<sanitized branch>`, adding `-2`, `-3`, ... when it is taken. */
export const siblingPath = Effect.fn("BareContainer.siblingPath")(function* (
  container: string,
  branch: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const base = path.join(container, sanitizeBranchName(branch));
  const taken = (target: string) =>
    fileSystem.exists(target).pipe(Effect.orElseSucceed(() => true));
  let candidate = base;
  for (let suffix = 2; yield* taken(candidate); suffix++) candidate = `${base}-${suffix}`;
  return candidate;
});

/**
 * For a repository in a bare container, waits up to `limit` for the branch name and returns its
 * free sibling folder. Null outside a container, or when the name fails or comes too late.
 */
export const branchNamedWorktreePath = Effect.fn("BareContainer.branchNamedWorktreePath")(
  function* <E>(cwd: string, name: Effect.Effect<string, E>, limit: Duration.Input) {
    const found = yield* findBareContainer(cwd);
    if (Option.isNone(found)) return null;
    const branch = yield* name.pipe(
      Effect.timeoutOption(limit),
      Effect.orElseSucceed(() => Option.none<string>()),
    );
    if (Option.isNone(branch)) return null;
    return yield* siblingPath(found.value.container, branch.value);
  },
);

const runGit = Effect.fn("BareContainer.git")(function* (
  bareDir: string,
  args: ReadonlyArray<string>,
) {
  const processRunner = yield* ProcessRunner.ProcessRunner;
  const platform = yield* HostProcess.Platform;
  const env = {
    ...unsetInheritedRepositoryEnv(process.env, platform),
    ...explicitBareRepositoryEnv(process.env, platform),
  };
  return yield* processRunner
    .run({ command: "git", args: ["--git-dir", bareDir, ...args], env, timeout: "30 seconds" })
    .pipe(
      Effect.map((result) => ({
        ok: result.code === 0,
        stdout: result.stdout,
        stderr: result.stderr,
      })),
      Effect.orElseSucceed(() => ({ ok: false, stdout: "", stderr: "git could not run" })),
    );
});

const refExists = (bareDir: string, ref: string) =>
  runGit(bareDir, ["show-ref", "--verify", "--quiet", ref]).pipe(Effect.map((result) => result.ok));

/** origin's default branch, then the bare HEAD's branch, then `main`, then `master`. */
export const defaultBranch = Effect.fn("BareContainer.defaultBranch")(function* (bareDir: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const originHead = yield* runGit(bareDir, [
    "symbolic-ref",
    "--quiet",
    "refs/remotes/origin/HEAD",
  ]);
  const originBranch = originHead.stdout.trim().replace(/^refs\/remotes\/origin\//, "");
  if (originHead.ok && (yield* refExists(bareDir, `refs/remotes/origin/${originBranch}`)))
    return originBranch;
  const head = yield* fileSystem
    .readFileString(path.join(bareDir, "HEAD"))
    .pipe(Effect.orElseSucceed(() => ""));
  const headBranch = /^ref: refs\/heads\/(.+)$/.exec(head.trim())?.[1];
  const candidates = [...(headBranch === undefined ? [] : [headBranch]), "main", "master"];
  for (const candidate of candidates) {
    if (yield* refExists(bareDir, `refs/heads/${candidate}`)) return candidate;
    if (yield* refExists(bareDir, `refs/remotes/origin/${candidate}`)) return candidate;
  }
  return null;
});

/**
 * Returns the default branch's checkout, creating and locking it when missing. Safe to run
 * concurrently: a checkout another call created in the meantime counts as success.
 */
export const ensureDefaultCheckout = Effect.fn("BareContainer.ensureDefaultCheckout")(function* (
  input: BareContainer,
) {
  const path = yield* Path.Path;
  const fail = (detail: string) => new BareContainerError({ container: input.container, detail });
  const branch = yield* defaultBranch(input.bareDir);
  if (branch === null) return yield* fail("no default branch was found");
  const checkout = path.join(input.container, sanitizeBranchName(branch));
  if (!(yield* isDirectory(checkout))) {
    const fromOrigin = !(yield* refExists(input.bareDir, `refs/heads/${branch}`));
    const added = yield* runGit(
      input.bareDir,
      fromOrigin
        ? ["worktree", "add", "--track", "-b", branch, checkout, `origin/${branch}`]
        : ["worktree", "add", checkout, branch],
    );
    if (!added.ok && !(yield* isDirectory(checkout)))
      return yield* fail(added.stderr.trim() || "git worktree add failed");
  }
  const locked = yield* runGit(input.bareDir, [
    "worktree",
    "lock",
    "--reason",
    "default checkout",
    checkout,
  ]);
  if (!locked.ok && !/already locked/i.test(locked.stderr))
    return yield* fail(locked.stderr.trim() || "git worktree lock failed");
  return checkout;
});
