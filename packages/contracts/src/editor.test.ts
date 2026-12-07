import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";

import {
  CustomEditor,
  EditorId,
  LaunchEditorInput,
  splitCommandTemplate,
  withCustomEditors,
} from "./editor.ts";
import { ServerSettings } from "./settings.ts";

const isCustomEditor = Schema.is(CustomEditor);
const isEditorId = Schema.is(EditorId);
const decodeServerSettings = Schema.decodeSync(ServerSettings);
const isLaunchEditorInput = Schema.is(LaunchEditorInput);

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

describe("CustomEditor.remoteCommand", () => {
  it("accepts {host} in a remote command", () => {
    const settings = decodeServerSettings({
      customEditors: [
        {
          label: "Neovim",
          command: "nvim {path}",
          remoteCommand: "kitty ssh -t {host} nvim {path}",
        },
      ],
    });

    expect(settings.customEditors).toEqual([
      { label: "Neovim", command: "nvim {path}", remoteCommand: "kitty ssh -t {host} nvim {path}" },
    ]);
  });

  it("rejects {host} in a local command", () => {
    expect(isCustomEditor({ label: "Neovim", command: "ssh {host} nvim {path}" })).toBe(false);
  });

  it("drops an invalid remote command and keeps the entry", () => {
    const settings = decodeServerSettings({
      customEditors: [{ label: "Neovim", command: "nvim {path}", remoteCommand: "{host} nvim" }],
    });

    expect(settings.customEditors).toEqual([{ label: "Neovim", command: "nvim {path}" }]);
  });
});

describe("ServerSettings.remoteFileManagerCommand", () => {
  it("keeps a valid remote command template", () => {
    expect(
      decodeServerSettings({ remoteFileManagerCommand: "kitty ssh -t {host} yazi {path}" })
        .remoteFileManagerCommand,
    ).toBe("kitty ssh -t {host} yazi {path}");
  });

  it("drops an invalid remote command template and keeps other settings", () => {
    const settings = decodeServerSettings({
      worktreesDirectory: "/work",
      remoteFileManagerCommand: "yazi {file}",
    });

    expect(settings.remoteFileManagerCommand).toBeUndefined();
    expect(settings.worktreesDirectory).toBe("/work");
  });
});

describe("LaunchEditorInput.remote", () => {
  const launch = (remote: unknown) => ({ cwd: "/work/a.ts", editor: "custom:Neovim", remote });

  it("accepts a host name and a user name", () => {
    expect(
      isLaunchEditorInput(
        launch({ host: "bullerbyn.tail1234.ts.net", username: "sqve_1", isFile: true }),
      ),
    ).toBe(true);
    expect(isLaunchEditorInput(launch({ host: "bullerbyn", isFile: false }))).toBe(true);
  });

  it("rejects a host that ssh would read as an option", () => {
    expect(isLaunchEditorInput(launch({ host: "-oProxyCommand=touch", isFile: true }))).toBe(false);
  });

  it("rejects a user name that ssh would read as an option", () => {
    expect(isLaunchEditorInput(launch({ host: "bullerbyn", username: "-x", isFile: true }))).toBe(
      false,
    );
  });

  it("rejects a host or user name with shell or ssh characters", () => {
    expect(isLaunchEditorInput(launch({ host: "a b", isFile: true }))).toBe(false);
    expect(isLaunchEditorInput(launch({ host: "a@b", isFile: true }))).toBe(false);
    expect(isLaunchEditorInput(launch({ host: "a", username: "u;x", isFile: true }))).toBe(false);
  });
});
