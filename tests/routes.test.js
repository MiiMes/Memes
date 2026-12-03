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
    giphyRating: "pg-13",
    tenorContentFilter: "low",
    giphyRemoveLowContrast: true,
    resultsLayout: "unified",
    paginationMode: "paged",
    resultsPageIndex: 0,
  });
  assert.equal(
    hash,
    "#/search?q=cats+%26+dogs&kind=sticker&locale=en_GB&providers=tenor%2Cgiphy&rating=pg-13&tenorFilter=low&lowContrast=1&layout=unified&pagination=paged",
  );
  assert.deepEqual(readRoute(hash), {
    page: "search",
    query: "cats & dogs",
    draftQuery: "cats & dogs",
    kind: "sticker",
    locale: "en_GB",
    providers: ["tenor", "giphy"],
    giphyRating: "pg-13",
    tenorContentFilter: "low",
    giphyRemoveLowContrast: true,
    resultsLayout: "unified",
    paginationMode: "paged",
    resultsPageIndex: 0,
    favoritesQuery: "",
    collectionFilter: "",
    tagFilter: "",
    semanticSearch: false,
    apiAction: "search",
    apiQuery: "hello",
    apiRunId: 0,
  });
});

test("invalid search parameters fall back to supported defaults", () => {
  assert.deepEqual(readRoute("#/search?q=hello&kind=invalid&locale=xx_XX&providers=invalid&rating=invalid&tenorFilter=invalid&lowContrast=invalid&layout=invalid&pagination=invalid"), {
    page: "search",
    query: "hello",
    draftQuery: "hello",
    kind: "gif",
    locale: "en_US",
    providers: ["giphy", "tenor", "klipy"],
    giphyRating: "g",
    tenorContentFilter: "medium",
    giphyRemoveLowContrast: false,
    resultsLayout: "providers",
    paginationMode: "infinite",
    resultsPageIndex: 0,
    favoritesQuery: "",
    collectionFilter: "",
    tagFilter: "",
    semanticSearch: false,
    apiAction: "search",
    apiQuery: "hello",
    apiRunId: 0,
  });
});

test("an explicitly empty provider selection stays empty", () => {
  assert.deepEqual(readRoute("#/search?q=hello&providers="), {
    page: "search",
    query: "hello",
    draftQuery: "hello",
    kind: "gif",
    locale: "en_US",
    providers: [],
    giphyRating: "g",
    tenorContentFilter: "medium",
    giphyRemoveLowContrast: false,
    resultsLayout: "providers",
    paginationMode: "infinite",
    resultsPageIndex: 0,
    favoritesQuery: "",
    collectionFilter: "",
    tagFilter: "",
    semanticSearch: false,
    apiAction: "search",
    apiQuery: "hello",
    apiRunId: 0,
  });
});

test("page-specific state round-trips for splash, explore, favorites, and API routes", () => {
  const cases = [
    [
      "home",
      { draftQuery: "not submitted", kind: "clip", locale: "en_GB", providers: ["giphy"] },
      "#/?draft=not+submitted&kind=clip&locale=en_GB&providers=giphy",
    ],
    [
      "explore",
      {
        kind: "sticker",
        locale: "fr_FR",
        providers: ["tenor"],
        giphyRating: "r",
        tenorContentFilter: "off",
        giphyRemoveLowContrast: true,
      },
      "#/explore?kind=sticker&locale=fr_FR&providers=tenor&rating=r&tenorFilter=off&lowContrast=1",
    ],
    [
      "favorites",
      {
        favoritesQuery: "joy",
        collectionFilter: "work & friends",
        tagFilter: "lol",
        semanticSearch: true,
        locale: "en_GB",
      },
      "#/favorites?q=joy&locale=en_GB&collection=work+%26+friends&tag=lol&meaning=1",
    ],
    [
      "api",
      { apiAction: "search", apiQuery: "hello world", apiRunId: 1, kind: "sticker" },
      "#/api?q=hello+world&run=1&kind=sticker",
    ],
  ];

  for (const [page, state, expectedHash] of cases) {
    const hash = buildRouteHash(page, state);
    assert.equal(hash, expectedHash);
    const route = readRoute(hash);
    assert.equal(route.page, page);
    if (state.draftQuery) assert.equal(route.draftQuery, state.draftQuery);
    if (state.kind) assert.equal(route.kind, state.kind);
    if (state.locale) assert.equal(route.locale, state.locale);
    if (state.providers) assert.deepEqual(route.providers, state.providers);
    if (state.giphyRating) assert.equal(route.giphyRating, state.giphyRating);
    if (state.tenorContentFilter) assert.equal(route.tenorContentFilter, state.tenorContentFilter);
    if (state.giphyRemoveLowContrast) assert.equal(route.giphyRemoveLowContrast, true);
    if (state.favoritesQuery) assert.equal(route.favoritesQuery, state.favoritesQuery);
    if (state.collectionFilter) assert.equal(route.collectionFilter, state.collectionFilter);
    if (state.tagFilter) assert.equal(route.tagFilter, state.tagFilter);
    if (state.semanticSearch) assert.equal(route.semanticSearch, true);
    if (state.apiQuery) assert.equal(route.apiQuery, state.apiQuery);
    if (state.apiRunId) assert.equal(route.apiRunId, state.apiRunId);
  }
});

test("paged search links restore the selected results page", () => {
  const hash = buildRouteHash("search", {
    query: "cats",
    paginationMode: "paged",
    resultsPageIndex: 2,
  });
  assert.equal(hash, "#/search?q=cats&pagination=paged&resultPage=3");
  assert.equal(readRoute(hash).resultsPageIndex, 2);
});
