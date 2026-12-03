import assert from "node:assert/strict";
import test from "node:test";
import { mergeProviderPages } from "../src/ui/services/mergeProviderPages.js";

const providers = ["giphy", "tenor", "klipy"];
const item = (provider, id) => ({
  id,
  kind: "gif",
  imageUrl: `https://cdn.example.test/${provider}-${id}.gif`,
  provider,
});

test("provider pages are interleaved and later pages append without reordering earlier items", () => {
  const firstPage = {
    giphy: { items: [item("giphy", "1"), item("giphy", "2")] },
    tenor: { items: [item("tenor", "1"), item("tenor", "2")] },
    klipy: { items: [item("klipy", "1")] },
  };
  const nextPage = {
    giphy: { items: [item("giphy", "3")] },
    tenor: { items: [item("tenor", "3")] },
    klipy: { items: [item("klipy", "2")] },
  };
  const firstView = mergeProviderPages([firstPage], providers);
  const extendedView = mergeProviderPages([firstPage, nextPage], providers);

  assert.deepEqual(firstView.map(({ id, provider }) => `${provider}-${id}`), [
    "giphy-1", "tenor-1", "klipy-1", "giphy-2", "tenor-2",
  ]);
  assert.deepEqual(
    extendedView.slice(0, firstView.length).map(({ id, provider }) => `${provider}-${id}`),
    firstView.map(({ id, provider }) => `${provider}-${id}`),
  );
  assert.deepEqual(
    extendedView.slice(firstView.length).map(({ id, provider }) => `${provider}-${id}`),
    ["giphy-3", "tenor-3", "klipy-2"],
  );
});

test("duplicate media from different providers keeps its position and combined attribution", () => {
  const sharedImage = "https://cdn.example.test/shared.gif";
  const merged = mergeProviderPages([{
    giphy: { items: [{ ...item("giphy", "1"), imageUrl: sharedImage }, item("giphy", "2")] },
    tenor: { items: [{ ...item("tenor", "other"), imageUrl: sharedImage }] },
    klipy: { items: [item("klipy", "1")] },
  }], providers);

  assert.equal(merged.length, 3);
  assert.deepEqual(merged[0].providers, ["giphy", "tenor"]);
  assert.equal(merged[1].provider, "klipy");
  assert.equal(merged[2].id, "2");
});
