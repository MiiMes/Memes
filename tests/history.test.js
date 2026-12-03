import assert from "node:assert/strict";
import test from "node:test";
import { readHistory, removeHistory, saveHistory } from "../src/ui/services/history.js";

test("history persists recent entries and excludes temporary media URLs", () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  });

  try {
    const saved = saveHistory([
      {
        id: "clicked-1",
        action: "clicked",
        timestamp: 100,
        item: {
          id: "media-1",
          title: "A reaction",
          provider: "giphy",
          imageUrl: "blob:temporary-media",
        },
      },
    ]);

    assert.equal(saved[0].item.title, "A reaction");
    assert.equal(saved[0].item.imageUrl, undefined);
    assert.deepEqual(readHistory(), saved);
    removeHistory();
    assert.deepEqual(readHistory(), []);
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else delete globalThis.localStorage;
  }
});

test("history is bounded to the most recent 100 entries", () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  });

  try {
    const entries = Array.from({ length: 105 }, (_, index) => ({
      id: `entry-${index}`,
      action: "search",
      query: `term ${index}`,
    }));
    const saved = saveHistory(entries);
    assert.equal(saved.length, 100);
    assert.equal(saved[0].query, "term 0");
    assert.equal(saved.at(-1).query, "term 99");
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else delete globalThis.localStorage;
  }
});
