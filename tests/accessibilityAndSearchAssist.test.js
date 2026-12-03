import assert from "node:assert/strict";
import test from "node:test";
import { buildMediaAltText, recognizeLocalImageText } from "../src/ui/services/mediaAccessibility.js";
import { getRandomCaption, getSearchSuggestions } from "../src/ui/services/searchAssist.js";
import {
  getUiLanguage,
  isRightToLeftLocale,
  translateUi,
} from "../src/ui/services/uiLocalization.js";

test("generated media descriptions combine titles, provider attribution, and local OCR text", () => {
  assert.equal(
    buildMediaAltText({
      title: "Surprised cat",
      provider: "giphy",
      kind: "gif",
      tags: ["cat", "surprised"],
    }, "Wait, what?"),
    "GIF from giphy: Surprised cat. tags: cat, surprised. text in image: “Wait, what?”.",
  );
  assert.equal(
    buildMediaAltText({ kind: "sticker", title: "", provider: "tenor" }),
    "sticker from tenor: Untitled sticker.",
  );
});

test("local OCR gracefully falls back when the browser has no on-device text detector", async () => {
  assert.equal(await recognizeLocalImageText(null), "");
  const previousDetector = globalThis.TextDetector;
  delete globalThis.TextDetector;
  try {
    assert.equal(await recognizeLocalImageText({}), "");
  } finally {
    if (previousDetector) globalThis.TextDetector = previousDetector;
  }
});

test("local OCR returns bounded text from the browser's on-device detector", async () => {
  const previousDetector = globalThis.TextDetector;
  globalThis.TextDetector = class {
    async detect(image) {
      assert.equal(image.local, true);
      return [{ rawValue: "  HELLO " }, { rawValue: "WORLD" }];
    }
  };
  try {
    assert.equal(await recognizeLocalImageText({ local: true }), "HELLO WORLD");
  } finally {
    if (previousDetector) globalThis.TextDetector = previousDetector;
    else delete globalThis.TextDetector;
  }
});

test("autocomplete ranks prefix matches, then frequent terms, while preserving recency for ties", () => {
  assert.deepEqual(
    getSearchSuggestions("cat", ["cat sleepy", "cute cat", "cat reaction"], {
      "cat sleepy": 2,
      "cat reaction": 5,
    }),
    ["cat reaction", "cat sleepy", "cute cat"],
  );
  assert.deepEqual(getSearchSuggestions("", ["cat"]), []);
});

test("random caption selection stays within the local caption set", () => {
  assert.deepEqual(getRandomCaption(() => 0), {
    top: "ME: JUST ONE MORE MEME",
    bottom: "ALSO ME: IT'S BEEN THREE HOURS",
  });
  assert.equal(getRandomCaption(() => 0.999).top, "I CAN EXPLAIN");
});

test("UI localization falls back to English and recognizes right-to-left locales", () => {
  assert.equal(getUiLanguage("es_MX"), "es");
  assert.equal(translateUi("es_ES", "search.button"), "Buscar");
  assert.equal(translateUi("fr_FR", "search.button"), "Search");
  assert.equal(isRightToLeftLocale("ar_EG"), true);
  assert.equal(isRightToLeftLocale("ja_JP"), false);
});
