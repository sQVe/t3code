import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";

import * as ProcessRunner from "../processRunner.ts";
import { git, makeContainer } from "./bareContainer.testkit.ts";
import {
  branchNamedWorktreePath,
  defaultBranch,
  ensureDefaultCheckout,
  findBareContainer,
  sanitizeBranchName,
  siblingPath,
} from "./bareContainer.ts";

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

  it.effect("keeps independent repositories inside a bare container separate", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { container, source } = yield* makeContainer();
      yield* git(container, "worktree", "add", "main", "main");
      const checkout = path.join(container, "main");
      for (const parent of [container, checkout]) {
        const independent = path.join(parent, "other");
        yield* git(parent, "clone", "--quiet", source, independent);
        assert.isTrue(Option.isNone(yield* findBareContainer(independent)), independent);
      }
      const unrelated = path.join(container, "external");
      yield* git(source, "worktree", "add", "--detach", unrelated);
      assert.isTrue(Option.isNone(yield* findBareContainer(unrelated)));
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

  it.effect("names a new worktree after its branch, however long the name takes", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const { container, source } = yield* makeContainer();

      assert.equal(
        yield* branchNamedWorktreePath(container, Effect.succeed("fix/inbox")),
        path.join(container, "fix-inbox"),
      );
      const waiting = yield* Deferred.make<void>();
      const slow = yield* branchNamedWorktreePath(
        container,
        Deferred.succeed(waiting, undefined).pipe(
          Effect.andThen(Effect.sleep("10 seconds")),
          Effect.as("fix/slow"),
        ),
      ).pipe(Effect.forkChild);
      yield* Deferred.await(waiting);
      yield* TestClock.adjust("10 seconds");
      assert.equal(yield* Fiber.join(slow), path.join(container, "fix-slow"));
      assert.isNull(yield* branchNamedWorktreePath(source, Effect.never));
      assert.isNull(yield* branchNamedWorktreePath(container, Effect.fail("no name")));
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
