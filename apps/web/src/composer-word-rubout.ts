import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

const CHIP = "\ufffc";

/** Start offset of a shell `unix-word-rubout` ending at `end`: trailing whitespace, then one word. */
export function wordRuboutStart(text: string, end: number): number {
  let start = end;
  while (start > 0 && /\s/.test(text[start - 1]!)) start -= 1;
  while (start > 0 && !/\s/.test(text[start - 1]!)) start -= 1;
  return start;
}

// Each inline leaf (chip, hard break) is one position wide, so string offsets match positions.
const leafText = (node: ProseMirrorNode) => (node.type.name === "hardBreak" ? "\n" : CHIP);

/** Ctrl+W deletes back to the previous whitespace, like a shell, on every platform. */
export const ComposerWordRuboutExtension = Extension.create({
  name: "composer-word-rubout",
  addKeyboardShortcuts() {
    return {
      "Ctrl-w": () => {
        const { state } = this.editor;
        const { selection } = state;
        if (!selection.empty) return this.editor.commands.deleteSelection();
        const { $from } = selection;
        if (!$from.parent.isTextblock || $from.parentOffset === 0) {
          // Let Backspace's own handling join lines, lists, and code blocks.
          return this.editor.commands.keyboardShortcut("Backspace");
        }
        const text = $from.parent.textBetween(0, $from.parentOffset, undefined, leafText);
        const start = wordRuboutStart(text, $from.parentOffset);
        return this.editor.commands.deleteRange({ from: $from.start() + start, to: $from.pos });
      },
    };
  },
});
