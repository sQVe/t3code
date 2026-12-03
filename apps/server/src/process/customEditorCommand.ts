import type { ServerSettings } from "@t3tools/contracts/settings";
import {
  commandTemplatePlaceholders,
  customEditorId,
  isCustomEditorId,
  splitCommandTemplate,
  type EditorId,
} from "@t3tools/contracts/editor";

export interface CustomEditorTarget {
  readonly path: string;
  readonly dir: string;
  readonly line: string | undefined;
  readonly column: string | undefined;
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
