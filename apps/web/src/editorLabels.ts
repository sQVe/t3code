import { type EditorId, editorLabel } from "@t3tools/contracts/editor";

import { getLocalFileManagerName } from "~/lib/utils";
import { mSource, msg } from "gt-react";

import type { MessageResolver } from "./i18n/messages";

export function editorLabelForPlatform(
  editorId: EditorId,
  platform: string,
  resolve: MessageResolver = mSource,
): string {
  if (editorId === "file-manager") {
    return getLocalFileManagerName(platform, resolve);
  }

  return editorLabel(editorId) ?? resolve(msg({ context: "noun, a code editor app" })`Editor`);
}

export function openInEditorMenuLabel(
  editorId: EditorId | null,
  resolve: MessageResolver = mSource,
): string {
  return editorId === null || editorId === "file-manager"
    ? resolve(msg("Open in editor"))
    : resolve(
        msg`Open in ${{
          editor:
            editorLabel(editorId) ?? resolve(msg({ context: "noun, a code editor app" })`Editor`),
        }}`,
      );
}
