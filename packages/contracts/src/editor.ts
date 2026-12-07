import * as Schema from "effect/Schema";
import { ForwardCompatibleOptional, PositiveInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const EditorLaunchStyle = Schema.Literals(["direct-path", "goto", "line-column"]);
export type EditorLaunchStyle = typeof EditorLaunchStyle.Type;

type EditorDefinition = {
  readonly id: string;
  readonly label: string;
  readonly commands: readonly [string, ...string[]] | null;
  readonly baseArgs?: readonly string[];
  readonly launchStyle: EditorLaunchStyle;
  readonly remoteScheme?: string;
  readonly jetbrainsProductCode?: string;
};

export const EDITORS = [
  {
    id: "cursor",
    label: "Cursor",
    commands: ["cursor"],
    // File and workspace opens must target the IDE even when the Agents Window is active.
    baseArgs: ["--classic"],
    launchStyle: "goto",
    remoteScheme: "cursor",
  },
  { id: "trae", label: "Trae", commands: ["trae"], launchStyle: "goto" },
  { id: "kiro", label: "Kiro", commands: ["kiro"], baseArgs: ["ide"], launchStyle: "goto" },
  {
    id: "vscode",
    label: "VS Code",
    commands: ["code"],
    launchStyle: "goto",
    remoteScheme: "vscode",
  },
  {
    id: "vscode-insiders",
    label: "VS Code Insiders",
    commands: ["code-insiders"],
    launchStyle: "goto",
    remoteScheme: "vscode-insiders",
  },
  {
    id: "vscodium",
    label: "VSCodium",
    commands: ["codium"],
    launchStyle: "goto",
    remoteScheme: "vscodium",
  },
  {
    id: "zed",
    label: "Zed",
    commands: ["zed", "zeditor"],
    launchStyle: "direct-path",
    remoteScheme: "zed",
  },
  {
    id: "antigravity",
    label: "Antigravity",
    // The IDE ships antigravity-ide; agy is the standalone CLI.
    commands: ["antigravity-ide", "agy-ide"],
    launchStyle: "goto",
  },
  {
    id: "idea",
    label: "IntelliJ IDEA",
    commands: ["idea"],
    launchStyle: "line-column",
    jetbrainsProductCode: "IU",
  },
  {
    id: "aqua",
    label: "Aqua",
    commands: ["aqua"],
    launchStyle: "line-column",
    jetbrainsProductCode: "QA",
  },
  {
    id: "clion",
    label: "CLion",
    commands: ["clion"],
    launchStyle: "line-column",
    jetbrainsProductCode: "CL",
  },
  {
    id: "datagrip",
    label: "DataGrip",
    commands: ["datagrip"],
    launchStyle: "line-column",
    jetbrainsProductCode: "DB",
  },
  {
    id: "dataspell",
    label: "DataSpell",
    commands: ["dataspell"],
    launchStyle: "line-column",
    jetbrainsProductCode: "DS",
  },
  {
    id: "goland",
    label: "GoLand",
    commands: ["goland"],
    launchStyle: "line-column",
    jetbrainsProductCode: "GO",
  },
  {
    id: "phpstorm",
    label: "PhpStorm",
    commands: ["phpstorm"],
    launchStyle: "line-column",
    jetbrainsProductCode: "PS",
  },
  {
    id: "pycharm",
    label: "PyCharm",
    commands: ["pycharm"],
    launchStyle: "line-column",
    jetbrainsProductCode: "PY",
  },
  {
    id: "rider",
    label: "Rider",
    commands: ["rider"],
    launchStyle: "line-column",
    jetbrainsProductCode: "RD",
  },
  {
    id: "rubymine",
    label: "RubyMine",
    commands: ["rubymine"],
    launchStyle: "line-column",
    jetbrainsProductCode: "RM",
  },
  {
    id: "rustrover",
    label: "RustRover",
    commands: ["rustrover"],
    launchStyle: "line-column",
    jetbrainsProductCode: "RR",
  },
  {
    id: "webstorm",
    label: "WebStorm",
    commands: ["webstorm"],
    launchStyle: "line-column",
    jetbrainsProductCode: "WS",
  },
  { id: "file-manager", label: "File Manager", commands: null, launchStyle: "direct-path" },
  { id: "devin", label: "Devin", commands: ["devin-desktop"], launchStyle: "goto" },
] as const satisfies ReadonlyArray<EditorDefinition>;

const CUSTOM_EDITOR_ID_PREFIX = "custom:";
const CUSTOM_EDITOR_PLACEHOLDERS: ReadonlySet<string> = new Set(["path", "dir", "line", "column"]);
const REMOTE_EDITOR_PLACEHOLDERS: ReadonlySet<string> = new Set([
  ...CUSTOM_EDITOR_PLACEHOLDERS,
  "host",
]);
const PLACEHOLDER_PATTERN = /\{([a-z]+)\}/g;

export const BuiltInEditorId = Schema.Literals(EDITORS.map((e) => e.id));
export type BuiltInEditorId = typeof BuiltInEditorId.Type;

export const CustomEditorId = Schema.TemplateLiteral([CUSTOM_EDITOR_ID_PREFIX, Schema.String]);
export type CustomEditorId = typeof CustomEditorId.Type;

export const EditorId = Schema.Union([BuiltInEditorId, CustomEditorId]);
export type EditorId = typeof EditorId.Type;

export const isCustomEditorId = (id: EditorId): id is CustomEditorId =>
  id.startsWith(CUSTOM_EDITOR_ID_PREFIX);

/** Words split on whitespace; quotes group words and are removed. Undefined for an unclosed quote. */
export function splitCommandTemplate(template: string): ReadonlyArray<string> | undefined {
  const words: string[] = [];
  let word: string | undefined;
  let quote: string | undefined;

  for (const character of template) {
    if (quote !== undefined) {
      if (character === quote) {
        quote = undefined;
      } else {
        word += character;
      }
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      word ??= "";
    } else if (/\s/.test(character)) {
      if (word !== undefined) words.push(word);
      word = undefined;
    } else {
      word = (word ?? "") + character;
    }
  }

  if (quote !== undefined) return undefined;
  if (word !== undefined) words.push(word);
  return words;
}

export const commandTemplatePlaceholders = (word: string): ReadonlyArray<string> =>
  Array.from(word.matchAll(PLACEHOLDER_PATTERN), (match) => match[1] ?? "");

const hasOnlyKnownPlaceholders = (words: ReadonlyArray<string>, known: ReadonlySet<string>) =>
  words.every((word) => commandTemplatePlaceholders(word).every((name) => known.has(name)));

const isTemplateWithPlaceholders = (known: ReadonlySet<string>) =>
  Schema.makeFilter(
    (template: string) => {
      const words = splitCommandTemplate(template);
      return words !== undefined && words.length > 0 && hasOnlyKnownPlaceholders(words, known);
    },
    {
      expected: `a command with closed quotes and only ${[...known].map((name) => `{${name}}`).join(", ")} placeholders`,
    },
  );

// Editor menu icons are cached under a comma-joined list of editor ids.
const hasNoComma = Schema.makeFilter((label: string) => !label.includes(","), {
  expected: "a label without commas",
});

// The first word picks the program, so a target path must never fill it.
const hasLiteralProgram = Schema.makeFilter(
  (template: string) => {
    const program = splitCommandTemplate(template)?.[0];
    return program === undefined || commandTemplatePlaceholders(program).length === 0;
  },
  { expected: "a command whose first word has no placeholder" },
);

export const CommandTemplate = TrimmedNonEmptyString.check(
  isTemplateWithPlaceholders(CUSTOM_EDITOR_PLACEHOLDERS),
).check(hasLiteralProgram);

/** Runs on the viewing machine for a remote environment; {host} is the SSH destination. */
export const RemoteCommandTemplate = TrimmedNonEmptyString.check(
  isTemplateWithPlaceholders(REMOTE_EDITOR_PLACEHOLDERS),
).check(hasLiteralProgram);

export const CustomEditor = Schema.Struct({
  label: TrimmedNonEmptyString.check(hasNoComma),
  command: CommandTemplate,
  remoteCommand: ForwardCompatibleOptional(RemoteCommandTemplate),
});
export type CustomEditor = typeof CustomEditor.Type;

export const customEditorId = (editor: CustomEditor): CustomEditorId =>
  `${CUSTOM_EDITOR_ID_PREFIX}${editor.label}`;

export const editorLabel = (id: EditorId): string | undefined =>
  isCustomEditorId(id)
    ? id.slice(CUSTOM_EDITOR_ID_PREFIX.length)
    : EDITORS.find((editor) => editor.id === id)?.label;

/** Replaces the custom editors in a discovered editor list with the configured ones. */
export const withCustomEditors = (
  availableEditors: ReadonlyArray<EditorId>,
  customEditors: ReadonlyArray<CustomEditor>,
): ReadonlyArray<EditorId> => [
  ...availableEditors.filter((id) => !isCustomEditorId(id)),
  ...new Set(customEditors.map(customEditorId)),
];

export const FileManagerRevealKind = Schema.Literals(["finder", "file-explorer", "files"]);
export type FileManagerRevealKind = typeof FileManagerRevealKind.Type;

// A leading `-` would make ssh read the destination as an option.
const isSshName = (pattern: RegExp, expected: string) =>
  Schema.makeFilter((name: string) => pattern.test(name), { expected });

export const RemoteLaunchTarget = Schema.Struct({
  host: Schema.String.check(
    isSshName(/^[A-Za-z0-9_][A-Za-z0-9._:-]*$/, "a host name that does not start with -"),
  ),
  username: Schema.optional(
    Schema.String.check(
      isSshName(/^[A-Za-z0-9_][A-Za-z0-9._-]*$/, "a user name that does not start with -"),
    ),
  ),
  isFile: Schema.Boolean,
});
export type RemoteLaunchTarget = typeof RemoteLaunchTarget.Type;

export const LaunchEditorInput = Schema.Struct({
  /** Untrimmed: file names may start or end with spaces. */
  cwd: Schema.NonEmptyString,
  editor: EditorId,
  /** When present, cwd is an exact path; {} opens it without a position. Omit for diagnostic suffix parsing. */
  position: Schema.optional(
    Schema.Struct({
      line: Schema.optional(PositiveInt),
      column: Schema.optional(PositiveInt),
    }),
  ),
  /** Workspace the target belongs to; JetBrains IDEs open positioned files in this project. */
  projectRoot: Schema.optional(TrimmedNonEmptyString),
  /** Only for file-manager; requires the server's shellRevealInFileManager capability. */
  reveal: Schema.optional(Schema.Boolean),
  /** Opens `cwd` on this SSH destination through the editor's remote command on this machine. */
  remote: Schema.optional(RemoteLaunchTarget),
});
export type LaunchEditorInput = typeof LaunchEditorInput.Type;

const remoteSchemeOf = (editor: EditorDefinition): string | undefined =>
  editor.remoteScheme ?? (editor.jetbrainsProductCode === undefined ? undefined : "jetbrains");

export const REMOTE_CAPABLE_EDITOR_IDS: ReadonlyArray<EditorId> = EDITORS.flatMap((editor) =>
  remoteSchemeOf(editor) !== undefined ? [editor.id] : [],
);

export const remoteSchemeForEditor = (id: EditorId): string | undefined => {
  const editor = EDITORS.find((candidate) => candidate.id === id);
  return editor === undefined ? undefined : remoteSchemeOf(editor);
};

// `goto` editors share VS Code's `file:line:col` addressing, so their remote schemes also open
// a local file as `<scheme>://file/<absolute path>[:line[:col]]`. Zed and JetBrains differ.
export const LOCAL_FILE_LINK_SCHEMES: ReadonlyArray<string> = EDITORS.flatMap((editor) =>
  editor.launchStyle === "goto" && "remoteScheme" in editor ? [editor.remoteScheme] : [],
);

export const isLocalEditorFileUrl = (url: URL): boolean =>
  LOCAL_FILE_LINK_SCHEMES.includes(url.protocol.slice(0, -1)) &&
  url.host === "file" &&
  url.username.length === 0 &&
  url.password.length === 0 &&
  url.pathname.length > 1;

export const buildRemoteOpenUrl = (input: {
  readonly editor: EditorId;
  readonly host: string;
  readonly username?: string;
  readonly absolutePath: string;
  readonly isFile?: boolean;
}): string | undefined => {
  const scheme = remoteSchemeForEditor(input.editor);
  if (scheme === undefined) {
    return undefined;
  }
  const editor = EDITORS.find((candidate) => candidate.id === input.editor);
  if (editor !== undefined && "jetbrainsProductCode" in editor) {
    const params = new URLSearchParams({
      h: input.host,
      launchIde: "true",
      ideHint: editor.jetbrainsProductCode,
      projectHint: input.absolutePath.replaceAll("\\", "/"),
    });
    if (input.username !== undefined) {
      params.set("u", input.username);
    }
    return `${scheme}://gateway/ssh/environment?${params.toString()}`;
  }
  // Windows server paths (`C:\...`) appear as `/C:/...` in vscode-remote URIs.
  const posixPath = input.absolutePath.replaceAll("\\", "/");
  const rootedPath = posixPath.startsWith("/") ? posixPath : `/${posixPath}`;
  const encodedHost = encodeURIComponent(input.host);
  if (input.editor === "zed") {
    // Zed roots paths on the system drive, so omit the Windows drive prefix.
    const zedPath = /^[Cc]:[\\/]/.test(input.absolutePath) ? rootedPath.slice(3) : rootedPath;
    const encodedZedPath = zedPath.split("/").map(encodeURIComponent).join("/");
    // Zed reads this segment as ssh URL userinfo, so the `@` stays literal.
    const zedDestination =
      input.username === undefined
        ? encodedHost
        : `${encodeURIComponent(input.username)}@${encodedHost}`;
    return `${scheme}://ssh/${zedDestination}${encodedZedPath}`;
  }
  const encodedPath = rootedPath.split("/").map(encodeURIComponent).join("/");
  const plainDestination =
    input.username === undefined ? input.host : `${input.username}@${input.host}`;
  // Remote-SSH splits the decoded authority on "+", so a destination containing one must use its
  // hex-encoded JSON form instead.
  const destination = plainDestination.includes("+")
    ? Array.from(
        new TextEncoder().encode(JSON.stringify({ hostName: input.host, user: input.username })),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("")
    : plainDestination;
  // VS Code opens a bare vscode-remote path as a folder; a trailing position makes it open the file.
  // Without windowId=_blank, a folder link replaces the user's last active window.
  return `${scheme}://vscode-remote/ssh-remote+${encodeURIComponent(destination)}${encodedPath}${input.isFile ? ":1:1" : "?windowId=_blank"}`;
};

export const RemoteOpenTargetKind = Schema.Literals(["tailscale", "mdns"]);
export type RemoteOpenTargetKind = typeof RemoteOpenTargetKind.Type;

export const RemoteOpenTarget = Schema.Struct({
  kind: RemoteOpenTargetKind,
  host: TrimmedNonEmptyString,
  username: Schema.optionalKey(TrimmedNonEmptyString),
});
export type RemoteOpenTarget = typeof RemoteOpenTarget.Type;

export class ExternalLauncherUnknownEditorError extends Schema.TaggedError<ExternalLauncherUnknownEditorError>()(
  "ExternalLauncherUnknownEditorError",
  {
    editor: Schema.String,
  },
) {
  override get message(): string {
    return `Unknown editor: ${this.editor}`;
  }
}

export class ExternalLauncherUnsupportedEditorError extends Schema.TaggedError<ExternalLauncherUnsupportedEditorError>()(
  "ExternalLauncherUnsupportedEditorError",
  {
    editor: EditorId,
  },
) {
  override get message(): string {
    return `Unsupported editor: ${this.editor}`;
  }
}

export class ExternalLauncherCommandNotFoundError extends Schema.TaggedError<ExternalLauncherCommandNotFoundError>()(
  "ExternalLauncherCommandNotFoundError",
  {
    editor: EditorId,
    command: Schema.String,
  },
) {
  override get message(): string {
    return `Editor command not found: ${this.command}`;
  }
}

export class ExternalLauncherUnsupportedTargetError extends Schema.TaggedError<ExternalLauncherUnsupportedTargetError>()(
  "ExternalLauncherUnsupportedTargetError",
  {
    editor: EditorId,
  },
) {
  override get message(): string {
    return `${this.editor} cannot open a path containing line breaks or double quotes`;
  }
}

export class ExternalLauncherRevealTargetMissingError extends Schema.TaggedError<ExternalLauncherRevealTargetMissingError>()(
  "ExternalLauncherRevealTargetMissingError",
  {
    editor: EditorId,
    target: Schema.String,
  },
) {
  override get message(): string {
    return `No file or folder exists at ${this.target}`;
  }
}

export class ExternalLauncherNoDesktopSessionError extends Schema.TaggedError<ExternalLauncherNoDesktopSessionError>()(
  "ExternalLauncherNoDesktopSessionError",
  {
    editor: EditorId,
    target: Schema.String,
  },
) {
  override get message(): string {
    return "File Explorer cannot open because the T3 Code server runs outside the Windows desktop session";
  }
}

const ExternalLauncherSpawnFields = {
  command: Schema.String,
  args: Schema.Array(Schema.String),
  cause: Schema.Defect(),
};

export class ExternalLauncherBrowserSpawnError extends Schema.TaggedError<ExternalLauncherBrowserSpawnError>()(
  "ExternalLauncherBrowserSpawnError",
  {
    ...ExternalLauncherSpawnFields,
    target: Schema.String,
  },
) {
  override get message(): string {
    return `Failed to launch browser target '${this.target}' with '${[this.command, ...this.args].join(" ")}'`;
  }
}

export class ExternalLauncherEditorSpawnError extends Schema.TaggedError<ExternalLauncherEditorSpawnError>()(
  "ExternalLauncherEditorSpawnError",
  {
    ...ExternalLauncherSpawnFields,
    editor: EditorId,
    target: Schema.String,
  },
) {
  override get message(): string {
    return `Failed to launch '${this.target}' in ${this.editor} with '${[this.command, ...this.args].join(" ")}'`;
  }
}

export const ExternalLauncherError = Schema.Union([
  ExternalLauncherUnknownEditorError,
  ExternalLauncherUnsupportedEditorError,
  ExternalLauncherCommandNotFoundError,
  ExternalLauncherUnsupportedTargetError,
  ExternalLauncherRevealTargetMissingError,
  ExternalLauncherNoDesktopSessionError,
  ExternalLauncherBrowserSpawnError,
  ExternalLauncherEditorSpawnError,
]);
export type ExternalLauncherError = typeof ExternalLauncherError.Type;
