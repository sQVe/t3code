import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as ProcessRunner from "../processRunner.ts";

export const git = Effect.fn("bareContainerTest.git")(function* (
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
export const makeContainer = Effect.fn("bareContainerTest.makeContainer")(function* (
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
