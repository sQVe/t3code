import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";

import { CustomEditor, EditorId, splitCommandTemplate, withCustomEditors } from "./editor.ts";
import { ServerSettings } from "./settings.ts";

const isCustomEditor = Schema.is(CustomEditor);
const isEditorId = Schema.is(EditorId);
const decodeServerSettings = Schema.decodeSync(ServerSettings);

describe("splitCommandTemplate", () => {
  it("groups quoted words and removes the quotes", () => {
    expect(splitCommandTemplate(`kitty -c "a b" 'c d'e  f`)).toEqual([
      "kitty",
      "-c",
      "a b",
      "c de",
      "f",
    ]);
  });

  it("keeps an empty quoted word", () => {
    expect(splitCommandTemplate(`tool ""`)).toEqual(["tool", ""]);
  });

  it("rejects an unclosed quote", () => {
    expect(splitCommandTemplate(`nvim "{path}`)).toBeUndefined();
  });
});

describe("CustomEditor", () => {
  it("accepts a command that uses every placeholder", () => {
    expect(
      isCustomEditor({ label: "Neovim", command: "kitty -d {dir} nvim +{line} {path} {column}" }),
    ).toBe(true);
  });

  it("rejects an unknown placeholder", () => {
    expect(isCustomEditor({ label: "Neovim", command: "nvim {file}" })).toBe(false);
  });

  it("rejects an unclosed quote", () => {
    expect(isCustomEditor({ label: "Neovim", command: `nvim "{path}` })).toBe(false);
  });

  it("rejects a placeholder in the program word", () => {
    expect(isCustomEditor({ label: "Path", command: "{path} --help" })).toBe(false);
    expect(isCustomEditor({ label: "Line", command: "{line} nvim {path}" })).toBe(false);
  });

  it("rejects a label with a comma", () => {
    expect(isCustomEditor({ label: "Neovim, kitty", command: "nvim {path}" })).toBe(false);
  });
});

describe("EditorId", () => {
  it("accepts built-in and custom ids", () => {
    expect(isEditorId("zed")).toBe(true);
    expect(isEditorId("custom:Neovim")).toBe(true);
    expect(isEditorId("neovim")).toBe(false);
  });
});

describe("withCustomEditors", () => {
  it("replaces earlier custom editors and drops duplicate labels", () => {
    expect(
      withCustomEditors(
        ["zed", "custom:Old"],
        [
          { label: "Neovim", command: "nvim {path}" },
          { label: "Neovim", command: "vim {path}" },
        ],
      ),
    ).toEqual(["zed", "custom:Neovim"]);
  });
});

describe("ServerSettings.customEditors", () => {
  it("drops an invalid entry and keeps the valid ones and other settings", () => {
    const settings = decodeServerSettings({
      worktreesDirectory: "/work",
      customEditors: [
        { label: "Neovim", command: "nvim {path}" },
        { label: "Broken", command: "nvim {file}" },
      ],
    });

    expect(settings.customEditors).toEqual([{ label: "Neovim", command: "nvim {path}" }]);
    expect(settings.worktreesDirectory).toBe("/work");
  });
});

describe("ServerSettings.fileManagerCommand", () => {
  it("keeps a valid command template", () => {
    expect(
      decodeServerSettings({ fileManagerCommand: "kitty yazi {path}" }).fileManagerCommand,
    ).toBe("kitty yazi {path}");
  });

  it("drops an invalid command template and keeps other settings", () => {
    const settings = decodeServerSettings({
      worktreesDirectory: "/work",
      fileManagerCommand: "yazi {file}",
    });

    expect(settings.fileManagerCommand).toBeUndefined();
    expect(settings.worktreesDirectory).toBe("/work");
  });
});
