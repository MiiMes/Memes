import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const serviceWorkerSource = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");

function createProviderWorker({ fetchImpl, cachedResponse = null }) {
  const listeners = new Map();
  const cache = {
    match: async () => cachedResponse,
    put: async () => {},
    keys: async () => [],
  };
  const sandbox = {
    URL,
    Response,
    fetch: fetchImpl,
    caches: {
      open: async () => cache,
      keys: async () => [],
      match: async () => null,
    },
    console: { error() {} },
    self: {
      location: { href: "https://memes.example/" },
      addEventListener: (name, listener) => listeners.set(name, listener),
      clients: { claim: async () => {} },
      skipWaiting: async () => {},
    },
  };
  vm.runInNewContext(serviceWorkerSource, sandbox);

  let responsePromise;
  const pendingTasks = [];
  listeners.get("fetch")({
    request: {
      method: "GET",
      url: "https://api.giphy.com/v1/gifs/trending?limit=30",
    },
    waitUntil: (promise) => pendingTasks.push(promise),
    respondWith: (promise) => { responsePromise = promise; },
  });
  return {
    responsePromise,
    pendingTasks,
  };
}

test("provider fetch failures return a CORS-readable offline response instead of rejecting", async () => {
  const worker = createProviderWorker({
    fetchImpl: async () => { throw new TypeError("Failed to fetch"); },
  });
  const response = await worker.responsePromise;
  await Promise.all(worker.pendingTasks);

  assert.equal(response.status, 503);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("x-memes-offline-fallback"), "true");
  assert.match((await response.json()).message, /check your connection/i);
});

test("cached provider results are served when the network request fails", async () => {
  const cachedResponse = new Response('{"data":[]}', {
    status: 200,
    headers: { "content-type": "application/json" },
  });
  const worker = createProviderWorker({
    fetchImpl: async () => { throw new TypeError("Failed to fetch"); },
    cachedResponse,
  });
  const response = await worker.responsePromise;
  await Promise.all(worker.pendingTasks);

  assert.equal(response, cachedResponse);
  assert.equal(response.status, 200);
});

test("stale cached provider errors do not override a successful network response", async () => {
  const cachedResponse = new Response('{"message":"Service unavailable"}', {
    status: 503,
    headers: { "content-type": "application/json" },
  });
  const networkResponse = new Response('{"data":[{"id":"fresh"}]}', {
    status: 200,
    headers: { "content-type": "application/json" },
  });
  const worker = createProviderWorker({
    fetchImpl: async () => networkResponse,
    cachedResponse,
  });
  const response = await worker.responsePromise;
  await Promise.all(worker.pendingTasks);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: [{ id: "fresh" }] });
});

test("online provider errors are not hidden by cached successes", async () => {
  const cachedResponse = new Response('{"data":[{"id":"stale"}]}', {
    status: 200,
    headers: { "content-type": "application/json" },
  });
  const networkResponse = new Response('{"message":"rate limited"}', {
    status: 503,
    headers: { "content-type": "application/json" },
  });
  const worker = createProviderWorker({
    fetchImpl: async () => networkResponse,
    cachedResponse,
  });

  const response = await worker.responsePromise;

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { message: "rate limited" });
});
