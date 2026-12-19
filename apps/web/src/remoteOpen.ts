import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ServerSettings } from "@t3tools/contracts/settings";
import {
  connectionRoutes,
  type ConnectionRoute,
  type ConnectionTarget,
} from "@t3tools/client-runtime/connection";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  buildRemoteOpenUrl,
  customEditorId,
  isCustomEditorId,
  REMOTE_CAPABLE_EDITOR_IDS,
  type EditorId,
  type RemoteOpenTarget,
  type LaunchEditorInput,
} from "@t3tools/contracts/editor";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Atom from "effect/reactivity/Atom";
import { useAtomValue } from "@effect/atom-react";

import { browserClientOs, type BrowserIdentity } from "~/connection/clientMetadata";
import { isDesktopLocalConnectionTarget } from "~/connection/desktopLocal";
import { isLoopbackHostname } from "~/environments/primary/target";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useClientSettings } from "~/hooks/useSettings";
import { useStableCallback } from "~/hooks/useStableCallback";
import { environmentPresentations } from "~/state/presentation";
import { hostEnvironmentIdAtom, localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { serverEnvironment } from "~/state/server";
import { readEnvironmentScope, useEnvironmentScope } from "~/state/session";
import { shellEnvironment } from "~/state/shell";
import { useAtomCommand } from "~/state/use-atom-command";

export interface RemoteOpenHost {
  readonly kind: "ssh-alias" | RemoteOpenTarget["kind"];
  readonly host: string;
  readonly username?: string;
}

export type RemoteOpenState =
  | { readonly mode: "local-exec" }
  | { readonly mode: "remote-links"; readonly host: RemoteOpenHost }
  | { readonly mode: "remote-unavailable" };

export type RemoteOpenMode = RemoteOpenState["mode"];

export interface RemoteOpenResolution {
  readonly state: RemoteOpenState;
  readonly isResolved: boolean;
}

const LOCAL_EXEC: RemoteOpenState = { mode: "local-exec" };
const REMOTE_UNAVAILABLE: RemoteOpenState = { mode: "remote-unavailable" };
const UNRESOLVED_REMOTE_OPEN: RemoteOpenResolution = {
  state: LOCAL_EXEC,
  isResolved: false,
};

function parseHostname(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function firstSshTarget(routes: ReadonlyArray<ConnectionRoute>) {
  for (const route of routes) {
    const profile = Option.getOrNull(route.profile);
    if (profile?._tag === "SshConnectionProfile" && profile.target.alias.length > 0) {
      return profile.target;
    }
  }
  return null;
}

/** An explicit username wins over the one in `user@host`. */
function sshAliasHost(destination: string, username: string | null): RemoteOpenHost {
  const userSeparator = destination.lastIndexOf("@");
  const host = userSeparator === -1 ? destination : destination.slice(userSeparator + 1);
  const login = username ?? (userSeparator === -1 ? null : destination.slice(0, userSeparator));
  return { kind: "ssh-alias", host, ...(login === null ? {} : { username: login }) };
}

export function resolveRemoteOpenState(input: {
  readonly target: ConnectionTarget | null;
  /** The environment's saved routes, preferred route first. */
  readonly routes: ReadonlyArray<ConnectionRoute>;
  readonly remoteOpenTargets: ReadonlyArray<RemoteOpenTarget> | undefined;
  readonly isDesktopRenderer: boolean;
  readonly hostEnvironmentId: string | null;
  /** This device's saved SSH destination for the environment, such as `user@host`. */
  readonly sshDestination?: string;
}): RemoteOpenState {
  const { target } = input;
  if (target === null || target.environmentId === input.hostEnvironmentId) {
    return LOCAL_EXEC;
  }
  if (target._tag === "PrimaryConnectionTarget") {
    // Desktop owns its primary even at a non-loopback WSL2 NAT address.
    if (input.isDesktopRenderer) {
      return LOCAL_EXEC;
    }
    const hostname = parseHostname(target.httpBaseUrl);
    if (hostname !== null && isLoopbackHostname(hostname)) {
      return LOCAL_EXEC;
    }
  } else if (isDesktopLocalConnectionTarget(target)) {
    return LOCAL_EXEC;
  }

  if (input.sshDestination !== undefined) {
    return { mode: "remote-links", host: sshAliasHost(input.sshDestination, null) };
  }
  const sshTarget = firstSshTarget(input.routes);
  if (sshTarget !== null) {
    return {
      mode: "remote-links",
      host: sshAliasHost(sshTarget.alias, sshTarget.username?.trim() || null),
    };
  }
  const advertised = input.remoteOpenTargets?.[0];
  if (advertised !== undefined) {
    return { mode: "remote-links", host: advertised };
  }
  return REMOTE_UNAVAILABLE;
}

function remoteOpenStatesEqual(previous: RemoteOpenState, next: RemoteOpenState): boolean {
  if (previous.mode !== next.mode) return false;
  if (previous.mode !== "remote-links" || next.mode !== "remote-links") return true;
  return (
    previous.host.kind === next.host.kind &&
    previous.host.host === next.host.host &&
    previous.host.username === next.host.username
  );
}

// Config pushes recreate presentations; preserve equal resolutions to avoid re-rendering file links.
const remoteOpenResolutionAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((sshDestination: string | undefined) =>
    Atom.make((get): RemoteOpenResolution => {
      const presentation = get(environmentPresentations.presentationAtom(environmentId));
      const entry = presentation?.entry ?? null;
      if (entry === null) {
        return UNRESOLVED_REMOTE_OPEN;
      }
      const next: RemoteOpenResolution = {
        state: resolveRemoteOpenState({
          target: entry.target,
          routes: connectionRoutes(entry),
          remoteOpenTargets: presentation?.serverConfig?.remoteOpenTargets,
          isDesktopRenderer: window.desktopBridge !== undefined,
          hostEnvironmentId: get(hostEnvironmentIdAtom),
          ...(sshDestination === undefined ? {} : { sshDestination }),
        }),
        isResolved: true,
      };
      const previous = Option.getOrNull(get.self<RemoteOpenResolution>());
      return previous !== null &&
        previous.isResolved &&
        remoteOpenStatesEqual(previous.state, next.state)
        ? previous
        : next;
    }).pipe(Atom.withLabel(`remote-open-resolution:${environmentId}`)),
  ),
);

const UNRESOLVED_REMOTE_OPEN_ATOM = Atom.make(UNRESOLVED_REMOTE_OPEN);

export function useRemoteOpenResolution(environmentId: EnvironmentId | null): RemoteOpenResolution {
  const sshDestination = useClientSettings((settings) =>
    environmentId === null ? undefined : settings.remoteOpenSshDestinations[environmentId],
  );
  return useAtomValue(
    environmentId === null
      ? UNRESOLVED_REMOTE_OPEN_ATOM
      : remoteOpenResolutionAtom(environmentId)(sshDestination),
  );
}

export function useRemoteOpenState(environmentId: EnvironmentId | null): RemoteOpenState {
  return useRemoteOpenResolution(environmentId).state;
}

const REMOTE_FALLBACK_EDITORS: ReadonlyArray<EditorId> = ["vscode"];

// Phone and tablet browsers have no desktop editor to receive a vscode:// remote link.
export function remoteFallbackEditors(identity: BrowserIdentity): ReadonlyArray<EditorId> {
  const os = browserClientOs(identity);
  return os === "iOS" || os === "Android" ? [] : REMOTE_FALLBACK_EDITORS;
}

// Probed once per page: installed editors rarely change, and the probe spawns processes.
const remoteCapableEditorsAtom = Atom.make((get): ReadonlyArray<EditorId> => {
  const probe = window.desktopBridge?.probeRemoteEditors;
  probe?.().then(
    (ids) => {
      const remoteCapable = ids.filter((id) => REMOTE_CAPABLE_EDITOR_IDS.includes(id));
      if (remoteCapable.length > 0) get.setSelf(remoteCapable);
    },
    () => undefined,
  );
  return remoteFallbackEditors(navigator);
}).pipe(Atom.keepAlive, Atom.withLabel("remote-capable-editors"));

export function useRemoteCapableEditors(): ReadonlyArray<EditorId> {
  return useAtomValue(remoteCapableEditorsAtom);
}

/** Resolves false when the desktop refuses the URL, including unsupported editor schemes. */
export async function openRemoteEditorUrl(url: string): Promise<boolean> {
  const bridge = window.desktopBridge;
  if (bridge !== undefined) {
    try {
      return await bridge.openExternal(url);
    } catch {
      return false;
    }
  }
  window.location.assign(url);
  return true;
}

const REMOTE_OPEN_HINT_KEY = "t3code:remote-open-hint-seen";

export function useRemoteOpenHint(): readonly [seen: boolean, markSeen: () => void] {
  const [seen, setSeen] = useLocalStorage(REMOTE_OPEN_HINT_KEY, false, Schema.Boolean);
  return [seen, () => setSeen(true)] as const;
}

/** Editors for a remote environment: URL editors, plus this machine's remote commands. */
export function remoteEditorIds(
  remoteCapableEditors: ReadonlyArray<EditorId>,
  localSettings: Pick<ServerSettings, "customEditors" | "remoteFileManagerCommand"> | null,
): ReadonlyArray<EditorId> {
  if (localSettings === null) return remoteCapableEditors;

  const customEditors = localSettings.customEditors.filter(
    (editor) => editor.remoteCommand !== undefined,
  );
  const fileManager: ReadonlyArray<EditorId> =
    localSettings.remoteFileManagerCommand === undefined ? [] : ["file-manager"];
  return [...remoteCapableEditors, ...new Set(customEditors.map(customEditorId)), ...fileManager];
}

export interface RemoteEditorTarget {
  readonly path: string;
  readonly isFile: boolean;
  readonly position?: LaunchEditorInput["position"];
}

export type RemoteEditorOpenPlan =
  | { readonly _tag: "Url"; readonly url: string }
  | { readonly _tag: "Launch"; readonly input: LaunchEditorInput };

/** Custom editors and the file manager run on this machine; other editors open a remote URL. */
export function planRemoteEditorOpen(
  editor: EditorId,
  host: RemoteOpenHost,
  target: RemoteEditorTarget,
): RemoteEditorOpenPlan | undefined {
  if (isCustomEditorId(editor) || editor === "file-manager") {
    return {
      _tag: "Launch",
      input: {
        cwd: target.path,
        editor,
        ...(target.position === undefined ? {} : { position: target.position }),
        remote: {
          host: host.host,
          ...(host.username === undefined ? {} : { username: host.username }),
          isFile: target.isFile,
        },
      },
    };
  }

  const url = buildRemoteOpenUrl({
    editor,
    ...host,
    absolutePath: target.path,
    isFile: target.isFile,
  });
  return url === undefined ? undefined : { _tag: "Url", url };
}

export interface RemoteEditorOpen {
  readonly host: RemoteOpenHost;
  readonly editors: ReadonlyArray<EditorId>;
  /** Resolves false when nothing opened. */
  readonly open: (editor: EditorId, target: RemoteEditorTarget) => Promise<boolean>;
}

const NO_SETTINGS_ATOM = Atom.make(null);

/**
 * Opens a remote environment's files on this machine. Remote commands run through this machine's
 * own server, which exists only in the desktop app.
 */
export function useRemoteEditorOpen(environmentId: EnvironmentId | null): RemoteEditorOpen | null {
  const remote = useRemoteOpenState(environmentId);
  const remoteCapableEditors = useRemoteCapableEditors();
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor, { reportFailure: false });
  const localEnvironmentId = useAtomValue(localEnvironmentIdAtom);
  const launchEnvironmentId =
    window.desktopBridge !== undefined && localEnvironmentId !== environmentId
      ? localEnvironmentId
      : null;
  const canLaunch = useEnvironmentScope(launchEnvironmentId, AuthOrchestrationOperateScope);
  const localSettings = useAtomValue(
    launchEnvironmentId === null
      ? NO_SETTINGS_ATOM
      : serverEnvironment.settingsValueAtom(launchEnvironmentId),
  );
  // Stable, so effects that list it do not resubscribe on every render.
  const open = useStableCallback(
    async (editor: EditorId, target: RemoteEditorTarget): Promise<boolean> => {
      if (remote.mode !== "remote-links") return false;
      const plan = planRemoteEditorOpen(editor, remote.host, target);
      if (plan === undefined) return false;
      if (plan._tag === "Url") return openRemoteEditorUrl(plan.url);
      if (launchEnvironmentId === null) return false;
      if (!readEnvironmentScope(launchEnvironmentId, AuthOrchestrationOperateScope)) return false;

      const result = await openInEditor({ environmentId: launchEnvironmentId, input: plan.input });
      return result._tag === "Success";
    },
  );
  if (remote.mode !== "remote-links") return null;

  return {
    host: remote.host,
    editors: remoteEditorIds(remoteCapableEditors, canLaunch ? localSettings : null),
    open,
  };
}
