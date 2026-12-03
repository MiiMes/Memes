import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  TRENDING_SEARCH_PROVIDERS,
} from "../constants/appConstants.js";
import { getLogicalRoute } from "../utils/routes.js";
import { useFavorites } from "./useFavorites.js";
import { useHashRoute } from "./useHashRoute.js";
import { useProviderQueries } from "./useProviderQueries.js";
import { useHistory } from "./useHistory.jsx";
import { rankSimilarMedia } from "../services/visualSimilarity.js";
import { mergeProviderPages } from "../services/mergeProviderPages.js";
import {
  decryptMemeShareToken,
  readMemeShareFromHash,
} from "../services/memeShare.js";
import { getSearchSuggestions } from "../services/searchAssist.js";

const RECENT_SEARCHES_KEY = "memes:recent-searches:v2";
const LEGACY_RECENT_SEARCHES_KEY = "memes:recent-searches:v1";

function readEditorSourceFromHash() {
  const query = globalThis.location?.hash?.split("?").slice(1).join("?") ?? "";
  const params = new URLSearchParams(query);
  const source = params.get("source");
  if (!source) return null;
  try {
    const url = new URL(source);
    if (url.protocol !== "https:") return null;
    return {
      id: `external-${url.href}`,
      title: params.get("title")?.slice(0, 100) || "Shared image",
      imageUrl: url.href,
      provider: "browser-extension",
      kind: "gif",
    };
  } catch {
    return null;
  }
}

function loadRecentSearches() {
  try {
    const saved = globalThis.localStorage.getItem(RECENT_SEARCHES_KEY) ??
      globalThis.localStorage.getItem(LEGACY_RECENT_SEARCHES_KEY);
    const parsed = saved ? JSON.parse(saved) : [];
    const searches = Array.isArray(parsed)
      ? parsed.filter((term) => typeof term === "string").slice(0, 8)
      : Array.isArray(parsed.searches)
        ? parsed.searches.filter((term) => typeof term === "string").slice(0, 8)
        : [];
    const frequencies = !Array.isArray(parsed) && parsed.frequencies &&
      typeof parsed.frequencies === "object" && !Array.isArray(parsed.frequencies)
      ? Object.fromEntries(Object.entries(parsed.frequencies)
        .filter(([term, count]) => typeof term === "string" && Number.isFinite(count) && count > 0)
        .map(([term, count]) => [term, Math.floor(count)]))
      : {};
    return {
      searches,
      frequencies,
      error: "",
    };
  } catch (cause) {
    return {
      searches: [],
      frequencies: {},
      error: `Recent searches could not be loaded. ${cause instanceof Error ? cause.message : ""}`,
    };
  }
}

export function useAppController() {
  const { page, route, navigate, navigateToHash } = useHashRoute();
  const { recordHistory } = useHistory();
  const [sharedMeme] = useState(readMemeShareFromHash);
  const {
    favorites, favoritesError, isFavorite, toggleFavorite,
    collections, collectionsError, createCollection, updateFavorite,
    favoriteFonts, favoriteFontsError, toggleFavoriteFont, exportData, importData,
  } = useFavorites();
  const [editorItem, setEditorItem] = useState(() =>
    sharedMeme.item ?? readEditorSourceFromHash(),
  );
  const [editorInitialCaption, setEditorInitialCaption] = useState(null);
  const [editorSettings, setEditorSettings] = useState(sharedMeme.settings);
  const [encryptedShareToken, setEncryptedShareToken] = useState(sharedMeme.encryptedToken ?? "");
  const [editorFile, setEditorFile] = useState(null);
  const [editorDraft, setEditorDraft] = useState(null);
  const [fileOpenError, setFileOpenError] = useState(sharedMeme.error);
  const [editorReturnHash, setEditorReturnHash] = useState("#/");
  const sharedHashRef = useRef(globalThis.location?.hash ?? "");
  const [query, setQuery] = useState(route.draftQuery);
  const [submittedQuery, setSubmittedQuery] = useState(route.query);
  const [editorSearchEnabled, setEditorSearchEnabled] = useState(false);
  const [kind, setKindState] = useState(route.kind);
  const [locale, setLocaleState] = useState(route.locale);
  const [providers, setProviders] = useState(route.providers);
  const [giphyRating, setGiphyRatingState] = useState(route.giphyRating);
  const [tenorContentFilter, setTenorContentFilterState] = useState(route.tenorContentFilter);
  const [giphyRemoveLowContrast, setGiphyRemoveLowContrastState] = useState(
    route.giphyRemoveLowContrast,
  );
  const [logs, setLogs] = useState([]);
  const [apiAction, setApiAction] = useState(route.apiAction);
  const [apiQuery, setApiQuery] = useState(route.apiQuery);
  const [apiRunId, setApiRunId] = useState(route.apiRunId);
  const [copied, setCopied] = useState(false);
  const [resultsLayout, setResultsLayout] = useState(route.resultsLayout);
  const [paginationMode, setPaginationModeState] = useState(route.paginationMode);
  const [favoritesView, setFavoritesView] = useState(() => ({
    favoritesQuery: route.favoritesQuery,
    collectionFilter: route.collectionFilter,
    tagFilter: route.tagFilter,
    semanticSearch: route.semanticSearch,
  }));
  const [viewLinkFeedback, setViewLinkFeedback] = useState("");
  const [resultsPageIndex, setResultsPageIndex] = useState(route.resultsPageIndex);
  const [similarityState, setSimilarityState] = useState({
    reference: null,
    results: [],
    loading: false,
    error: "",
    skipped: 0,
  });
  const similarityRequestRef = useRef(0);
  const skipRouteSyncRef = useRef(true);
  const initialShareRecordedRef = useRef(false);
  const [recentSearchState, setRecentSearchState] = useState(loadRecentSearches);
  const { searches: recentSearches, frequencies: searchFrequencies, error: recentSearchError } = recentSearchState;
  const searchSuggestions = useMemo(
    () => getSearchSuggestions(query, recentSearches, searchFrequencies),
    [query, recentSearches, searchFrequencies],
  );

  function setKind(nextKind) {
    setKindState(nextKind);
    setResultsPageIndex(0);
  }

  function setLocale(nextLocale) {
    setLocaleState(nextLocale);
    setResultsPageIndex(0);
  }

  function setGiphyRating(nextRating) {
    setGiphyRatingState(nextRating);
    setResultsPageIndex(0);
  }

  function setTenorContentFilter(nextFilter) {
    setTenorContentFilterState(nextFilter);
    setResultsPageIndex(0);
  }

  function setGiphyRemoveLowContrast(nextValue) {
    setGiphyRemoveLowContrastState(nextValue);
    setResultsPageIndex(0);
  }

  function setPaginationMode(nextMode) {
    setPaginationModeState(nextMode);
    setResultsPageIndex(0);
  }

  useEffect(() => {
    skipRouteSyncRef.current = true;
    setQuery(route.draftQuery);
    setSubmittedQuery(route.query);
    setKindState(route.kind);
    setLocaleState(route.locale);
    setProviders(route.providers);
    setGiphyRatingState(route.giphyRating);
    setTenorContentFilterState(route.tenorContentFilter);
    setGiphyRemoveLowContrastState(route.giphyRemoveLowContrast);
    setResultsLayout(route.resultsLayout);
    setPaginationModeState(route.paginationMode);
    setResultsPageIndex(route.resultsPageIndex);
    setApiAction(route.apiAction);
    setApiQuery(route.apiQuery);
    setApiRunId(route.apiRunId);
    setFavoritesView({
      favoritesQuery: route.favoritesQuery,
      collectionFilter: route.collectionFilter,
      tagFilter: route.tagFilter,
      semanticSearch: route.semanticSearch,
    });
  }, [route]);

  useEffect(() => {
    if (page !== "editor") setEditorSearchEnabled(false);
  }, [page]);

  useEffect(() => {
    if (skipRouteSyncRef.current) {
      skipRouteSyncRef.current = false;
      return;
    }
    if (route.page === "editor") return;
    navigate(route.page, {
      query: route.page === "search" ? submittedQuery : "",
      draftQuery: route.page === "home" || route.page === "search" ? query : "",
      kind,
      locale,
      providers,
      giphyRating,
      tenorContentFilter,
      giphyRemoveLowContrast,
      resultsLayout,
      paginationMode,
      resultsPageIndex,
      ...favoritesView,
      apiAction,
      apiQuery,
      apiRunId,
    }, { replace: true });
  }, [
    apiAction,
    apiQuery,
    apiRunId,
    favoritesView,
    kind,
    locale,
    giphyRating,
    tenorContentFilter,
    giphyRemoveLowContrast,
    navigate,
    paginationMode,
    providers,
    query,
    resultsPageIndex,
    resultsLayout,
    route.page,
    submittedQuery,
  ]);

  useEffect(() => {
    if (sharedMeme.item && !initialShareRecordedRef.current) {
      initialShareRecordedRef.current = true;
      recordHistory({ action: "shared", item: sharedMeme.item });
    }
  }, [recordHistory, sharedMeme.item]);

  useEffect(() => {
    function handleSharedHash() {
      const hash = globalThis.location.hash;
      if (hash === sharedHashRef.current) return;
      sharedHashRef.current = hash;
      const shared = readMemeShareFromHash(hash);
      if (!shared.item && !shared.error && !shared.encryptedToken) return;
      if (shared.item) recordHistory({ action: "shared", item: shared.item });
      setEditorItem(shared.item);
      setEditorSettings(shared.settings);
      setEditorInitialCaption(null);
      setEncryptedShareToken(shared.encryptedToken ?? "");
      setEditorFile(null);
      setEditorDraft(null);
      setFileOpenError(shared.error);
      setEditorReturnHash("#/");
    }
    globalThis.addEventListener("hashchange", handleSharedHash);
    return () => globalThis.removeEventListener("hashchange", handleSharedHash);
  }, [recordHistory]);

  const unlockEncryptedShare = useCallback(async (password) => {
    try {
      const shared = await decryptMemeShareToken(encryptedShareToken, password);
      setEditorItem(shared.item);
      setEditorSettings(shared.settings);
      setEncryptedShareToken("");
      setFileOpenError("");
      setEditorReturnHash("#/");
      recordHistory({ action: "shared", item: shared.item });
      return true;
    } catch (cause) {
      setFileOpenError(`Encrypted share could not be opened. ${cause instanceof Error ? cause.message : String(cause)}`);
      return false;
    }
  }, [encryptedShareToken, recordHistory]);

  const openLocalFile = useCallback((file) => {
    setFileOpenError("");
    setEditorItem(null);
    setEditorSettings(null);
    setEditorInitialCaption(null);
    setEditorFile(file);
    setEditorDraft(null);
    setEditorReturnHash(page === "editor" ? "#/" : globalThis.location.hash || "#/");
    navigate("editor");
  }, [navigate, page]);

  useEffect(() => {
    function handleFileOpen(event) {
      if (!(event.detail instanceof Blob)) return;
      if (globalThis.__memesPendingFile === event.detail) {
        globalThis.__memesPendingFile = null;
      }
      openLocalFile(event.detail);
    }
    const handleFileOpenError = (event) => {
      setFileOpenError(`The selected file could not be opened. ${event.detail}`);
      globalThis.__memesFileOpenError = null;
    };
    globalThis.addEventListener("memes:file-open", handleFileOpen);
    globalThis.addEventListener("memes:file-open-error", handleFileOpenError);
    if (globalThis.__memesPendingFile instanceof Blob) {
      handleFileOpen({ detail: globalThis.__memesPendingFile });
    }
    if (globalThis.__memesFileOpenError) {
      handleFileOpenError({ detail: globalThis.__memesFileOpenError });
    }
    return () => {
      globalThis.removeEventListener("memes:file-open", handleFileOpen);
      globalThis.removeEventListener("memes:file-open-error", handleFileOpenError);
    };
  }, [openLocalFile]);

  const logRequest = useCallback((entry) => {
    setLogs((current) => [entry, ...current].slice(0, 100));
  }, []);

  const {
    mediaQuery,
    trendingQuery,
    categoriesQuery,
    apiQueryResult,
  } = useProviderQueries({
    page: page === "editor" && editorSearchEnabled ? "search" : page,
    providers,
    submittedQuery,
    kind,
    locale,
    giphyRating,
    tenorContentFilter,
    giphyRemoveLowContrast,
    apiRunId,
    apiAction,
    apiQuery,
    logRequest,
  });

  useEffect(() => {
    if ((page !== "home" && page !== "search") || paginationMode !== "paged") return;
    const pageCount = mediaQuery.data?.pages?.length ?? 0;
    if (resultsPageIndex < pageCount || mediaQuery.isFetchingNextPage) return;
    if (mediaQuery.hasNextPage) {
      void mediaQuery.fetchNextPage();
    } else if (pageCount) {
      setResultsPageIndex(pageCount - 1);
    }
  }, [
    mediaQuery.data?.pages?.length,
    mediaQuery.fetchNextPage,
    mediaQuery.hasNextPage,
    mediaQuery.isFetchingNextPage,
    page,
    paginationMode,
    resultsPageIndex,
  ]);

  function submitSearch(event) {
    event.preventDefault();
    const term = query.trim();
    if (term) {
      rememberSearch(term);
      recordHistory({
        action: "search",
        query: term,
        kind,
        locale,
        providers,
        giphyRating,
        tenorContentFilter,
        giphyRemoveLowContrast,
        resultsLayout,
        paginationMode,
      });
      navigate("search", {
        query: term,
        kind,
        locale,
        providers,
        giphyRating,
        tenorContentFilter,
        giphyRemoveLowContrast,
        resultsLayout,
        paginationMode,
      });
    }
  }

  function submitEditorSearch(event) {
    event.preventDefault();
    const term = query.trim();
    if (!term) return;
    rememberSearch(term);
    recordHistory({
      action: "search",
      query: term,
      kind,
      locale,
      providers,
      giphyRating,
      tenorContentFilter,
      giphyRemoveLowContrast,
      resultsLayout,
      paginationMode,
    });
    setSubmittedQuery(term);
    setResultsPageIndex(0);
    setEditorSearchEnabled(true);
  }

  function chooseSearch(term, provider, searchKind = kind) {
    const selectedProviders = provider ? [provider] : providers;
    rememberSearch(term);
    recordHistory({
      action: "search",
      query: term,
      kind: searchKind,
      locale,
      providers: selectedProviders,
      giphyRating,
      tenorContentFilter,
      giphyRemoveLowContrast,
      resultsLayout,
      paginationMode,
    });
    navigate("search", {
      query: term,
      kind: searchKind,
      locale,
      providers: selectedProviders,
      giphyRating,
      tenorContentFilter,
      giphyRemoveLowContrast,
      resultsLayout,
      paginationMode,
    });
  }

  function repeatHistorySearch(entry) {
    const term = String(entry.query ?? "").trim();
    if (!term) return;
    const searchKind = entry.kind || kind;
    const searchLocale = entry.locale || locale;
    const selectedProviders = Array.isArray(entry.providers) ? entry.providers : providers;
    const searchGiphyRating = entry.giphyRating || giphyRating;
    const searchTenorContentFilter = entry.tenorContentFilter || tenorContentFilter;
    const searchGiphyRemoveLowContrast = entry.giphyRemoveLowContrast ?? giphyRemoveLowContrast;
    const searchLayout = entry.resultsLayout || resultsLayout;
    const searchPagination = entry.paginationMode || paginationMode;
    setKind(searchKind);
    setLocale(searchLocale);
    setProviders(selectedProviders);
    setGiphyRating(searchGiphyRating);
    setTenorContentFilter(searchTenorContentFilter);
    setGiphyRemoveLowContrast(searchGiphyRemoveLowContrast);
    setResultsLayout(searchLayout);
    setPaginationMode(searchPagination);
    rememberSearch(term);
    recordHistory({
      action: "search",
      query: term,
      kind: searchKind,
      locale: searchLocale,
      providers: selectedProviders,
      giphyRating: searchGiphyRating,
      tenorContentFilter: searchTenorContentFilter,
      giphyRemoveLowContrast: searchGiphyRemoveLowContrast,
      resultsLayout: searchLayout,
      paginationMode: searchPagination,
    });
    navigate("search", {
      query: term,
      kind: searchKind,
      locale: searchLocale,
      providers: selectedProviders,
      giphyRating: searchGiphyRating,
      tenorContentFilter: searchTenorContentFilter,
      giphyRemoveLowContrast: searchGiphyRemoveLowContrast,
      resultsLayout: searchLayout,
      paginationMode: searchPagination,
    });
  }

  function rememberSearch(term) {
    const normalized = term.trim().replace(/\s+/g, " ");
    if (!normalized) return;
    const frequencyKey = normalized.toLocaleLowerCase();
    const nextSearches = [
      normalized,
      ...recentSearches.filter((entry) => entry.toLocaleLowerCase() !== normalized.toLocaleLowerCase()),
    ].slice(0, 8);
    const frequencies = Object.fromEntries(nextSearches.map((entry) => {
      const key = entry.toLocaleLowerCase();
      return [key, (searchFrequencies[key] ?? 0) + Number(key === frequencyKey)];
    }));
    try {
      globalThis.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify({
        searches: nextSearches,
        frequencies,
      }));
      setRecentSearchState({ searches: nextSearches, frequencies, error: "" });
    } catch (cause) {
      setRecentSearchState({
        searches: nextSearches,
        frequencies,
        error: `Recent searches could not be saved. ${cause instanceof Error ? cause.message : ""}`,
      });
    }
  }

  function clearRecentSearches() {
    try {
      globalThis.localStorage.removeItem(RECENT_SEARCHES_KEY);
      globalThis.localStorage.removeItem(LEGACY_RECENT_SEARCHES_KEY);
      setRecentSearchState({ searches: [], frequencies: {}, error: "" });
    } catch (cause) {
      setRecentSearchState({
        searches: recentSearches,
        frequencies: searchFrequencies,
        error: `Recent searches could not be cleared. ${cause instanceof Error ? cause.message : ""}`,
      });
    }
  }

  function openEditor(item, caption = null) {
    setEditorItem(item);
    setEditorSettings(null);
    setEditorInitialCaption(caption);
    setEditorFile(null);
    setEditorDraft(null);
    setEditorReturnHash(page === "editor" ? "#/" : globalThis.location.hash || "#/");
    navigate("editor");
  }

  function openDraftInEditor(draft) {
    setEditorItem(null);
    setEditorSettings(null);
    setEditorInitialCaption(null);
    setEditorFile(null);
    setEditorDraft(draft);
    setEditorReturnHash(page === "editor" ? "#/favorites" : globalThis.location.hash || "#/");
    navigate("editor");
  }

  function closeEditor() {
    setEditorSettings(null);
    setEditorInitialCaption(null);
    setEditorFile(null);
    setEditorDraft(null);
    navigateToHash(editorReturnHash);
  }

  function toggleProvider(provider) {
    setResultsPageIndex(0);
    setProviders((current) =>
      current.includes(provider)
        ? current.filter((entry) => entry !== provider)
        : [...current, provider],
    );
  }

  const visibleResults = useMemo(() => {
    const pages = mediaQuery.data?.pages ?? [];
    return Object.fromEntries(providers.map((provider) => {
      const providerPages = pages.map((pageResult) => pageResult[provider]).filter(Boolean);
      const seenItems = new Set();
      const items = providerPages.flatMap((result) => result.items ?? []).filter((item) => {
        const key = item.id || item.imageUrl;
        if (seenItems.has(key)) return false;
        seenItems.add(key);
        return true;
      });
      return [provider, {
        ...(providerPages.at(-1) ?? {}),
        items,
      }];
    }));
  }, [mediaQuery.data, providers]);

  const unifiedItems = useMemo(
    () => mergeProviderPages(mediaQuery.data?.pages ?? [], providers),
    [mediaQuery.data, providers],
  );

  const pagedResults = useMemo(() => {
    const pages = mediaQuery.data?.pages ?? [];
    const currentPage = pages[resultsPageIndex] ?? {};
    return Object.fromEntries(providers.map((provider) => [
      provider,
      currentPage[provider] ?? { items: [], exhausted: resultsPageIndex > 0 },
    ]));
  }, [mediaQuery.data, providers, resultsPageIndex]);

  const goToPreviousResultsPage = useCallback(() => {
    setResultsPageIndex((current) => Math.max(0, current - 1));
  }, []);

  const goToNextResultsPage = useCallback(async () => {
    const pages = mediaQuery.data?.pages ?? [];
    if (resultsPageIndex < pages.length - 1) {
      setResultsPageIndex(resultsPageIndex + 1);
      return;
    }
    if (!mediaQuery.hasNextPage || mediaQuery.isFetchingNextPage) return;
    const result = await mediaQuery.fetchNextPage();
    if ((result.data?.pages?.length ?? 0) > resultsPageIndex + 1) {
      setResultsPageIndex(resultsPageIndex + 1);
    }
  }, [
    mediaQuery.data,
    mediaQuery.fetchNextPage,
    mediaQuery.hasNextPage,
    mediaQuery.isFetchingNextPage,
    resultsPageIndex,
  ]);

  async function findSimilar(reference) {
    const requestId = similarityRequestRef.current + 1;
    similarityRequestRef.current = requestId;
    setSimilarityState({
      reference,
      results: [],
      loading: true,
      error: "",
      skipped: 0,
    });
    const candidates = [
      ...Object.values(visibleResults).flatMap((result) => result?.items ?? []),
      ...favorites,
    ];
    try {
      const ranked = await rankSimilarMedia(reference, candidates);
      if (requestId !== similarityRequestRef.current) return;
      setSimilarityState({
        reference,
        results: ranked.results,
        loading: false,
        error: ranked.results.length
          ? ""
          : ranked.skipped
            ? `No comparable images were readable. ${ranked.skipped} candidate image(s) may restrict local pixel access.`
            : "No comparable loaded images were found.",
        skipped: ranked.skipped,
      });
    } catch (cause) {
      if (requestId !== similarityRequestRef.current) return;
      setSimilarityState({
        reference,
        results: [],
        loading: false,
        error: cause instanceof Error ? cause.message : String(cause),
        skipped: 0,
      });
    }
  }

  function clearSimilarResults() {
    similarityRequestRef.current += 1;
    setSimilarityState({ reference: null, results: [], loading: false, error: "", skipped: 0 });
  }
  const visibleTrendingSearches = trendingQuery.data ?? {};
  const trendingSearchItems = Object.fromEntries(
    TRENDING_SEARCH_PROVIDERS.map((provider) => [
      provider,
      visibleTrendingSearches[provider]?.items ?? [],
    ]),
  );
  const trendingSearchCount = Math.max(
    0,
    ...Object.values(trendingSearchItems).map((items) => items.length),
  );
  const trendingSearchesByQuery = new Map();
  for (let index = 0; index < trendingSearchCount; index += 1) {
    for (const provider of TRENDING_SEARCH_PROVIDERS) {
      const term = trendingSearchItems[provider][index];
      if (!term) continue;
      const query = String(term.query ?? term.title ?? "").trim().replace(/\s+/g, " ");
      const key = query.toLowerCase();
      if (!key) continue;

      const existing = trendingSearchesByQuery.get(key);
      if (existing) {
        if (!existing.providers.includes(provider)) existing.providers.push(provider);
      } else {
        trendingSearchesByQuery.set(key, {
          ...term,
          title: term.title || query,
          query,
          provider,
          providers: [provider],
        });
      }
    }
  }
  const trendingSearchTerms = Array.from(trendingSearchesByQuery.values())
    .sort((left, right) => right.providers.length - left.providers.length);
  const trendingSearchErrors = TRENDING_SEARCH_PROVIDERS.flatMap((provider) => {
    const error = visibleTrendingSearches[provider]?.error;
    return error ? [{ provider, error }] : [];
  });
  const visibleCategories = categoriesQuery.data ?? {};
  const consoleRoute = getLogicalRoute(apiAction, {
    q: apiQuery.trim(),
    kind,
    locale,
    providers,
  });
  const consoleJson = apiQueryResult.data
    ? {
        routePreview: consoleRoute,
        note: "Client-side provider responses; this static site does not serve this route as an HTTP API.",
        providers: Object.fromEntries(
          Object.entries(apiQueryResult.data).map(([provider, result]) => [
            provider,
            { data: result.raw, error: result.error, endpoint: result.endpoint },
          ]),
        ),
      }
    : null;

  async function copyJson() {
    if (!consoleJson) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(consoleJson, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch (cause) {
      setCopied(false);
    }
  }

  async function copyCurrentViewLink() {
    try {
      if (typeof navigator.clipboard?.writeText !== "function") {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(globalThis.location.href);
      setViewLinkFeedback("Link copied. Paste it to reopen this view.");
    } catch (cause) {
      setViewLinkFeedback(`Link could not be copied. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  return {
    page, route, query, setQuery, submittedQuery, kind, setKind, locale, setLocale,
    giphyRating, setGiphyRating, tenorContentFilter, setTenorContentFilter,
    giphyRemoveLowContrast, setGiphyRemoveLowContrast,
    providers, logs, logRequest, mediaQuery, visibleResults, unifiedItems, pagedResults,
    favorites, favoritesError, isFavorite, toggleFavorite,
    favoriteFonts, favoriteFontsError, toggleFavoriteFont, exportData, importData,
    collections, collectionsError, createCollection, updateFavorite,
    editorItem, editorSettings, editorFile, editorDraft, editorInitialCaption, fileOpenError,
    encryptedShareToken, unlockEncryptedShare,
    openEditor, openDraftInEditor, closeEditor,
    trendingSearchTerms, trendingSearchErrors, visibleCategories, categoriesQuery,
    apiAction, setApiAction, apiQuery, setApiQuery, apiQueryResult,
    consoleRoute, consoleJson, copied, copyJson, submitSearch, submitEditorSearch,
    setEditorSearchEnabled, chooseSearch,
    recentSearches, searchSuggestions, recentSearchError, clearRecentSearches,
    resultsLayout, setResultsLayout, paginationMode, setPaginationMode,
    resultsPageIndex, goToPreviousResultsPage, goToNextResultsPage, repeatHistorySearch,
    favoritesView, setFavoritesView, copyCurrentViewLink, viewLinkFeedback,
    similarityState, findSimilar, clearSimilarResults,
    toggleProvider, runApi: () => setApiRunId((current) => current + 1),
    clearLogs: () => setLogs([]),
  };
}
