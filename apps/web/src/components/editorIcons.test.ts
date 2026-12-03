import { describe, expect, it } from "vite-plus/test";

import { availableEditorIconOptions } from "./editorIcons";

describe("availableEditorIconOptions", () => {
  it("lists custom editors after built-in editors and before the file manager", () => {
    expect(
      availableEditorIconOptions("Linux x86_64", [
        "file-manager",
        "custom:Neovim",
        "zed",
        "custom:Helix",
      ]).map((option) => [option.value, option.kind]),
    ).toEqual([
      ["zed", "brand"],
      ["custom:Neovim", "generic"],
      ["custom:Helix", "generic"],
      ["file-manager", "generic"],
    ]);
  });
});
