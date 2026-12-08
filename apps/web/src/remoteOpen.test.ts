import {
  PrimaryConnectionTarget,
  RelayConnectionTarget,
  SshConnectionProfile,
  SshConnectionTarget,
} from "@t3tools/client-runtime/connection";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { buildRemoteOpenUrl } from "@t3tools/contracts/editor";
import * as Option from "effect/Option";
import { describe, expect, it } from "vite-plus/test";

import {
  planRemoteEditorOpen,
  remoteEditorIds,
  remoteFallbackEditors,
  resolveRemoteOpenState,
} from "./remoteOpen";

const environmentId = EnvironmentId.make("environment-1");

const primaryTarget = (httpBaseUrl: string) =>
  new PrimaryConnectionTarget({
    environmentId,
    label: "sol",
    httpBaseUrl,
    wsBaseUrl: httpBaseUrl.replace("http", "ws"),
  });

const sshRoute = (target: { readonly alias: string; readonly username: string | null }) => ({
  target: new SshConnectionTarget({ environmentId, label: "sol", connectionId: "ssh-1" }),
  profile: Option.some(
    new SshConnectionProfile({
      connectionId: "ssh-1",
      environmentId,
      label: "sol",
      target: { ...target, hostname: "sol.tail1234.ts.net", port: null },
    }),
  ),
});

const TAILSCALE_TARGETS = [
  { kind: "tailscale", host: "sol.tail1234.ts.net" },
  { kind: "mdns", host: "sol.local" },
] as const;

describe("resolveRemoteOpenState", () => {
  it("keeps exec behavior for a loopback primary target", () => {
    expect(
      resolveRemoteOpenState({
        target: primaryTarget("http://127.0.0.1:8000"),
        routes: [],
        isDesktopRenderer: false,
        remoteOpenTargets: TAILSCALE_TARGETS,
        hostEnvironmentId: null,
      }),
    ).toEqual({ mode: "local-exec" });
  });

  it("uses deep links for a primary target reached over the network", () => {
    expect(
      resolveRemoteOpenState({
        target: primaryTarget("https://sol.tail1234.ts.net"),
        routes: [],
        isDesktopRenderer: false,
        remoteOpenTargets: TAILSCALE_TARGETS,
        hostEnvironmentId: null,
      }),
    ).toEqual({
      mode: "remote-links",
      host: { kind: "tailscale", host: "sol.tail1234.ts.net" },
    });
  });

  it("leaves a bare desktop SSH alias for the editor to resolve through SSH config", () => {
    const state = resolveRemoteOpenState({
      target: new SshConnectionTarget({ environmentId, label: "sol", connectionId: "ssh-1" }),
      routes: [sshRoute({ alias: "sol", username: null })],
      isDesktopRenderer: true,
      remoteOpenTargets: [
        { kind: "tailscale", host: "sol.tail1234.ts.net", username: "server-user" },
      ],
      hostEnvironmentId: null,
    });
    expect(state).toEqual({ mode: "remote-links", host: { kind: "ssh-alias", host: "sol" } });
    if (state.mode !== "remote-links") throw new Error("Expected a remote link");
    expect(
      buildRemoteOpenUrl({ editor: "vscode", ...state.host, absolutePath: "/work/project" }),
    ).toBe("vscode://vscode-remote/ssh-remote+sol/work/project?windowId=_blank");
    expect(
      buildRemoteOpenUrl({ editor: "zed", ...state.host, absolutePath: "/work/project" }),
    ).toBe("zed://ssh/sol/work/project");
    expect(
      buildRemoteOpenUrl({ editor: "idea", ...state.host, absolutePath: "/work/project" }),
    ).toBe(
      "jetbrains://gateway/ssh/environment?h=sol&launchIde=true&ideHint=IU&projectHint=%2Fwork%2Fproject",
    );
  });

  it.each([
    { alias: "server", username: "admin-user" },
    { alias: "admin-user@server", username: null },
  ])("keeps one login username in editor links for $alias (username: '$username')", (sshTarget) => {
    const state = resolveRemoteOpenState({
      target: new SshConnectionTarget({ environmentId, label: "server", connectionId: "ssh-1" }),
      routes: [sshRoute(sshTarget)],
      isDesktopRenderer: true,
      remoteOpenTargets: TAILSCALE_TARGETS,
      hostEnvironmentId: null,
    });
    expect(state.mode).toBe("remote-links");
    if (state.mode !== "remote-links") throw new Error("Expected a remote link");
    expect(
      buildRemoteOpenUrl({ editor: "vscode", ...state.host, absolutePath: "/work/project" }),
    ).toBe("vscode://vscode-remote/ssh-remote+admin-user%40server/work/project?windowId=_blank");
    expect(
      buildRemoteOpenUrl({ editor: "zed", ...state.host, absolutePath: "/work/project" }),
    ).toBe("zed://ssh/admin-user@server/work/project");
    expect(
      buildRemoteOpenUrl({ editor: "idea", ...state.host, absolutePath: "/work/project" }),
    ).toBe(
      "jetbrains://gateway/ssh/environment?h=server&launchIde=true&ideHint=IU&projectHint=%2Fwork%2Fproject&u=admin-user",
    );
  });

  it("opens through the saved SSH destination instead of the advertised mDNS name", () => {
    expect(
      resolveRemoteOpenState({
        target: new RelayConnectionTarget({ environmentId, label: "bullerbyn" }),
        routes: [],
        isDesktopRenderer: true,
        remoteOpenTargets: [{ kind: "mdns", host: "bullerbyn.local", username: "server-user" }],
        hostEnvironmentId: null,
        sshDestination: "sqve@bullerbyn",
      }),
    ).toEqual({
      mode: "remote-links",
      host: { kind: "ssh-alias", host: "bullerbyn", username: "sqve" },
    });
  });

  it("opens through the saved SSH destination instead of a saved SSH route", () => {
    expect(
      resolveRemoteOpenState({
        target: new SshConnectionTarget({ environmentId, label: "sol", connectionId: "ssh-1" }),
        routes: [sshRoute({ alias: "admin-user@sol", username: null })],
        isDesktopRenderer: true,
        remoteOpenTargets: TAILSCALE_TARGETS,
        hostEnvironmentId: null,
        sshDestination: "sol-jump",
      }),
    ).toEqual({ mode: "remote-links", host: { kind: "ssh-alias", host: "sol-jump" } });
  });

  it("keeps a local environment local even with a saved SSH destination", () => {
    expect(
      resolveRemoteOpenState({
        target: primaryTarget("http://127.0.0.1:8000"),
        routes: [],
        isDesktopRenderer: false,
        remoteOpenTargets: TAILSCALE_TARGETS,
        hostEnvironmentId: null,
        sshDestination: "sqve@bullerbyn",
      }),
    ).toEqual({ mode: "local-exec" });
  });

  it("reports unavailable when a remote environment advertises no hosts", () => {
    for (const remoteOpenTargets of [[], undefined] as const) {
      expect(
        resolveRemoteOpenState({
          target: new RelayConnectionTarget({ environmentId, label: "sol" }),
          routes: [],
          isDesktopRenderer: false,
          remoteOpenTargets,
          hostEnvironmentId: null,
        }),
      ).toEqual({ mode: "remote-unavailable" });
    }
  });
});

describe("remoteFallbackEditors", () => {
  it("keeps the VS Code fallback for remote links on a Mac", () => {
    expect(
      remoteFallbackEditors({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
        platform: "MacIntel",
        maxTouchPoints: 0,
      }),
    ).toEqual(["vscode"]);
  });
});

describe("buildRemoteOpenUrl", () => {
  it("adds a file position only for confirmed VS Code-family file targets", () => {
    const targets = [
      ["vscode", true, "vscode://vscode-remote/ssh-remote+sol/tmp/my%20file.md:1:1"],
      ["cursor", true, "cursor://vscode-remote/ssh-remote+sol/tmp/my%20file.md:1:1"],
      ["vscode", false, "vscode://vscode-remote/ssh-remote+sol/tmp/my%20file.md?windowId=_blank"],
      [
        "vscode",
        undefined,
        "vscode://vscode-remote/ssh-remote+sol/tmp/my%20file.md?windowId=_blank",
      ],
      ["zed", true, "zed://ssh/sol/tmp/my%20file.md"],
      [
        "pycharm",
        true,
        "jetbrains://gateway/ssh/environment?h=sol&launchIde=true&ideHint=PY&projectHint=%2Ftmp%2Fmy+file.md",
      ],
    ] as const;

    for (const [editor, isFile, expected] of targets) {
      expect(
        buildRemoteOpenUrl({
          editor,
          host: "sol",
          absolutePath: "/tmp/my file.md",
          ...(isFile === undefined ? {} : { isFile }),
        }),
        `${editor}, isFile=${isFile}`,
      ).toBe(expected);
    }
  });
});

describe("remoteEditorIds", () => {
  const localSettings = {
    customEditors: [
      {
        label: "Neovim",
        command: "kitty nvim {path}",
        remoteCommand: "kitty ssh -t {host} nvim {path}",
      },
      { label: "Helix", command: "kitty hx {path}" },
    ],
    remoteFileManagerCommand: "kitty ssh -t {host} yazi {path}",
  };

  it("adds local custom editors that have a remote command and the remote file manager", () => {
    expect(remoteEditorIds(["vscode", "zed"], localSettings)).toEqual([
      "vscode",
      "zed",
      "custom:Neovim",
      "file-manager",
    ]);
  });

  it("keeps only URL editors without local settings or remote commands", () => {
    expect(remoteEditorIds(["vscode"], null)).toEqual(["vscode"]);
    expect(
      remoteEditorIds(["vscode"], { customEditors: [], remoteFileManagerCommand: undefined }),
    ).toEqual(["vscode"]);
  });
});

describe("planRemoteEditorOpen", () => {
  const host = { kind: "ssh-alias", host: "bullerbyn", username: "sqve" } as const;
  const file = { path: "/work/a b.ts", isFile: true, position: { line: 12, column: 4 } };

  it("launches a custom editor on this machine with the remote target and position", () => {
    expect(planRemoteEditorOpen("custom:Neovim", host, file)).toEqual({
      _tag: "Launch",
      input: {
        cwd: "/work/a b.ts",
        editor: "custom:Neovim",
        position: { line: 12, column: 4 },
        remote: { host: "bullerbyn", username: "sqve", isFile: true },
      },
    });
  });

  it("launches the file manager on this machine for a folder", () => {
    expect(
      planRemoteEditorOpen(
        "file-manager",
        { kind: "tailscale", host: "sol.ts.net" },
        {
          path: "/work",
          isFile: false,
        },
      ),
    ).toEqual({
      _tag: "Launch",
      input: {
        cwd: "/work",
        editor: "file-manager",
        remote: { host: "sol.ts.net", isFile: false },
      },
    });
  });

  it("opens a built-in editor through its remote URL", () => {
    expect(planRemoteEditorOpen("vscode", host, file)).toEqual({
      _tag: "Url",
      url: buildRemoteOpenUrl({
        editor: "vscode",
        ...host,
        absolutePath: "/work/a b.ts",
        isFile: true,
      }),
    });
  });

  it("returns nothing for an editor with no remote route", () => {
    expect(planRemoteEditorOpen("trae", host, file)).toBeUndefined();
  });
});
