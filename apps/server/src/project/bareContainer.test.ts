import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as ProcessRunner from "../processRunner.ts";
import {
  defaultBranch,
  ensureDefaultCheckout,
  findBareContainer,
  sanitizeBranchName,
  siblingPath,
} from "./bareContainer.ts";

const git = Effect.fn("bareContainerTest.git")(function* (
  cwd: string,
  ...args: ReadonlyArray<string>
) {
  const processRunner = yield* ProcessRunner.ProcessRunner;
  const result = yield* processRunner.run({
    command: "git",
    args: ["-C", cwd, "-c", "user.email=t@t", "-c", "user.name=t", ...args],
  });
  if (result.code !== 0) return yield* Effect.die(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
});

/** A bare container whose source repository has `branches`, the first one checked out. */
const makeContainer = Effect.fn("bareContainerTest.makeContainer")(function* (
  branches: ReadonlyArray<string> = ["main"],
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const fixture = yield* fileSystem.realPath(
    yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-bare-container-" }),
  );
  const source = path.join(fixture, "source");
  yield* fileSystem.makeDirectory(source);
  yield* git(source, "init", "-b", branches[0]!);
  yield* fileSystem.writeFileString(path.join(source, "README.md"), "readme\n");
  yield* git(source, "add", "README.md");
  yield* git(source, "commit", "-m", "init");
  for (const branch of branches.slice(1)) yield* git(source, "branch", branch);
  const container = path.join(fixture, "platform");
  yield* fileSystem.makeDirectory(container);
  yield* git(fixture, "clone", "--bare", source, path.join(container, ".bare"));
  yield* fileSystem.writeFileString(path.join(container, ".git"), "gitdir: .bare\n");
  return { fixture, source, container, bareDir: path.join(container, ".bare") };
});

const layer = ProcessRunner.layer.pipe(Layer.provideMerge(NodeServices.layer));

describe("sanitizeBranchName", () => {
  it.each([
    ["feature/add-button", "feature-add-button"],
    ["release/v1.0.0", "release-v1.0.0"],
    ["multiple//slashes///here", "multiple--slashes---here"],
    ["/leading/slash", "-leading-slash"],
    ["CON", "CON_"],
    ["nul", "nul_"],
    ["COM1", "COM1_"],
    ["CON.txt", "CON_.txt"],
    ['all<>|"?*:special', "all-------special"],
    ["back\\slash", "back-slash"],
  ])("turns %s into %s", (branch, expected) => {
    assert.equal(sanitizeBranchName(branch), expected);
  });
});

it.layer(layer)("bare containers", (it) => {
  it.effect("finds the container from itself, its metadata and a checkout inside it", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { container, bareDir } = yield* makeContainer();
      yield* git(container, "worktree", "add", "main", "main");
      for (const start of [container, bareDir, path.join(container, "main")]) {
        assert.deepEqual(yield* findBareContainer(start), Option.some({ container, bareDir }));
      }
    }),
  );

  it.effect("finds nothing for a normal repository or a .bare without the gitfile", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { source, container } = yield* makeContainer();
      assert.isTrue(Option.isNone(yield* findBareContainer(source)));
      yield* fileSystem.writeFileString(path.join(container, ".git"), "gitdir: elsewhere\n");
      assert.isTrue(Option.isNone(yield* findBareContainer(container)));
      yield* fileSystem.remove(path.join(container, ".git"));
      assert.isTrue(Option.isNone(yield* findBareContainer(container)));
    }),
  );

  it.effect("picks origin's default, then the bare HEAD, then main, then master", () =>
    Effect.gen(function* () {
      const { container, bareDir } = yield* makeContainer(["trunk", "main", "master"]);
      assert.equal(yield* defaultBranch(bareDir), "trunk");
      yield* git(container, "symbolic-ref", "HEAD", "refs/heads/gone");
      assert.equal(yield* defaultBranch(bareDir), "main");
      yield* git(container, "branch", "-D", "main");
      assert.equal(yield* defaultBranch(bareDir), "master");
      yield* git(container, "branch", "-D", "master");
      assert.isNull(yield* defaultBranch(bareDir));
      yield* git(container, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
      yield* git(container, "fetch", "--quiet", "origin");
      yield* git(container, "remote", "set-head", "origin", "trunk");
      assert.equal(yield* defaultBranch(bareDir), "trunk");
    }),
  );

  it.effect("picks a free sibling folder for a branch", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { container } = yield* makeContainer();
      assert.equal(yield* siblingPath(container, "fix/inbox"), path.join(container, "fix-inbox"));
      yield* fileSystem.makeDirectory(path.join(container, "fix-inbox"));
      yield* fileSystem.makeDirectory(path.join(container, "fix-inbox-2"));
      assert.equal(yield* siblingPath(container, "fix/inbox"), path.join(container, "fix-inbox-3"));
    }),
  );

  it.effect("creates and locks a missing default checkout, also when siblings exist", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { container, bareDir } = yield* makeContainer(["main", "feature"]);
      yield* git(container, "worktree", "add", "feature", "feature");
      const checkout = path.join(container, "main");

      assert.equal(yield* ensureDefaultCheckout({ container, bareDir }), checkout);

      assert.equal(yield* git(checkout, "branch", "--show-current"), "main");
      assert.include(yield* git(container, "worktree", "list", "--porcelain"), "locked");
    }),
  );

  it.effect("creates the default checkout from origin when there is no local branch", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { container, bareDir } = yield* makeContainer(["main", "feature"]);
      yield* git(container, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
      yield* git(container, "fetch", "--quiet", "origin");
      yield* git(container, "remote", "set-head", "origin", "main");
      yield* git(container, "symbolic-ref", "HEAD", "refs/heads/feature");
      yield* git(container, "branch", "-D", "main");

      const checkout = yield* ensureDefaultCheckout({ container, bareDir });

      assert.equal(checkout, path.join(container, "main"));
      assert.equal(yield* git(checkout, "rev-parse", "--abbrev-ref", "@{upstream}"), "origin/main");
    }),
  );

  it.effect("keeps an existing default checkout, and two calls at once both succeed", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { container, bareDir } = yield* makeContainer();
      const checkout = path.join(container, "main");

      const results = yield* Effect.all(
        [
          ensureDefaultCheckout({ container, bareDir }),
          ensureDefaultCheckout({ container, bareDir }),
        ],
        { concurrency: "unbounded" },
      );
      assert.deepEqual(results, [checkout, checkout]);
      assert.equal(yield* ensureDefaultCheckout({ container, bareDir }), checkout);
      assert.equal(yield* git(checkout, "branch", "--show-current"), "main");
    }),
  );
});
