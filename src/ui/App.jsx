import { useEffect, useRef, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { LOCALES } from "./constants/appConstants.js";
import { AccessibilityControls } from "./components/AccessibilityControls.jsx";
import { ApiConsole } from "./components/ApiConsole.jsx";
import { FavoritesSection } from "./components/FavoritesSection.jsx";
import { HistorySection } from "./components/HistorySection.jsx";
import { MemeEditor } from "./components/MemeEditor.jsx";
import {
  MediaContentFilters,
  MediaSwitch,
  ProviderFilters,
} from "./components/MediaComponents.jsx";
import { ProviderSections } from "./components/ProviderSections.jsx";
import { ReactionSections } from "./components/ReactionSections.jsx";
import { SimilarResults } from "./components/SimilarResults.jsx";
import { PwaStatus } from "./components/PwaStatus.jsx";
import { TrendingSearchStrip } from "./components/TrendingSearchStrip.jsx";
import { useAppController } from "./hooks/useAppController.js";
import { HistoryProvider, useHistory } from "./hooks/useHistory.jsx";
import { SEARCH_TAGS, getRandomCaption } from "./services/searchAssist.js";
import { isRightToLeftLocale, translateUi } from "./services/uiLocalization.js";

const COMMANDS = [
  { id: "tour", label: "Start guided editor tour", keywords: "help walkthrough onboarding", action: "editor:tour" },
  { id: "bookmark", label: "Save editor checkpoint", keywords: "snapshot restore history", action: "editor:bookmark" },
  { id: "grid", label: "Toggle editor grid", keywords: "canvas guides alignment", action: "editor:grid" },
  { id: "rulers", label: "Toggle canvas rulers", keywords: "measurement alignment", action: "editor:rulers" },
  { id: "reset-view", label: "Reset canvas zoom and pan", keywords: "workspace view", action: "editor:reset-view" },
  { id: "add-text", label: "Add text layer", keywords: "caption template typography", action: "editor:add-text" },
  { id: "add-watermark", label: "Add watermark", keywords: "template text", action: "editor:add-watermark" },
  { id: "contrast", label: "Toggle contrast filter", keywords: "filters effects", action: "editor:contrast" },
  { id: "pixelate", label: "Toggle pixelate filter", keywords: "filters effects", action: "editor:pixelate" },
  { id: "profile-discord", label: "Apply Discord export profile", keywords: "export optimize", action: "editor:profile-discord" },
  { id: "profile-x", label: "Apply Twitter / X export profile", keywords: "export optimize", action: "editor:profile-x" },
  { id: "profile-reddit", label: "Apply Reddit export profile", keywords: "export optimize", action: "editor:profile-reddit" },
  { id: "profile-tiktok", label: "Apply TikTok export profile", keywords: "export optimize", action: "editor:profile-tiktok" },
  { id: "undo", label: "Undo editor change", keywords: "history back", action: "editor:undo" },
  { id: "redo", label: "Redo editor change", keywords: "history forward", action: "editor:redo" },
  { id: "home", label: "Go to GIF search", keywords: "search home", action: "route:#/" },
  { id: "explore", label: "Open Explore", keywords: "browse templates", action: "route:#/explore" },
  { id: "favorites", label: "Open Favorites", keywords: "library tags collections", action: "route:#/favorites" },
  { id: "history", label: "Open History", keywords: "recent edits", action: "route:#/history" },
];

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

function EncryptedShareUnlock({ onUnlock }) {
  const [password, setPassword] = useState("");
  const [isUnlocking, setIsUnlocking] = useState(false);

  async function submitPassword(event) {
    event.preventDefault();
    setIsUnlocking(true);
    try {
      if (await onUnlock(password)) setPassword("");
    } finally {
      setIsUnlocking(false);
    }
  }

  return (
    <form className="meme-encrypted-share-unlock" onSubmit={submitPassword}>
      <h2>Unlock encrypted meme</h2>
      <p>Enter the passphrase shared separately by the person who sent this link.</p>
      <label className="meme-editor-field">
        <span>Passphrase</span>
        <input
          type="password"
          autoComplete="current-password"
          maxLength={256}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <button type="submit" disabled={isUnlocking || !password}>
        {isUnlocking ? "Decrypting…" : "Unlock edit"}
      </button>
    </form>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <HistoryProvider>
        <MemeApp />
      </HistoryProvider>
      <ReactQueryDevtools buttonPosition="bottom-right" />
    </QueryClientProvider>
  );
}

function MemeApp() {
  const { entries: history, error: historyError, recordHistory, clearHistory } = useHistory();
  const {
    page, route, query, setQuery, submittedQuery, kind, setKind, locale, setLocale,
    giphyRating, setGiphyRating, tenorContentFilter, setTenorContentFilter,
    giphyRemoveLowContrast, setGiphyRemoveLowContrast,
    providers, logs, logRequest, mediaQuery, visibleResults, unifiedItems, trendingSearchTerms,
    trendingSearchErrors, visibleCategories, categoriesQuery, apiAction, setApiAction,
    apiQuery, setApiQuery, apiQueryResult, consoleRoute, consoleJson, copied,
    copyJson, submitSearch, submitEditorSearch, setEditorSearchEnabled,
    chooseSearch, toggleProvider, runApi, clearLogs,
    favorites, favoritesError, isFavorite, toggleFavorite,
    collections, collectionsError, createCollection, updateFavorite, updateFavorites,
    favoriteFonts, favoriteFontsError, toggleFavoriteFont, exportData, importData,
    editorItem, editorSettings, editorFile, editorDraft, editorInitialCaption, fileOpenError,
    encryptedShareToken, unlockEncryptedShare,
    openEditor, openDraftInEditor, closeEditor,
    recentSearches, searchSuggestions, recentSearchError, clearRecentSearches,
    repeatHistorySearch,
    setFavoritesView, copyCurrentViewLink, viewLinkFeedback,
    similarityState, findSimilar, clearSimilarResults,
  } = useAppController();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteSelectedIndex, setPaletteSelectedIndex] = useState(0);
  const [privacyCover, setPrivacyCover] = useState(false);
  const [dualWorkspace, setDualWorkspace] = useState(false);
  const [autocompleteSelectedIndex, setAutocompleteSelectedIndex] = useState(-1);
  const [isReverseSearchDropTarget, setIsReverseSearchDropTarget] = useState(false);
  const [reverseSearchFeedback, setReverseSearchFeedback] = useState("");
  const paletteInputRef = useRef(null);
  const searchInputRef = useRef(null);
  const t = (key) => translateUi(locale, key);
  const filteredCommands = COMMANDS.filter((command) =>
    (!command.action.startsWith("editor:") || page === "editor") &&
    `${command.label} ${command.keywords}`.toLocaleLowerCase().includes(paletteQuery.trim().toLocaleLowerCase()),
  );

  useEffect(() => {
    setPaletteSelectedIndex((current) => Math.min(current, Math.max(0, filteredCommands.length - 1)));
  }, [filteredCommands.length, paletteQuery, page]);
  const isMediaPage = page === "home" || page === "search";
  const pageHeading = page === "search"
    ? `Results for “${submittedQuery}”`
    : page === "explore"
      ? "Explore"
      : page === "reactions"
        ? "Reaction GIFs"
        : page === "favorites"
          ? "Favorites"
          : page === "history"
            ? "History"
            : page === "editor"
              ? "Meme editor"
              : "API console";

  useEffect(() => {
    function onGlobalShortcut(event) {
      const panicChord = (event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "h";
      if (panicChord) {
        event.preventDefault();
        setPrivacyCover((visible) => !visible);
        setPaletteOpen(false);
        return;
      }
      if (privacyCover) {
        if (event.key === "Escape") setPrivacyCover(false);
        return;
      }
      const target = event.target;
      const isEditingText = target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key === "/" && !isEditingText && (page === "home" || page === "search")) {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        setPaletteQuery("");
      } else if (event.key === "Escape" && paletteOpen) {
        setPaletteOpen(false);
      }
    }
    globalThis.addEventListener("keydown", onGlobalShortcut);
    return () => globalThis.removeEventListener("keydown", onGlobalShortcut);
  }, [page, paletteOpen, privacyCover]);

  useEffect(() => {
    if (paletteOpen) paletteInputRef.current?.focus();
  }, [paletteOpen]);

  useEffect(() => {
    document.documentElement.lang = locale.replace("_", "-");
    document.documentElement.dir = isRightToLeftLocale(locale) ? "rtl" : "ltr";
  }, [locale]);

  useEffect(() => {
    setAutocompleteSelectedIndex(-1);
  }, [query]);

  function handleSearchKeyDown(event) {
    if (!searchSuggestions.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setAutocompleteSelectedIndex((current) => {
        if (current < 0) return direction === 1 ? 0 : searchSuggestions.length - 1;
        return (current + direction + searchSuggestions.length) % searchSuggestions.length;
      });
    } else if (event.key === "Enter" && searchSuggestions[autocompleteSelectedIndex]) {
      event.preventDefault();
      chooseSearch(searchSuggestions[autocompleteSelectedIndex]);
    } else if (event.key === "Escape") {
      searchInputRef.current?.blur();
    }
  }

  function handleSearchImageDrop(event) {
    event.preventDefault();
    setIsReverseSearchDropTarget(false);
    const file = Array.from(event.dataTransfer.files).find((candidate) =>
      candidate.type.startsWith("image/"),
    );
    if (file && file.size > 20 * 1024 * 1024) {
      setReverseSearchFeedback("The image must be 20 MB or smaller for local visual search.");
      return;
    }
    let imageUrl = "";
    let referenceTitle = "Dropped image";
    if (file) {
      imageUrl = URL.createObjectURL(file);
      referenceTitle = file.name || referenceTitle;
    } else {
      const uriListUrl = event.dataTransfer.getData("text/uri-list")
        .split(/\r?\n/)
        .find((line) => line && !line.startsWith("#"));
      const htmlImageUrl = event.dataTransfer.getData("text/html")
        ? new DOMParser()
          .parseFromString(event.dataTransfer.getData("text/html"), "text/html")
          .querySelector("img")
          ?.getAttribute("src")
        : "";
      const droppedUrl = uriListUrl || htmlImageUrl;
      let parsedUrl;
      try {
        parsedUrl = new URL(droppedUrl);
      } catch {
        setReverseSearchFeedback("Drop an image file or HTTPS image URL to find visually similar loaded memes.");
        return;
      }
      if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password) {
        setReverseSearchFeedback("Only public HTTPS image URLs can be compared.");
        return;
      }
      imageUrl = parsedUrl.href;
      referenceTitle = "Dropped external image";
    }
    setReverseSearchFeedback("Comparing the dropped image with loaded results and favorites on this device…");
    void findSimilar({
      id: `local-${referenceTitle}`,
      title: referenceTitle,
      imageUrl,
      kind: "gif",
      provider: "local image",
    }).then(() => {
      setReverseSearchFeedback("Reverse image search finished. Results are shown below.");
    }).finally(() => {
      if (file) URL.revokeObjectURL(imageUrl);
    });
  }

  function spinRandomMeme() {
    if (!unifiedItems.length) {
      setReverseSearchFeedback("Load some results first, then spin the random meme picker.");
      return;
    }
    const item = unifiedItems[Math.floor(Math.random() * unifiedItems.length)];
    openEditor(item, getRandomCaption());
  }

  function runCommand(command) {
    if (!command) return;
    setPaletteOpen(false);
    if (command.action.startsWith("route:")) {
      globalThis.location.hash = command.action.slice("route:".length);
      return;
    }
    globalThis.dispatchEvent(new CustomEvent("memes:command", { detail: { action: command.action } }));
  }

  function toggleDualWorkspace() {
    const next = !dualWorkspace;
    setDualWorkspace(next);
    setEditorSearchEnabled(next);
  }

  return (
    <>
    <div className="app-shell" inert={privacyCover} aria-hidden={privacyCover}>
      <a className="skip-to-content" href="#main-content">{t("skip.content")}</a>
      <header className="topbar">
        <a className="brand" href="#/" aria-label="Memes home">
          <span className="brand-mark">m</span> memes
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a className={page === "explore" ? "active" : ""} href="#/explore">{t("nav.explore")}</a>
          <a className={page === "reactions" ? "active" : ""} href="#/reactions">{t("nav.reactions")}</a>
          <a className={page === "favorites" ? "active" : ""} href="#/favorites">{t("nav.favorites")}</a>
          <a className={page === "history" ? "active" : ""} href="#/history">{t("nav.history")}</a>
          <a className={page === "api" ? "active" : ""} href="#/api">{t("nav.api")}</a>
        </nav>
        <button className="command-palette-trigger" type="button" onClick={() => {
          setPaletteQuery("");
          setPaletteOpen(true);
        }}>⌕ Commands <kbd>Ctrl K</kbd></button>
        <AccessibilityControls locale={locale} />
        <PwaStatus />
        <label className="locale-select">
          <span aria-hidden="true">◎</span>
          <select value={locale} onChange={(event) => setLocale(event.target.value)} aria-label="Language and region">
            {LOCALES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </header>

      <main id="main-content" tabIndex="-1">
        <section className={`hero ${page !== "home" ? "compact" : ""}`}>
          <div className="hero-glow" />
          <div className="hero-content">
            <p className="eyebrow"><span className="eyebrow-dot" /> THE INTERNET, IN MOTION</p>
            <h1>
              {page === "home" ? <>Say it with<br /><span>a little more.</span></> : pageHeading}
            </h1>
            <p className="hero-copy">
              {page === "home"
                ? "The perfect GIF is out there. Let's find it."
                : page === "search"
                  ? "Your search, across the providers you selected."
                  : page === "explore"
                    ? "A whole world of moods, moments, and memes."
                    : page === "reactions"
                      ? "Every feeling has a GIF. Find yours."
                      : page === "favorites"
                        ? "Your favorite GIFs, all in one place."
                        : page === "history"
                          ? "Your recent searches, clicks, and shares."
                          : page === "editor"
                            ? "Add captions to a GIF and export your animated meme."
                            : "Run provider requests and inspect JSON, status, and timing."}
            </p>
            {isMediaPage && (
              <>
                <form
                  className={`search-form ${isReverseSearchDropTarget ? "reverse-search-drop-target" : ""}`}
                  onSubmit={submitSearch}
                  onDragOver={(event) => {
                    if (
                      Array.from(event.dataTransfer.types).includes("Files") ||
                      Array.from(event.dataTransfer.types).includes("text/uri-list") ||
                      Array.from(event.dataTransfer.types).includes("text/html")
                    ) {
                      event.preventDefault();
                      setIsReverseSearchDropTarget(true);
                    }
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      setIsReverseSearchDropTarget(false);
                    }
                  }}
                  onDrop={handleSearchImageDrop}
                  aria-label={t("search.formLabel")}
                >
                  <span className="search-icon" aria-hidden="true">⌕</span>
                  <input
                    ref={searchInputRef}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder={t("search.placeholder")}
                    aria-label={t("search.label")}
                    aria-autocomplete="list"
                    aria-controls={query.trim() && searchSuggestions.length ? "search-suggestions" : undefined}
                    aria-expanded={Boolean(query.trim() && searchSuggestions.length)}
                    aria-activedescendant={autocompleteSelectedIndex >= 0 && searchSuggestions.length
                      ? `search-suggestion-${autocompleteSelectedIndex}`
                      : undefined}
                    dir="auto"
                  />
                  <button type="submit" disabled={!query.trim() || mediaQuery.isFetching}>
                    {t("search.button")} <span aria-hidden="true">↗</span>
                  </button>
                </form>
                {query.trim() && searchSuggestions.length > 0 && (
                  <div className="search-autocomplete" id="search-suggestions" role="listbox" aria-label={t("search.autocomplete")}>
                    {searchSuggestions.map((term, index) => (
                      <button
                        id={`search-suggestion-${index}`}
                        key={term}
                        type="button"
                        role="option"
                        aria-selected={index === autocompleteSelectedIndex}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => chooseSearch(term)}
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                )}
                <p className="search-drop-hint">{t("search.dropHint")}</p>
                {reverseSearchFeedback && <p className="search-assist-feedback" role="status">{reverseSearchFeedback}</p>}
                <div className="search-tag-cloud" role="group" aria-label={t("search.tags")}>
                  {SEARCH_TAGS.flatMap(({ tag, terms }) => [
                    <button key={`tag-${tag}`} type="button" onClick={() => chooseSearch(terms[0])}>#{tag}</button>,
                    ...terms.slice(1).map((term) => (
                      <button key={`${tag}-${term}`} type="button" onClick={() => chooseSearch(term)}>{term}</button>
                    )),
                  ])}
                </div>
                {recentSearches.length > 0 && (
                  <div className="recent-searches" aria-label="Recent searches">
                    <span>{t("search.recent")}</span>
                    {recentSearches.map((term) => (
                      <button key={term} type="button" onClick={() => chooseSearch(term)}>{term}</button>
                    ))}
                    <button className="clear-recent-searches" type="button" onClick={clearRecentSearches}>
                      {t("search.clear")}
                    </button>
                  </div>
                )}
                {recentSearchError && <p className="recent-search-error" role="status">{recentSearchError}</p>}
                <ProviderFilters providers={providers} onToggle={toggleProvider} />
                <MediaContentFilters
                  providers={providers}
                  giphyRating={giphyRating}
                  setGiphyRating={setGiphyRating}
                  tenorContentFilter={tenorContentFilter}
                  setTenorContentFilter={setTenorContentFilter}
                  giphyRemoveLowContrast={giphyRemoveLowContrast}
                  setGiphyRemoveLowContrast={setGiphyRemoveLowContrast}
                />
              </>
            )}
          </div>
          {page === "home" && <div className="hero-art" aria-hidden="true"><span>✦</span><span>☺</span><span>✳</span></div>}
        </section>

        <section className="content-section">
          {fileOpenError && <p className="meme-editor-error" role="alert">{fileOpenError}</p>}
          {favoritesError && (
            <p className="favorites-storage-error" role="status">{favoritesError}</p>
          )}
          {historyError && page !== "history" && (
            <p className="favorites-storage-error" role="status">{historyError}</p>
          )}
          {page !== "editor" && (
            <div className="view-link-control">
              <button
                className="meme-editor-secondary"
                type="button"
                onClick={copyCurrentViewLink}
              >
                Copy link to this view
              </button>
              {viewLinkFeedback && <span role="status">{viewLinkFeedback}</span>}
            </div>
          )}
          {encryptedShareToken ? (
            <EncryptedShareUnlock onUnlock={unlockEncryptedShare} />
          ) : page === "api" ? (
            <ApiConsole
              action={apiAction}
              setAction={setApiAction}
              query={apiQuery}
              setQuery={setApiQuery}
              kind={kind}
              setKind={setKind}
              providers={providers}
              onToggleProvider={toggleProvider}
              locale={locale}
              run={runApi}
              result={apiQueryResult}
              route={consoleRoute}
              json={consoleJson}
              copied={copied}
              copyJson={copyJson}
              logs={logs}
              clearLogs={clearLogs}
            />
          ) : page === "editor" ? (
            <div className={`meme-dual-workspace ${dualWorkspace ? "enabled" : ""}`}>
              {dualWorkspace && (
                <aside className="meme-dual-search" aria-label="Search results beside editor">
                  <form className="meme-dual-search-form" onSubmit={submitEditorSearch}>
                    <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search GIFs beside editor" placeholder="Search GIFs…" />
                    <button type="submit" disabled={!query.trim() || mediaQuery.isFetching}>Search</button>
                  </form>
                  <ProviderSections
                    providers={providers}
                    results={visibleResults}
                    unifiedItems={unifiedItems}
                    loading={mediaQuery.isPending || (mediaQuery.isFetching && !mediaQuery.isFetchingNextPage)}
                    layout="unified"
                    isFavorite={isFavorite}
                    onToggleFavorite={toggleFavorite}
                    onEdit={openEditor}
                    onFindSimilar={findSimilar}
                    hasNextPage={Boolean(mediaQuery.hasNextPage)}
                    isFetchingNextPage={mediaQuery.isFetchingNextPage}
                    onLoadMore={() => mediaQuery.fetchNextPage()}
                    paginationMode="infinite"
                  />
                </aside>
              )}
              <MemeEditor
              item={editorItem}
              locale={locale}
              initialSettings={editorSettings}
              initialCaption={editorInitialCaption}
              initialFile={editorFile}
              initialDraft={editorDraft}
              onClose={closeEditor}
              isFavorite={isFavorite}
              onToggleFavorite={toggleFavorite}
              favoritesError={favoritesError}
              favoriteFonts={favoriteFonts}
              favoriteFontsError={favoriteFontsError}
              onToggleFavoriteFont={toggleFavoriteFont}
              onHistory={recordHistory}
              onPanicCover={() => setPrivacyCover(true)}
              onToggleDualWorkspace={toggleDualWorkspace}
              dualWorkspaceOpen={dualWorkspace}
              apiLogs={logs}
            />
            </div>
          ) : page === "history" ? (
            <HistorySection
              entries={history}
              error={historyError}
              onClear={clearHistory}
              onRepeatSearch={repeatHistorySearch}
              isFavorite={isFavorite}
              onToggleFavorite={toggleFavorite}
              onEdit={openEditor}
              onFindSimilar={findSimilar}
            />
          ) : page === "favorites" ? (
            <>
              <SimilarResults
                {...similarityState}
                onClear={clearSimilarResults}
                onFindSimilar={findSimilar}
                isFavorite={isFavorite}
                onToggleFavorite={toggleFavorite}
                onEdit={openEditor}
              />
              <FavoritesSection
                favorites={favorites}
                collections={collections}
                collectionsError={collectionsError}
                onCreateCollection={createCollection}
                onUpdateFavorite={updateFavorite}
                onUpdateFavorites={updateFavorites}
                isFavorite={isFavorite}
                onToggleFavorite={toggleFavorite}
                onEdit={openEditor}
                onFindSimilar={findSimilar}
                onOpenDraft={openDraftInEditor}
                onExportData={exportData}
                onImportData={importData}
                route={route}
                onViewStateChange={setFavoritesView}
              />
            </>
          ) : (
            <>
              {page === "home" && (trendingSearchTerms.length > 0 || trendingSearchErrors.length > 0) && (
                <TrendingSearchStrip
                  searches={trendingSearchTerms}
                  errors={trendingSearchErrors}
                  locale={locale}
                  logRequest={logRequest}
                  onSelect={(term) => chooseSearch(term)}
                />
              )}
              <div className="section-heading">
                <div>
                  <p className="eyebrow dark-eyebrow">
                    {submittedQuery ? "YOUR SEARCH" : page === "home" ? "RIGHT NOW" : "BROWSE THE FEELINGS"}
                  </p>
                  <h2>
                    {page === "home"
                      ? submittedQuery ? `Results for “${submittedQuery}”` : "Trending now"
                      : page === "search"
                        ? `Results for “${submittedQuery}”`
                        : page === "explore" ? "Find your thing" : "Browse reactions"}
                  </h2>
                </div>
                {(isMediaPage || page === "explore") && (
                  <div className="media-discovery-actions">
                    {isMediaPage && (
                      <button
                        className="random-meme-button"
                        type="button"
                        title={t("search.random.title")}
                        onClick={spinRandomMeme}
                        disabled={!unifiedItems.length}
                      >
                        {t("search.random")} <span aria-hidden="true">⤨</span>
                      </button>
                    )}
                    <MediaSwitch kind={kind} setKind={setKind} />
                  </div>
                )}
              </div>
              {page !== "home" && page !== "search" && (
                <ProviderFilters
                  providers={providers}
                  onToggle={toggleProvider}
                  className="light-provider-filters"
                />
              )}
              {page === "reactions" ? (
                <ReactionSections
                  providers={providers}
                  results={visibleCategories}
                  loading={categoriesQuery.isPending}
                  onSelect={(term) => {
                    chooseSearch(term, undefined, "gif");
                  }}
                  locale={locale}
                  logRequest={logRequest}
                />
              ) : page === "explore" ? (
                <ProviderSections
                  providers={providers}
                  results={visibleCategories}
                  loading={categoriesQuery.isPending}
                  onSelect={chooseSearch}
                  categoryView
                  kind={kind}
                  locale={locale}
                  logRequest={logRequest}
                />
              ) : (
                <>
                  <SimilarResults
                    {...similarityState}
                    onClear={clearSimilarResults}
                    onFindSimilar={findSimilar}
                    isFavorite={isFavorite}
                    onToggleFavorite={toggleFavorite}
                    onEdit={openEditor}
                  />
                  <ProviderSections
                    providers={providers}
                    results={visibleResults}
                    unifiedItems={unifiedItems}
                    loading={mediaQuery.isPending || (mediaQuery.isFetching && !mediaQuery.isFetchingNextPage)}
                    layout="unified"
                    isFavorite={isFavorite}
                    onToggleFavorite={toggleFavorite}
                    onEdit={openEditor}
                    onFindSimilar={findSimilar}
                    hasNextPage={Boolean(mediaQuery.hasNextPage)}
                    isFetchingNextPage={mediaQuery.isFetchingNextPage}
                    onLoadMore={() => mediaQuery.fetchNextPage()}
                    paginationMode="infinite"
                  />
                </>
              )}
            </>
          )}
        </section>
      </main>

      <footer>
        <a className="brand footer-brand" href="#/"><span className="brand-mark">m</span> memes</a>
        <span>One search. All the right reactions.</span>
        <div className="footer-providers">GIPHY · TENOR · KLIPY</div>
      </footer>
    </div>
    {paletteOpen && !privacyCover && (
      <div className="command-palette-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setPaletteOpen(false);
      }}>
        <section
          className="command-palette"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          onKeyDown={(event) => {
            if (event.key !== "Tab") return;
            const focusable = event.currentTarget.querySelectorAll("input, button:not(:disabled)");
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && event.target === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && event.target === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
        >
          <input
            ref={paletteInputRef}
            role="combobox"
            aria-autocomplete="list"
            aria-controls="command-options"
            aria-expanded="true"
            aria-activedescendant={filteredCommands[paletteSelectedIndex]
              ? `command-option-${filteredCommands[paletteSelectedIndex].id}`
              : undefined}
            value={paletteQuery}
            onChange={(event) => setPaletteQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                runCommand(filteredCommands[paletteSelectedIndex]);
              } else if (event.key === "ArrowDown" && filteredCommands.length) {
                event.preventDefault();
                setPaletteSelectedIndex((current) => (current + 1) % filteredCommands.length);
              } else if (event.key === "ArrowUp" && filteredCommands.length) {
                event.preventDefault();
                setPaletteSelectedIndex((current) => (current - 1 + filteredCommands.length) % filteredCommands.length);
              }
            }}
            placeholder="Search commands, filters, templates…"
            aria-label="Search commands"
          />
          <div id="command-options" role="listbox" aria-label="Commands">
            {filteredCommands.map((command, index) => (
              <button
                type="button"
                role="option"
                id={`command-option-${command.id}`}
                aria-selected={index === paletteSelectedIndex}
                key={command.id}
                onClick={() => runCommand(command)}
              >
                {command.label}
              </button>
            ))}
            {!filteredCommands.length && <p>No matching commands.</p>}
          </div>
          <small>Enter to run · Esc to close · Ctrl/Cmd+K to toggle</small>
        </section>
      </div>
    )}
    {privacyCover && (
      <div className="privacy-cover" role="dialog" aria-modal="true" aria-label="Quarterly planning spreadsheet">
        <header><span>◫</span> Quarterly Planning · Team Workspace <button type="button" onClick={() => setPrivacyCover(false)} aria-label="Restore editor">×</button></header>
        <nav>File　 Edit　 View　 Insert　 Format　 Data　 Tools　 Help</nav>
        <div className="privacy-sheet-name">Q3 planning overview</div>
        <table>
          <thead><tr><th></th><th>A</th><th>B</th><th>C</th><th>D</th><th>E</th></tr></thead>
          <tbody>
            {[
              ["1", "Workstream", "Owner", "Status", "Next milestone", "Priority"],
              ["2", "Product planning", "Alex Morgan", "In progress", "Roadmap review", "High"],
              ["3", "Customer research", "Sam Taylor", "Scheduled", "Interview synthesis", "Medium"],
              ["4", "Design systems", "Jordan Lee", "In progress", "Component audit", "High"],
              ["5", "Launch readiness", "Casey Reed", "On track", "Release checklist", "Medium"],
              ["6", "Quarterly review", "Riley Chen", "Draft", "Metrics summary", "Low"],
              ["7", "Team operations", "Avery Kim", "On track", "Planning session", "Low"],
            ].map((row) => <tr key={row[0]}>{row.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}
          </tbody>
        </table>
        <footer>All changes saved · Press Esc or Ctrl/Cmd+Shift+H to restore the workspace</footer>
      </div>
    )}
    </>
  );
}

export default App;
