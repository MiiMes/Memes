const MAX_FONT_BYTES = 5 * 1024 * 1024;

export function getCustomFontName(filename) {
  const base = String(filename ?? "").replace(/\.(?:ttf|woff2)$/i, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .slice(0, 40);
  return `MiiMes ${base || "Custom"} ${Date.now().toString(36)}`;
}

export async function loadCustomFont(file) {
  if (!(file instanceof Blob) || !/\.(?:ttf|woff2)$/i.test(file.name ?? "")) {
    throw new Error("Choose a .ttf or .woff2 font file.");
  }
  if (!file.size || file.size > MAX_FONT_BYTES) {
    throw new Error("Custom font files must be between 1 byte and 5 MB.");
  }
  if (typeof globalThis.FontFace !== "function" || !globalThis.document?.fonts) {
    throw new Error("This browser does not support loading local font files.");
  }
  const family = getCustomFontName(file.name);
  const face = new globalThis.FontFace(family, await file.arrayBuffer());
  await face.load();
  globalThis.document.fonts.add(face);
  return { family, label: file.name.replace(/\.(?:ttf|woff2)$/i, "").slice(0, 50) };
}
