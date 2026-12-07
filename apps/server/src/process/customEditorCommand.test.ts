import { describe, expect, it } from "vite-plus/test";

import {
  configuredEditorCommand,
  configuredRemoteEditorCommand,
  expandCustomEditorCommand,
  expandRemoteEditorCommand,
  resolveEditorLaunch,
} from "./customEditorCommand.ts";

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

describe("expandRemoteEditorCommand", () => {
  const remoteFile = {
    path: "/work/a b;rm -rf ~/it's.ts",
    position: { line: 12, column: 4 },
    remote: { host: "bullerbyn", username: "sqve", isFile: true },
  };

  it("quotes the path once for the remote shell and fills the ssh destination", () => {
    expect(
      expandRemoteEditorCommand("kitty ssh -t {host} nvim +{line} {path}", remoteFile),
    ).toEqual([
      "kitty",
      "ssh",
      "-t",
      "sqve@bullerbyn",
      "nvim",
      "+12",
      `'/work/a b;rm -rf ~/it'\\''s.ts'`,
    ]);
  });

  it("uses the bare host when the route has no user name", () => {
    expect(
      expandRemoteEditorCommand("ssh {host} nvim {path}", {
        ...remoteFile,
        remote: { host: "bullerbyn", isFile: true },
      }).slice(0, 2),
    ).toEqual(["ssh", "bullerbyn"]);
  });

  it("fills {dir} with the parent folder of a file", () => {
    expect(
      expandRemoteEditorCommand("ssh {host} cd {dir}", {
        path: "/work/my project/a.ts",
        remote: { host: "bullerbyn", isFile: true },
      }).at(-1),
    ).toBe("'/work/my project'");
  });

  it("fills {dir} with the folder itself for a folder", () => {
    expect(
      expandRemoteEditorCommand("ssh {host} yazi {dir}", {
        path: "/work/my project",
        remote: { host: "bullerbyn", isFile: false },
      }).at(-1),
    ).toBe("'/work/my project'");
  });

  it("leaves a leading ~/ for the remote shell to expand", () => {
    expect(
      expandRemoteEditorCommand("ssh {host} nvim {path}", {
        path: "~/notes/a b.md",
        remote: { host: "bullerbyn", isFile: true },
      }).at(-1),
    ).toBe("~/'notes/a b.md'");
  });

  it("keeps a position-like suffix in the file name and drops unknown positions", () => {
    expect(
      expandRemoteEditorCommand("ssh {host} nvim +{line} {path}", {
        path: "/work/report:12",
        remote: { host: "bullerbyn", isFile: true },
      }),
    ).toEqual(["ssh", "bullerbyn", "nvim", "'/work/report:12'"]);
  });
});

describe("configuredRemoteEditorCommand", () => {
  const settings = {
    customEditors: [
      { label: "Neovim", command: "kitty nvim {path}", remoteCommand: "ssh {host} nvim {path}" },
      { label: "Helix", command: "kitty hx {path}" },
    ],
    remoteFileManagerCommand: "ssh {host} yazi {path}",
  };

  it("returns the remote command of a configured custom editor", () => {
    expect(configuredRemoteEditorCommand("custom:Neovim", settings)).toBe("ssh {host} nvim {path}");
  });

  it("returns nothing for a custom editor without a remote command", () => {
    expect(configuredRemoteEditorCommand("custom:Helix", settings)).toBeUndefined();
  });

  it("returns the remote file manager command only when configured", () => {
    expect(configuredRemoteEditorCommand("file-manager", settings)).toBe("ssh {host} yazi {path}");
    expect(
      configuredRemoteEditorCommand("file-manager", {
        customEditors: [],
        remoteFileManagerCommand: undefined,
      }),
    ).toBeUndefined();
  });

  it("returns nothing for a built-in editor", () => {
    expect(configuredRemoteEditorCommand("vscode", settings)).toBeUndefined();
  });
});

describe("resolveEditorLaunch", () => {
  const settings = {
    customEditors: [
      { label: "Neovim", command: "kitty nvim {path}", remoteCommand: "ssh {host} nvim {path}" },
      { label: "Helix", command: "kitty hx {path}" },
    ],
    fileManagerCommand: undefined,
    remoteFileManagerCommand: undefined,
  };
  const remote = { host: "bullerbyn", isFile: true };

  it("uses the local command, then the stock launch, for a local open", () => {
    expect(resolveEditorLaunch({ editor: "custom:Neovim" }, settings)).toEqual({
      _tag: "Template",
      template: "kitty nvim {path}",
    });
    expect(resolveEditorLaunch({ editor: "file-manager" }, settings)).toEqual({ _tag: "Stock" });
    expect(resolveEditorLaunch({ editor: "custom:Gone" }, settings)).toEqual({ _tag: "Unknown" });
  });

  it("uses the remote command for a remote open", () => {
    expect(resolveEditorLaunch({ editor: "custom:Neovim", remote }, settings)).toEqual({
      _tag: "Template",
      template: "ssh {host} nvim {path}",
    });
  });

  it("never falls back to a local launch for a remote open", () => {
    for (const editor of ["custom:Helix", "file-manager", "vscode", "custom:Gone"] as const) {
      expect(resolveEditorLaunch({ editor, remote }, settings)).toEqual({ _tag: "Unsupported" });
    }
    expect(resolveEditorLaunch({ editor: "custom:Neovim", remote }, undefined)).toEqual({
      _tag: "Unsupported",
    });
  });
});
