import assert from "node:assert/strict";
import test from "node:test";
import { buildRouteHash, readRoute } from "../src/ui/utils/routes.js";

test("root and non-search routes remain directly addressable", () => {
  assert.equal(readRoute("#/").page, "home");
  for (const page of ["explore", "reactions", "favorites", "history", "editor", "api"]) {
    assert.equal(readRoute(`#/${page}`).page, page);
  }
  assert.equal(readRoute("#/unknown").page, "home");
  assert.equal(readRoute("#/search").page, "home");
});

test("search routes restore their query and selected view parameters", () => {
  const hash = buildRouteHash("search", {
    query: "cats & dogs",
    kind: "sticker",
    locale: "en_GB",
    providers: ["tenor", "giphy"],
    resultsLayout: "unified",
    paginationMode: "paged",
  });
  assert.equal(
    hash,
    "#/search?q=cats+%26+dogs&kind=sticker&locale=en_GB&providers=tenor%2Cgiphy&layout=unified&pagination=paged",
  );
  assert.deepEqual(readRoute(hash), {
    page: "search",
    query: "cats & dogs",
    kind: "sticker",
    locale: "en_GB",
    providers: ["tenor", "giphy"],
    resultsLayout: "unified",
    paginationMode: "paged",
  });
});

test("invalid search parameters fall back to supported defaults", () => {
  assert.deepEqual(readRoute("#/search?q=hello&kind=invalid&locale=xx_XX&providers=invalid&layout=invalid&pagination=invalid"), {
    page: "search",
    query: "hello",
    kind: "gif",
    locale: "en_US",
    providers: ["giphy", "tenor", "klipy"],
    resultsLayout: "providers",
    paginationMode: "infinite",
  });
});

test("an explicitly empty provider selection stays empty", () => {
  assert.deepEqual(readRoute("#/search?q=hello&providers="), {
    page: "search",
    query: "hello",
    kind: "gif",
    locale: "en_US",
    providers: [],
    resultsLayout: "providers",
    paginationMode: "infinite",
  });
});
