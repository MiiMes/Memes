import { LOCALES, MEDIA_TYPES, PROVIDERS } from "../constants/appConstants.js";

const ROUTE_PAGES = new Set(["explore", "reactions", "favorites", "history", "editor", "api"]);
const MEDIA_KINDS = new Set(MEDIA_TYPES.map(([kind]) => kind));
const LOCALE_CODES = new Set(LOCALES.map(([locale]) => locale));

export function readRoute(hash = globalThis.location?.hash ?? "") {
  const [path = "", query = ""] = String(hash).replace(/^#/, "").split("?", 2);
  const pageName = path.replace(/^\/+|\/+$/g, "").split("/")[0];
  const params = new URLSearchParams(query);
  const searchTerm = params.get("q")?.trim() ?? "";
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
    kind: MEDIA_KINDS.has(params.get("kind")) ? params.get("kind") : "gif",
    locale: LOCALE_CODES.has(params.get("locale")) ? params.get("locale") : "en_US",
    providers: selectedProviders.length || providerParam === "" ? selectedProviders : [...PROVIDERS],
    resultsLayout: params.get("layout") === "unified" ? "unified" : "providers",
    paginationMode: params.get("pagination") === "paged" ? "paged" : "infinite",
  };
}

export function buildRouteHash(page, {
  query = "",
  kind = "gif",
  locale = "en_US",
  providers = PROVIDERS,
  resultsLayout = "providers",
  paginationMode = "infinite",
} = {}) {
  if (page !== "search" || !query.trim()) {
    return page === "home" ? "#/" : `#/${page}`;
  }

  const params = new URLSearchParams({ q: query.trim() });
  if (kind !== "gif") params.set("kind", kind);
  if (locale !== "en_US") params.set("locale", locale);
  if (providers.join(",") !== PROVIDERS.join(",")) params.set("providers", providers.join(","));
  if (resultsLayout !== "providers") params.set("layout", resultsLayout);
  if (paginationMode !== "infinite") params.set("pagination", paginationMode);
  return `#/search?${params}`;
}

export function readPage() {
  return readRoute().page;
}

export function getLogicalRoute(action, { q, kind, locale, providers }) {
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
  return `GET ${route}?${params}`;
}
