import assert from "node:assert/strict";
import test from "node:test";
import {
  applyProviderFilters,
  getNextPageCursor,
  normalizeCategorySearchTerms,
} from "../src/ui/services/providerApi.js";

test("category subcategories normalize into selectable search terms", () => {
  assert.deepEqual(normalizeCategorySearchTerms({
    subcategories: [
      {
        name: "Sitcoms",
        searchterm: "tv sitcoms",
        gif: { images: { fixed_width: { url: "https://media.example/sitcoms.gif" } } },
      },
      { name: "   " },
      null,
    ],
  }), [{
    title: "Sitcoms",
    query: "tv sitcoms",
    imageUrl: "https://media.example/sitcoms.gif",
  }]);
  assert.deepEqual(normalizeCategorySearchTerms({ subcategories: "not-an-array" }), []);
});

test("provider content filters map only to their documented request parameters", () => {
  const giphyUrl = applyProviderFilters(
    new URL("https://api.giphy.com/v1/gifs/search"),
    "giphy",
    {
      giphyRating: "pg-13",
      giphyRemoveLowContrast: true,
      tenorContentFilter: "low",
    },
  );
  assert.equal(giphyUrl.searchParams.get("rating"), "pg-13");
  assert.equal(giphyUrl.searchParams.get("remove_low_contrast"), "true");
  assert.equal(giphyUrl.searchParams.has("contentfilter"), false);

  const tenorUrl = applyProviderFilters(
    new URL("https://tenor.googleapis.com/v2/search"),
    "tenor",
    {
      giphyRating: "r",
      giphyRemoveLowContrast: true,
      tenorContentFilter: "high",
    },
  );
  assert.equal(tenorUrl.searchParams.get("contentfilter"), "high");
  assert.equal(tenorUrl.searchParams.has("rating"), false);
  assert.equal(tenorUrl.searchParams.has("remove_low_contrast"), false);

  const unfilteredGiphyUrl = applyProviderFilters(
    new URL("https://api.giphy.com/v1/gifs/search"),
    "giphy",
    { giphyRating: "all" },
  );
  assert.equal(unfilteredGiphyUrl.searchParams.has("rating"), false);
});

test("GIPHY pagination advances by offset and stops at total or API limit", () => {
  assert.equal(getNextPageCursor(
    "giphy",
    "search",
    { pagination: { offset: 0, count: 30, total_count: 90 } },
    30,
  ), 30);
  assert.equal(getNextPageCursor(
    "giphy",
    "trending",
    { pagination: { offset: 60, count: 30, total_count: 90 } },
    30,
  ), undefined);
  assert.equal(getNextPageCursor(
    "giphy",
    "search",
    { pagination: { offset: 480, count: 30, total_count: 900 } },
    30,
  ), undefined);
});

test("Tenor pagination returns its opaque next cursor and stops on repeated cursors", () => {
  assert.equal(getNextPageCursor(
    "tenor",
    "trending",
    { next: "opaque-cursor" },
    30,
  ), "opaque-cursor");
  assert.equal(getNextPageCursor(
    "tenor",
    "search",
    { next: "same-cursor" },
    30,
    "same-cursor",
  ), undefined);
  assert.equal(getNextPageCursor("tenor", "search", { next: "" }, 30), undefined);
});

test("KLIPY advances only when another page is available", () => {
  assert.equal(getNextPageCursor(
    "klipy",
    "search",
    { data: { current_page: 1, has_next: true } },
    30,
  ), 2);
  assert.equal(getNextPageCursor(
    "klipy",
    "trending",
    { data: { current_page: 3, has_next: false } },
    30,
  ), undefined);
});
