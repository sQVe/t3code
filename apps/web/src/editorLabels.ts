import { editorLabel, type EditorId } from "@t3tools/contracts";

import { getLocalFileManagerName } from "~/lib/utils";
import { msg } from "gt-react";

import { m, type MessageResolver } from "./i18n/messages";

export function editorLabelForPlatform(
  editorId: EditorId,
  platform: string,
  resolve: MessageResolver = m,
): string {
  if (editorId === "file-manager") {
    return getLocalFileManagerName(platform, resolve);
  }

  return editorLabel(editorId) ?? resolve(msg("Editor", { $context: "noun, a code editor app" }));
}

export function openInEditorMenuLabel(
  editorId: EditorId | null,
  resolve: MessageResolver = m,
): string {
  return editorId === null || editorId === "file-manager"
    ? resolve(msg("Open in editor"))
    : resolve(
        msg("Open in {editor}", {
          editor:
            editorLabel(editorId) ??
            resolve(msg("Editor", { $context: "noun, a code editor app" })),
        }),
      );
}
