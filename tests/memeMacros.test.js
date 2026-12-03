import test from "node:test";
import assert from "node:assert/strict";
import {
  deleteMemeMacro,
  matchesMacroShortcut,
  parseMacroShortcut,
  readMemeMacros,
  saveMemeMacro,
} from "../src/ui/services/memeMacros.js";

function createStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("macro shortcut parsing requires safe modifier combinations", () => {
  assert.deepEqual(parseMacroShortcut("control+alt+1"), {
    ctrl: true,
    meta: false,
    alt: true,
    shift: false,
    key: "1",
  });
  assert.throws(() => parseMacroShortcut("Ctrl+Z"), /reserved/);
  assert.throws(() => parseMacroShortcut("Ctrl+Shift+R"), /reserved/);
  assert.throws(() => parseMacroShortcut("Shift+1"), /Ctrl\/Cmd/);
  assert.equal(matchesMacroShortcut("Ctrl+Alt+1", {
    ctrlKey: true,
    metaKey: false,
    altKey: true,
    shiftKey: false,
    key: "1",
  }), true);
});

test("macros persist, reject duplicate shortcuts, and can be removed", () => {
  const storage = createStorage();
  const macro = {
    id: "macro-1",
    name: "Caption preset",
    shortcut: "Ctrl+Alt+1",
    steps: [{ textLayers: [{ id: "top", text: "Hello" }] }],
  };

  assert.equal(saveMemeMacro(macro, storage).length, 1);
  assert.equal(readMemeMacros(storage)[0].shortcut, "Ctrl+Alt+1");
  assert.throws(() => saveMemeMacro({
    ...macro,
    id: "macro-2",
    shortcut: "Control+Alt+1",
  }, storage), /already assigned/);
  assert.deepEqual(deleteMemeMacro(macro.id, storage), []);
});
