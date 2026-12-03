import assert from "node:assert/strict";
import test from "node:test";

process.env.VITE_GIPHY_API_KEYS = "first-key, second-key, first-key";
process.env.VITE_GIPHY_API_KEY = "";
const { PROVIDER_CONFIG } = await import("../src/ui/constants/appConstants.js");
const { requestProvider } = await import("../src/ui/services/providerApi.js");

const requestOptions = {
  q: "cats",
  kind: "gif",
  locale: "en_US",
  limit: 30,
};

test("GIPHY retries rate-limited requests with the next unique key", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const attemptedKeys = [];
  globalThis.fetch = async (url) => {
    attemptedKeys.push(new URL(url).searchParams.get("api_key"));
    if (attemptedKeys.length === 1) {
      return new Response("temporarily unavailable", { status: 503 });
    }
    return new Response(JSON.stringify({
      data: [{ id: "gif-1", images: { fixed_width: { url: "https://media.test/gif.gif" } } }],
      pagination: { offset: 0, count: 1, total_count: 1 },
    }), { status: 200 });
  };
  const loggedRequests = [];

  const result = await requestProvider(
    "giphy",
    "search",
    requestOptions,
    (request) => loggedRequests.push(request),
  );

  assert.deepEqual(PROVIDER_CONFIG.giphy.keys, ["first-key", "second-key"]);
  assert.deepEqual(attemptedKeys, ["first-key", "second-key"]);
  assert.equal(result.items.length, 1);
  assert.equal(result.error, undefined);
  assert.equal(loggedRequests.length, 2);
  assert.equal(loggedRequests[0].status, 503);
  assert.equal(loggedRequests[1].status, 200);
  assert.equal(loggedRequests[0].endpoint.includes("first-key"), false);
});

test("GIPHY does not rotate keys for non-retriable client errors", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts += 1;
    return new Response(JSON.stringify({ message: "invalid query" }), { status: 400 });
  };

  const result = await requestProvider("giphy", "search", requestOptions, () => {});

  assert.equal(attempts, 1);
  assert.equal(result.error, "invalid query");
});

test("GIPHY does not rotate keys for a service-worker offline fallback", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts += 1;
    return new Response(JSON.stringify({ message: "Check your connection." }), {
      status: 503,
      headers: { "X-Memes-Offline-Fallback": "true" },
    });
  };

  const result = await requestProvider("giphy", "search", requestOptions, () => {});

  assert.equal(attempts, 1);
  assert.equal(result.error, "Check your connection.");
});

test("GIPHY attempts every configured key before returning a provider error", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const attemptedKeys = [];
  globalThis.fetch = async (url) => {
    attemptedKeys.push(new URL(url).searchParams.get("api_key"));
    return new Response(JSON.stringify({ message: "rate limited" }), { status: 429 });
  };

  const result = await requestProvider("giphy", "search", requestOptions, () => {});

  assert.deepEqual(attemptedKeys, ["second-key", "first-key"]);
  assert.equal(result.error, "rate limited");
});
