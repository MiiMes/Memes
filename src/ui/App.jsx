import { useState } from "react";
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
    copyJson, submitSearch, chooseSearch, toggleProvider, runApi, clearLogs,
    favorites, favoritesError, isFavorite, toggleFavorite,
    collections, collectionsError, createCollection, updateFavorite,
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

  return (
    <div className="app-shell">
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
            />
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
  );
}

export default App;
