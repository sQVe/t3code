import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vite-plus/test";

import { ComposerWordRuboutExtension, wordRuboutStart } from "./composer-word-rubout";

function makeEditor(content: string | object): Editor & Disposable {
  const editor = new Editor({
    extensions: [StarterKit, ComposerWordRuboutExtension],
    content,
  });
  return Object.assign(editor, { [Symbol.dispose]: () => editor.destroy() });
}

function caretAfter(editor: Editor, text: string) {
  let caret = -1;
  editor.state.doc.descendants((node, pos) => {
    if (caret < 0 && node.isText && node.text!.includes(text)) {
      caret = pos + node.text!.indexOf(text) + text.length;
    }
  });
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, caret)));
}

// A real keydown, as the keymap plugin sees it outside any command.
function pressCtrlW(editor: Editor) {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key: "w", ctrlKey: true, bubbles: true, cancelable: true }),
  );
}

describe("wordRuboutStart", () => {
  it.each([
    ["fix the bug", 11, 8],
    ["fix the bug  ", 13, 8],
    ["path/to/file.ts", 15, 0],
    ["a b", 1, 0],
    ["   ", 3, 0],
    ["fix the", 5, 4],
  ])("in %j from %i starts at %i", (text, end, expected) => {
    expect(wordRuboutStart(text, end)).toBe(expected);
  });
});

describe("Ctrl+W in the composer", () => {
  it("deletes the previous whitespace-delimited word", () => {
    using editor = makeEditor("<p>run src/app.ts now</p>");
    caretAfter(editor, "src/app.ts");
    pressCtrlW(editor);
    expect(editor.getText()).toBe("run  now");
  });

  it("deletes trailing whitespace along with the word before it", () => {
    using editor = makeEditor({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "fix the bug   " }] }],
    });
    caretAfter(editor, "bug   ");
    pressCtrlW(editor);
    expect(editor.getText()).toBe("fix the ");
  });

  it("stops at a hard break", () => {
    using editor = makeEditor("<p>first<br>second</p>");
    caretAfter(editor, "second");
    pressCtrlW(editor);
    expect(editor.getHTML()).toBe("<p>first<br></p>");
  });

  it("deletes a selection instead of a word", () => {
    using editor = makeEditor("<p>keep this</p>");
    editor.commands.setTextSelection({ from: 1, to: 5 });
    pressCtrlW(editor);
    expect(editor.getText()).toBe(" this");
  });

  it("joins with the previous line at the start of one", () => {
    using editor = makeEditor("<p>one</p><p>two</p>");
    editor.commands.setTextSelection(6);
    pressCtrlW(editor);
    expect(editor.getHTML()).toBe("<p>onetwo</p>");
  });
});
