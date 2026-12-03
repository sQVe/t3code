import { describe, expect, it } from "vite-plus/test";

import { expandCustomEditorCommand } from "./customEditorCommand.ts";

const fileTarget = {
  path: "/work/my project/src/main.ts",
  dir: "/work/my project/src",
  line: "12",
  column: "4",
};

describe("expandCustomEditorCommand", () => {
  it("fills every placeholder and keeps a path with spaces as one argument", () => {
    expect(
      expandCustomEditorCommand(
        "kitty --directory {dir} nvim +{line} {path} -c 'normal {column}|'",
        fileTarget,
      ),
    ).toEqual([
      "kitty",
      "--directory",
      "/work/my project/src",
      "nvim",
      "+12",
      "/work/my project/src/main.ts",
      "-c",
      "normal 4|",
    ]);
  });

  it("drops each word whose placeholder has no value", () => {
    expect(
      expandCustomEditorCommand("kitty nvim +{line} {path}", {
        ...fileTarget,
        line: undefined,
        column: undefined,
      }),
    ).toEqual(["kitty", "nvim", "/work/my project/src/main.ts"]);
  });

  it("does not expand placeholders found in a filled value", () => {
    expect(
      expandCustomEditorCommand("nvim {path}", { ...fileTarget, path: "/work/{line}.ts" }),
    ).toEqual(["nvim", "/work/{line}.ts"]);
  });
});
