import { describe, expect, it } from "vite-plus/test";

import { configuredEditorCommand, expandCustomEditorCommand } from "./customEditorCommand.ts";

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

describe("configuredEditorCommand", () => {
  const settings = {
    customEditors: [{ label: "Neovim", command: "kitty nvim {path}" }],
    fileManagerCommand: "kitty yazi {path}",
  };

  it("returns the command of a configured custom editor", () => {
    expect(configuredEditorCommand("custom:Neovim", settings)).toBe("kitty nvim {path}");
  });

  it("returns nothing for a custom editor that is no longer configured", () => {
    expect(configuredEditorCommand("custom:Helix", settings)).toBeUndefined();
  });

  it("replaces the file manager only when a command is configured", () => {
    expect(configuredEditorCommand("file-manager", settings)).toBe("kitty yazi {path}");
    expect(
      configuredEditorCommand("file-manager", { customEditors: [], fileManagerCommand: undefined }),
    ).toBeUndefined();
  });

  it("keeps built-in editors on their own launch", () => {
    expect(configuredEditorCommand("vscode", settings)).toBeUndefined();
  });
});
