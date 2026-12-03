import assert from "node:assert/strict";
import test from "node:test";
import { updateStoredFavorites } from "../src/ui/services/favorites.js";

test("batch favorite updates persist all tag changes with one write", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const writes = [];
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { setItem: (...args) => writes.push(args) },
  });
  try {
    const favorites = [
      { id: "one", provider: "giphy", kind: "gif", imageUrl: "https://example.test/one.gif", tags: [] },
      { id: "two", provider: "tenor", kind: "gif", imageUrl: "https://example.test/two.gif", tags: ["existing"] },
    ];
    const result = updateStoredFavorites(favorites, favorites.map((item) => ({
      item,
      details: { tags: [...item.tags, "Reaction/Happy"] },
    })));

    assert.equal(result.error, "");
    assert.deepEqual(result.favorites.map(({ tags }) => tags), [
      ["Reaction/Happy"],
      ["existing", "Reaction/Happy"],
    ]);
    assert.equal(writes.length, 1);
    assert.deepEqual(JSON.parse(writes[0][1]).map(({ tags }) => tags), [
      ["Reaction/Happy"],
      ["existing", "Reaction/Happy"],
    ]);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("batch favorite updates keep the original state when persistence fails", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { setItem: () => { throw new Error("storage full"); } },
  });
  try {
    const favorite = {
      id: "one",
      provider: "giphy",
      kind: "gif",
      imageUrl: "https://example.test/one.gif",
      tags: [],
    };
    const result = updateStoredFavorites([favorite], [
      { item: favorite, details: { tags: ["Reaction/Happy"] } },
    ]);
    assert.equal(result.favorites[0], favorite);
    assert.match(result.error, /storage full/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});
