import type { ServerSettings } from "@t3tools/contracts/settings";
import { shellSingleQuote } from "@t3tools/ssh/command";
import {
  commandTemplatePlaceholders,
  customEditorId,
  isCustomEditorId,
  splitCommandTemplate,
  type EditorId,
  type LaunchEditorInput,
  type RemoteLaunchTarget,
} from "@t3tools/contracts/editor";

export interface CustomEditorTarget {
  readonly path: string;
  readonly dir: string;
  readonly line: string | undefined;
  readonly column: string | undefined;
  readonly host?: string;
}

const PLACEHOLDER_PATTERN = /\{([a-z]+)\}/g;

/**
 * Fills placeholders word by word, so a path with spaces stays one argument. A word that names a
 * placeholder without a value is dropped, so `+{line}` disappears when no line is known.
 */
export function expandCustomEditorCommand(
  template: string,
  target: CustomEditorTarget,
): ReadonlyArray<string> {
  const values = new Map<string, string | undefined>([
    ["path", target.path],
    ["dir", target.dir],
    ["line", target.line],
    ["column", target.column],
    ["host", target.host],
  ]);
  const hasValue = (name: string) => values.get(name) !== undefined;

  return (splitCommandTemplate(template) ?? []).flatMap((word) => {
    if (!commandTemplatePlaceholders(word).every(hasValue)) return [];

    return [word.replace(PLACEHOLDER_PATTERN, (_match, name: string) => values.get(name) ?? "")];
  });
}

/** The configured command template that replaces an editor's own launch, if any. */
export function configuredEditorCommand(
  editor: EditorId,
  settings: Pick<ServerSettings, "customEditors" | "fileManagerCommand">,
): string | undefined {
  if (isCustomEditorId(editor)) {
    return settings.customEditors.find((custom) => customEditorId(custom) === editor)?.command;
  }

  return editor === "file-manager" ? settings.fileManagerCommand : undefined;
}

export interface RemoteEditorTarget {
  readonly path: string;
  readonly position?: LaunchEditorInput["position"];
  readonly remote: RemoteLaunchTarget;
}

const HOME_PREFIX = "~/";

// ssh joins its words and the remote shell parses them again. A leading `~/` stays outside the
// quotes so that shell still expands it.
function remoteShellWord(path: string): string {
  if (path === "~") return path;
  if (path.startsWith(HOME_PREFIX)) return HOME_PREFIX + shellSingleQuote(path.slice(2));
  return shellSingleQuote(path);
}

// Remote paths are POSIX whatever this machine runs.
function remoteParentFolder(path: string): string {
  const separator = path.lastIndexOf("/");
  if (separator === -1) return ".";
  return separator === 0 ? "/" : path.slice(0, separator);
}

const optionalString = (value: number | undefined) =>
  value === undefined ? undefined : String(value);

/** Fills a remote command: paths are quoted for the remote shell and never read from local disk. */
export function expandRemoteEditorCommand(
  template: string,
  target: RemoteEditorTarget,
): ReadonlyArray<string> {
  const { remote } = target;
  const dir = remote.isFile ? remoteParentFolder(target.path) : target.path;
  const host = remote.username === undefined ? remote.host : `${remote.username}@${remote.host}`;

  return expandCustomEditorCommand(template, {
    path: remoteShellWord(target.path),
    dir: remoteShellWord(dir),
    line: optionalString(target.position?.line),
    column: optionalString(target.position?.column),
    host,
  });
}

/** The remote command template for an editor, if one is configured. */
export function configuredRemoteEditorCommand(
  editor: EditorId,
  settings: Pick<ServerSettings, "customEditors" | "remoteFileManagerCommand">,
): string | undefined {
  if (isCustomEditorId(editor)) {
    return settings.customEditors.find((custom) => customEditorId(custom) === editor)
      ?.remoteCommand;
  }

  return editor === "file-manager" ? settings.remoteFileManagerCommand : undefined;
}

export type EditorLaunchPlan =
  | { readonly _tag: "Template"; readonly template: string }
  | { readonly _tag: "Stock" }
  | { readonly _tag: "Unknown" }
  | { readonly _tag: "Unsupported" };

/** How the server opens an editor. A remote open never falls back to a local launch. */
export function resolveEditorLaunch(
  input: Pick<LaunchEditorInput, "editor" | "remote">,
  settings:
    | Pick<ServerSettings, "customEditors" | "fileManagerCommand" | "remoteFileManagerCommand">
    | undefined,
): EditorLaunchPlan {
  if (input.remote !== undefined) {
    const template =
      settings === undefined ? undefined : configuredRemoteEditorCommand(input.editor, settings);
    return template === undefined ? { _tag: "Unsupported" } : { _tag: "Template", template };
  }

  const template =
    settings === undefined ? undefined : configuredEditorCommand(input.editor, settings);
  if (template !== undefined) return { _tag: "Template", template };
  return isCustomEditorId(input.editor) ? { _tag: "Unknown" } : { _tag: "Stock" };
}
