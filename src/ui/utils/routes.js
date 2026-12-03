import {
  GIPHY_RATINGS,
  LOCALES,
  MEDIA_TYPES,
  PROVIDERS,
  TENOR_CONTENT_FILTERS,
} from "../constants/appConstants.js";

const ROUTE_PAGES = new Set(["explore", "reactions", "favorites", "history", "editor", "api"]);
const MEDIA_KINDS = new Set(MEDIA_TYPES.map(([kind]) => kind));
const LOCALE_CODES = new Set(LOCALES.map(([locale]) => locale));
const API_ACTIONS = new Set(["search", "trending", "trending-searches", "categories"]);
const GIPHY_RATING_VALUES = new Set(GIPHY_RATINGS.map(([value]) => value));
const TENOR_CONTENT_FILTER_VALUES = new Set(TENOR_CONTENT_FILTERS.map(([value]) => value));

export function readRoute(hash = globalThis.location?.hash ?? "") {
  const [path = "", query = ""] = String(hash).replace(/^#/, "").split("?", 2);
  const pageName = path.replace(/^\/+|\/+$/g, "").split("/")[0];
  const params = new URLSearchParams(query);
  const searchTerm = params.get("q")?.trim() ?? "";
  const parsedResultPage = Number(params.get("resultPage"));
  const page = pageName === "search" && searchTerm
    ? "search"
    : ROUTE_PAGES.has(pageName)
      ? pageName
      : "home";
  const providerParam = params.get("providers");
  const selectedProviders = !params.has("providers")
    ? [...PROVIDERS]
    : providerParam === ""
      ? []
      : [...new Set(providerParam.split(",").filter((provider) => PROVIDERS.includes(provider)))];

  return {
    page,
    query: page === "search" ? searchTerm : "",
    draftQuery: page === "search"
      ? params.get("draft") ?? searchTerm
      : page === "home" ? params.get("draft") ?? "" : "",
    kind: MEDIA_KINDS.has(params.get("kind")) ? params.get("kind") : "gif",
    locale: LOCALE_CODES.has(params.get("locale")) ? params.get("locale") : "en_US",
    providers: selectedProviders.length || providerParam === "" ? selectedProviders : [...PROVIDERS],
    giphyRating: GIPHY_RATING_VALUES.has(params.get("rating")) ? params.get("rating") : "g",
    tenorContentFilter: TENOR_CONTENT_FILTER_VALUES.has(params.get("tenorFilter"))
      ? params.get("tenorFilter")
      : "medium",
    giphyRemoveLowContrast: params.get("lowContrast") === "1",
    resultsLayout: params.get("layout") === "unified" ? "unified" : "providers",
    paginationMode: params.get("pagination") === "paged" ? "paged" : "infinite",
    resultsPageIndex: (page === "home" || page === "search") &&
      params.get("pagination") === "paged" &&
      Number.isInteger(parsedResultPage) && parsedResultPage > 0 && parsedResultPage <= 100
      ? parsedResultPage - 1
      : 0,
    favoritesQuery: page === "favorites" ? params.get("q") ?? "" : "",
    collectionFilter: page === "favorites" ? params.get("collection") ?? "" : "",
    tagFilter: page === "favorites" ? params.get("tag") ?? "" : "",
    semanticSearch: page === "favorites" && params.get("meaning") === "1",
    apiAction: API_ACTIONS.has(params.get("action")) ? params.get("action") : "search",
    apiQuery: page === "api" ? params.get("q") ?? "hello" : "hello",
    apiRunId: page === "api" && params.get("run") === "1" ? 1 : 0,
  };
}

export function buildRouteHash(page, {
  query = "",
  draftQuery = "",
  kind = "gif",
  locale = "en_US",
  providers = PROVIDERS,
  giphyRating = "g",
  tenorContentFilter = "medium",
  giphyRemoveLowContrast = false,
  resultsLayout = "providers",
  paginationMode = "infinite",
  resultsPageIndex = 0,
  favoritesQuery = "",
  collectionFilter = "",
  tagFilter = "",
  semanticSearch = false,
  apiAction = "search",
  apiQuery = "hello",
  apiRunId = 0,
  share = "",
} = {}) {
  if (page === "search" && !query.trim()) page = "home";
  if (!["home", "search", ...ROUTE_PAGES].includes(page)) page = "home";

  const params = new URLSearchParams();
  if (page === "search") params.set("q", query.trim());
  if ((page === "home" && draftQuery.trim()) ||
    (page === "search" && draftQuery.trim() && draftQuery.trim() !== query.trim())) {
    params.set("draft", draftQuery.trim());
  }
  if (page === "favorites" && favoritesQuery.trim()) params.set("q", favoritesQuery.trim());
  if (page === "api") {
    if (apiAction !== "search") params.set("action", apiAction);
    if (apiQuery !== "hello") params.set("q", apiQuery);
    if (apiRunId > 0) params.set("run", "1");
  }
  if (kind !== "gif") params.set("kind", kind);
  if (locale !== "en_US") params.set("locale", locale);
  if (providers.join(",") !== PROVIDERS.join(",")) params.set("providers", providers.join(","));
  if (giphyRating !== "g") params.set("rating", giphyRating);
  if (tenorContentFilter !== "medium") params.set("tenorFilter", tenorContentFilter);
  if (giphyRemoveLowContrast) params.set("lowContrast", "1");

  if (page === "search") {
    if (resultsLayout !== "providers") params.set("layout", resultsLayout);
    if (paginationMode !== "infinite") params.set("pagination", paginationMode);
    if (paginationMode === "paged" && resultsPageIndex > 0) {
      params.set("resultPage", String(resultsPageIndex + 1));
    }
  } else if (page === "home") {
    if (resultsLayout !== "providers") params.set("layout", resultsLayout);
    if (paginationMode !== "infinite") params.set("pagination", paginationMode);
    if (paginationMode === "paged" && resultsPageIndex > 0) {
      params.set("resultPage", String(resultsPageIndex + 1));
    }
  } else if (page === "explore" || page === "reactions") {
    if (page === "reactions" && kind !== "gif") params.set("kind", "gif");
  } else if (page === "favorites") {
    if (collectionFilter) params.set("collection", collectionFilter);
    if (tagFilter.trim()) params.set("tag", tagFilter.trim());
    if (semanticSearch) params.set("meaning", "1");
  } else if (page === "editor" && share) {
    params.set("share", share);
  }

  const path = page === "home" ? "/" : `/${page}`;
  const serializedParams = params.toString();
  return `#${path}${serializedParams ? `?${serializedParams}` : ""}`;
}

export function readPage() {
  return readRoute().page;
}

export function getLogicalRoute(action, {
  q,
  kind,
  locale,
  providers,
  giphyRating = "g",
  tenorContentFilter = "medium",
  giphyRemoveLowContrast = false,
}) {
  const route = {
    search: "/api/media/search",
    trending: "/api/media/trending",
    "trending-searches": "/api/trending-searches",
    categories: "/api/categories",
  }[action];
  const params = new URLSearchParams({ providers: providers.join(","), locale });
  if (action === "search") params.set("q", q);
  if (action === "search" || action === "trending" || action === "categories") {
    params.set("kind", kind);
  }
  if (action === "search" || action === "trending") {
    if (providers.includes("giphy")) {
      params.set("rating", giphyRating);
      if (giphyRemoveLowContrast) params.set("lowContrast", "1");
    }
    if (providers.includes("tenor")) params.set("tenorFilter", tenorContentFilter);
  }
  return `GET ${route}?${params}`;
}
