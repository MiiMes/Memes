import { useEffect, useRef, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { LOCALES } from "./constants/appConstants.js";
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
    providers, logs, logRequest, mediaQuery, visibleResults, pagedResults, trendingSearchTerms,
    trendingSearchErrors, visibleCategories, categoriesQuery, apiAction, setApiAction,
    apiQuery, setApiQuery, apiQueryResult, consoleRoute, consoleJson, copied,
    copyJson, submitSearch, submitEditorSearch, setEditorSearchEnabled,
    chooseSearch, toggleProvider, runApi, clearLogs,
    favorites, favoritesError, isFavorite, toggleFavorite,
    collections, collectionsError, createCollection, updateFavorite, updateFavorites,
    favoriteFonts, favoriteFontsError, toggleFavoriteFont, exportData, importData,
    editorItem, editorSettings, editorFile, editorDraft, fileOpenError,
    encryptedShareToken, unlockEncryptedShare,
    openEditor, openDraftInEditor, closeEditor,
    recentSearches, recentSearchError, clearRecentSearches,
    resultsLayout, setResultsLayout, paginationMode, setPaginationMode,
    resultsPageIndex, goToPreviousResultsPage, goToNextResultsPage, repeatHistorySearch,
    setFavoritesView, copyCurrentViewLink, viewLinkFeedback,
    similarityState, findSimilar, clearSimilarResults,
  } = useAppController();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteSelectedIndex, setPaletteSelectedIndex] = useState(0);
  const [privacyCover, setPrivacyCover] = useState(false);
  const [dualWorkspace, setDualWorkspace] = useState(false);
  const paletteInputRef = useRef(null);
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
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        setPaletteQuery("");
      } else if (event.key === "Escape" && paletteOpen) {
        setPaletteOpen(false);
      }
    }
    globalThis.addEventListener("keydown", onGlobalShortcut);
    return () => globalThis.removeEventListener("keydown", onGlobalShortcut);
  }, [paletteOpen, privacyCover]);

  useEffect(() => {
    if (paletteOpen) paletteInputRef.current?.focus();
  }, [paletteOpen]);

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
      <header className="topbar">
        <a className="brand" href="#/" aria-label="Memes home">
          <span className="brand-mark">m</span> memes
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a className={page === "explore" ? "active" : ""} href="#/explore">Explore</a>
          <a className={page === "reactions" ? "active" : ""} href="#/reactions">Reactions</a>
          <a className={page === "favorites" ? "active" : ""} href="#/favorites">Favorites</a>
          <a className={page === "history" ? "active" : ""} href="#/history">History</a>
          <a className={page === "api" ? "active" : ""} href="#/api">API console</a>
        </nav>
        <button className="command-palette-trigger" type="button" onClick={() => {
          setPaletteQuery("");
          setPaletteOpen(true);
        }}>⌕ Commands <kbd>Ctrl K</kbd></button>
        <PwaStatus />
        <label className="locale-select">
          <span aria-hidden="true">◎</span>
          <select value={locale} onChange={(event) => setLocale(event.target.value)} aria-label="Language and region">
            {LOCALES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </header>

      <main>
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
                <form className="search-form" onSubmit={submitSearch}>
                  <span className="search-icon" aria-hidden="true">⌕</span>
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search GIFs, stickers, clips..."
                    aria-label="Search memes"
                  />
                  <button type="submit" disabled={!query.trim() || mediaQuery.isFetching}>
                    Search <span>↗</span>
                  </button>
                </form>
                {recentSearches.length > 0 && (
                  <div className="recent-searches" aria-label="Recent searches">
                    <span>RECENT</span>
                    {recentSearches.map((term) => (
                      <button key={term} type="button" onClick={() => chooseSearch(term)}>{term}</button>
                    ))}
                    <button className="clear-recent-searches" type="button" onClick={clearRecentSearches}>
                      Clear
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
              initialSettings={editorSettings}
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
                {isMediaPage && (
                  <div className="results-view-controls">
                    {submittedQuery && (
                      <div className="results-layout-toggle" role="group" aria-label="Results layout">
                        <button
                          type="button"
                          className={resultsLayout === "providers" ? "active" : ""}
                          aria-pressed={resultsLayout === "providers"}
                          onClick={() => setResultsLayout("providers")}
                        >
                          By provider
                        </button>
                        <button
                          type="button"
                          className={resultsLayout === "unified" ? "active" : ""}
                          aria-pressed={resultsLayout === "unified"}
                          onClick={() => setResultsLayout("unified")}
                        >
                          All results
                        </button>
                      </div>
                    )}
                    <div className="results-layout-toggle" role="group" aria-label="Pagination mode">
                      <button
                        type="button"
                        className={paginationMode === "infinite" ? "active" : ""}
                        aria-pressed={paginationMode === "infinite"}
                        onClick={() => setPaginationMode("infinite")}
                      >
                        Infinite
                      </button>
                      <button
                        type="button"
                        className={paginationMode === "paged" ? "active" : ""}
                        aria-pressed={paginationMode === "paged"}
                        onClick={() => setPaginationMode("paged")}
                      >
                        Paged
                      </button>
                    </div>
                  </div>
                )}
                {(isMediaPage || page === "explore") && (
                  <MediaSwitch kind={kind} setKind={setKind} />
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
                    results={paginationMode === "paged" ? pagedResults : visibleResults}
                    loading={mediaQuery.isPending || (mediaQuery.isFetching && !mediaQuery.isFetchingNextPage)}
                    layout={resultsLayout}
                    isFavorite={isFavorite}
                    onToggleFavorite={toggleFavorite}
                    onEdit={openEditor}
                    onFindSimilar={findSimilar}
                    hasNextPage={Boolean(mediaQuery.hasNextPage)}
                    isFetchingNextPage={mediaQuery.isFetchingNextPage}
                    onLoadMore={() => mediaQuery.fetchNextPage()}
                    paginationMode={paginationMode}
                    currentPage={resultsPageIndex + 1}
                    totalPages={mediaQuery.data?.pages?.length ?? 0}
                    onPreviousPage={goToPreviousResultsPage}
                    onNextPage={goToNextResultsPage}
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
        <section className="command-palette" role="dialog" aria-modal="true" aria-label="Command palette">
          <input
            ref={paletteInputRef}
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
          <div role="listbox" aria-label="Commands">
            {filteredCommands.map((command, index) => (
              <button
                type="button"
                role="option"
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
