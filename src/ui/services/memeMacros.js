const STORAGE_KEY = "memes:keyboard-macros:v1";
const MAX_MACROS = 20;
const MAX_STEPS = 20;
const MAX_STORAGE_CHARACTERS = 500_000;
const RESERVED_KEYS = new Set([
  "c", "d", "escape", "f", "h", "j", "k", "l", "n", "o", "p", "r", "s",
  "t", "u", "w", "y", "z",
]);

export function parseMacroShortcut(value) {
  if (typeof value !== "string") throw new Error("Enter a key combination such as Ctrl+Alt+1.");
  const parts = value.split("+").map((part) => part.trim().toLowerCase()).filter(Boolean);
  const modifiers = new Set();
  let key = "";
  for (const part of parts) {
    if (["ctrl", "control", "cmd", "meta", "alt", "shift"].includes(part)) {
      const normalized = part === "control" ? "ctrl" : part === "cmd" ? "meta" : part;
      if (modifiers.has(normalized)) throw new Error("A modifier cannot appear twice in a shortcut.");
      modifiers.add(normalized);
    } else if (!key && (/^[a-z0-9]$/.test(part) || /^f(?:[1-9]|1[0-2])$/.test(part))) {
      key = part;
    } else {
      throw new Error("Use one letter, number, or function key with Ctrl/Cmd and Alt or Shift.");
    }
  }
  if (key && RESERVED_KEYS.has(key)) {
    throw new Error("That key is reserved for an editor or browser shortcut.");
  }
  if (!key || (!modifiers.has("ctrl") && !modifiers.has("meta")) ||
    (!modifiers.has("alt") && !modifiers.has("shift"))) {
    throw new Error("A macro shortcut must include Ctrl/Cmd and Alt or Shift.");
  }
  return {
    ctrl: modifiers.has("ctrl"),
    meta: modifiers.has("meta"),
    alt: modifiers.has("alt"),
    shift: modifiers.has("shift"),
    key,
  };
}

export function matchesMacroShortcut(shortcut, event) {
  let parsed;
  try {
    parsed = parseMacroShortcut(shortcut);
  } catch {
    return false;
  }
  return event.ctrlKey === parsed.ctrl &&
    event.metaKey === parsed.meta &&
    event.altKey === parsed.alt &&
    event.shiftKey === parsed.shift &&
    event.key.toLowerCase() === parsed.key;
}

function normalizeMacro(macro) {
  if (
    !macro ||
    typeof macro.id !== "string" ||
    typeof macro.name !== "string" ||
    typeof macro.shortcut !== "string" ||
    !Array.isArray(macro.steps) ||
    macro.steps.length < 1 ||
    macro.steps.length > MAX_STEPS ||
    macro.steps.some((step) => !step || typeof step !== "object" || Array.isArray(step))
  ) {
    throw new Error("A saved macro is invalid.");
  }
  const parsedShortcut = parseMacroShortcut(macro.shortcut);
  const shortcut = [
    ...(parsedShortcut.ctrl ? ["Ctrl"] : []),
    ...(parsedShortcut.meta ? ["Cmd"] : []),
    ...(parsedShortcut.alt ? ["Alt"] : []),
    ...(parsedShortcut.shift ? ["Shift"] : []),
    parsedShortcut.key.toUpperCase(),
  ].join("+");
  return {
    id: macro.id.slice(0, 100),
    name: macro.name.trim().slice(0, 60),
    shortcut,
    steps: macro.steps,
  };
}

export function readMemeMacros(storage = globalThis.localStorage) {
  const serialized = storage.getItem(STORAGE_KEY);
  if (!serialized) return [];
  if (serialized.length > MAX_STORAGE_CHARACTERS) {
    throw new Error("Saved macros exceed the local storage limit.");
  }
  let parsed;
  try {
    parsed = JSON.parse(serialized);
  } catch (cause) {
    throw new Error("Saved macros could not be decoded.", { cause });
  }
  if (!Array.isArray(parsed) || parsed.length > MAX_MACROS) {
    throw new Error("Saved macros have an invalid format.");
  }
  const macros = parsed.map(normalizeMacro);
  if (new Set(macros.map(({ id }) => id)).size !== macros.length) {
    throw new Error("Saved macro IDs must be unique.");
  }
  return macros;
}

export function saveMemeMacro(macro, storage = globalThis.localStorage) {
  const normalized = normalizeMacro(macro);
  if (!normalized.name) throw new Error("Enter a name for this macro.");
  const current = readMemeMacros(storage);
  const duplicateShortcut = current.find((entry) =>
    entry.id !== normalized.id &&
    entry.shortcut.toLocaleLowerCase() === normalized.shortcut.toLocaleLowerCase(),
  );
  if (duplicateShortcut) {
    throw new Error(`That shortcut is already assigned to “${duplicateShortcut.name}”.`);
  }
  const next = [
    normalized,
    ...current.filter((entry) => entry.id !== normalized.id),
  ].slice(0, MAX_MACROS);
  const serialized = JSON.stringify(next);
  if (serialized.length > MAX_STORAGE_CHARACTERS) {
    throw new Error("These macros exceed the local storage limit. Remove steps or large drawing layers.");
  }
  storage.setItem(STORAGE_KEY, serialized);
  return next;
}

export function deleteMemeMacro(id, storage = globalThis.localStorage) {
  const next = readMemeMacros(storage).filter((macro) => macro.id !== id);
  storage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
