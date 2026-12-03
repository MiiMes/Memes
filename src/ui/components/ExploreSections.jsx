import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PROVIDER_NAMES } from "../constants/appConstants.js";
import { providerIsConfigured, requestProvider } from "../services/providerApi.js";
import { reactionKey } from "../utils/searchTerms.js";

export function ExploreSections({ providers, results, loading, kind, locale, logRequest, onSelect }) {
  const [selectedCategoryKey, setSelectedCategoryKey] = useState("");

  if (loading) {
    return <div className="loading-state"><span className="loader" /> Contacting selected providers...</div>;
  }
  if (!providers.length) {
    return <div className="empty-state">Choose at least one provider above to explore categories.</div>;
  }

  const categoriesByQuery = new Map();
  for (const provider of providers) {
    for (const item of results[provider]?.items ?? []) {
      const query = String(item.query ?? item.title ?? "").trim();
      const key = reactionKey(query);
      if (!key) continue;

      const existing = categoriesByQuery.get(key);
      if (existing) {
        if (!existing.providers.includes(provider)) existing.providers.push(provider);
        existing.sources.push({ provider, item });
        mergeCategorySearchTerms(existing, provider, item.searchTerms);
      } else {
        const category = {
          key,
          title: item.title || query,
          query: query || item.title,
          providers: [provider],
          sources: [{ provider, item }],
          searchTerms: [],
        };
        mergeCategorySearchTerms(category, provider, item.searchTerms);
        categoriesByQuery.set(key, category);
      }
    }
  }

  const categories = [...categoriesByQuery.values()];
  const selectedCategory = categories.find((category) => category.key === selectedCategoryKey);
  const errors = providers.flatMap((provider) =>
    results[provider]?.error ? [{ provider, error: results[provider].error }] : [],
  );
  const searchOptions = selectedCategory?.searchTerms.length
    ? selectedCategory.searchTerms
    : selectedCategory
      ? [{
        title: selectedCategory.title,
        query: selectedCategory.query,
        imageUrl: selectedCategory.sources.map(({ item }) => item.imageUrl).find(Boolean) ?? "",
        providers: selectedCategory.providers,
      }]
      : [];

  return (
    <div className="explore-results">
      {errors.map(({ provider, error }) => (
        <div className="provider-error" key={provider} role="status">
          {PROVIDER_NAMES[provider]} categories unavailable: {error}
        </div>
      ))}
      {selectedCategory ? (
        <>
          <button
            className="meme-editor-secondary explore-category-back"
            type="button"
            onClick={() => setSelectedCategoryKey("")}
          >
            ← All categories
          </button>
          <header className="explore-results-heading">
            <h3>{selectedCategory.title}</h3>
            <span>{searchOptions.length} search options</span>
          </header>
          <p className="explore-category-help">Choose a search term to see matching results.</p>
          <div className="reaction-catalog">
            {searchOptions.map((option, index) => (
              <ExploreSearchOption
                key={reactionKey(option.query)}
                option={option}
                index={index}
                onSelect={() => onSelect?.(option.query)}
              />
            ))}
          </div>
        </>
      ) : categories.length ? (
        <>
          <header className="explore-results-heading">
            <h3>Choose a category</h3>
            <span>{categories.length} unique categories</span>
          </header>
          <div className="reaction-catalog">
            {categories.map((category, index) => (
              <ExploreCategoryCard
                key={category.key}
                category={category}
                index={index}
                kind={kind}
                locale={locale}
                logRequest={logRequest}
                onSelect={() => setSelectedCategoryKey(category.key)}
              />
            ))}
          </div>
        </>
      ) : !errors.length ? (
        <div className="provider-empty">No categories returned for this media type.</div>
      ) : null}
    </div>
  );
}

function mergeCategorySearchTerms(category, provider, terms = []) {
  for (const term of terms) {
    const key = reactionKey(term.query ?? term.title);
    if (!key) continue;
    const existing = category.searchTerms.find(
      (option) => reactionKey(option.query ?? option.title) === key,
    );
    if (existing) {
      if (!existing.providers.includes(provider)) existing.providers.push(provider);
    } else {
      category.searchTerms.push({ ...term, providers: [provider] });
    }
  }
}

function providerCanSearch(provider, kind) {
  if (provider === "tenor") return kind === "gif";
  if (provider === "giphy") return kind !== "clip";
  return true;
}

export function ExploreCategoryCard({ category, index, kind, locale, logRequest, onSelect }) {
  const tileRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);
  const [categoryPreviewFailed, setCategoryPreviewFailed] = useState(false);
  const [searchPreviewFailed, setSearchPreviewFailed] = useState(false);

  useEffect(() => {
    const tile = tileRef.current;
    if (!tile) return undefined;
    if (!("IntersectionObserver" in window)) {
      setIsVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "250px" },
    );
    observer.observe(tile);
    return () => observer.disconnect();
  }, []);

  const categoryPreview =
    category.sources.map(({ item }) => item.imageUrl).find(Boolean) ?? "";
  const hasCategoryPreview = Boolean(categoryPreview) && !categoryPreviewFailed;
  const previewProvider = category.providers.find((provider) => providerCanSearch(provider, kind));
  const previewQuery = useQuery({
    queryKey: ["explore-category-preview", previewProvider, category.query, kind, locale],
    queryFn: () => requestProvider(previewProvider, "search", {
      q: category.query,
      kind,
      locale,
      limit: 1,
    }, logRequest),
    enabled:
      isVisible &&
      !hasCategoryPreview &&
      !searchPreviewFailed &&
      Boolean(previewProvider) &&
      providerIsConfigured(previewProvider),
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
  });
  const searchPreview = previewQuery.data?.items?.[0]?.imageUrl ?? "";
  const imageUrl = hasCategoryPreview
    ? categoryPreview
    : searchPreviewFailed ? "" : searchPreview;

  const providerNames = category.providers.map((provider) => PROVIDER_NAMES[provider]).join(" + ");

  return (
    <button
      ref={tileRef}
      className="reaction-tile explore-category-tile"
      type="button"
      onClick={onSelect}
      aria-label={`Browse ${category.title} on ${providerNames}`}
    >
      <span className={`reaction-tile-art hue-${index % 6}`}>
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            onError={() => {
              if (hasCategoryPreview) setCategoryPreviewFailed(true);
              else setSearchPreviewFailed(true);
            }}
          />
        ) : (
          <span aria-hidden="true">{["✦", "☺", "♥", "✳", "☁", "✧"][index % 6]}</span>
        )}
        {previewQuery.isFetching && !imageUrl && <span className="reaction-preview-loader" />}
        <span className="reaction-tile-arrow" aria-hidden="true">↗</span>
      </span>
      <span className="reaction-tile-name">{category.title}</span>
      <span className="reaction-tile-sources">{providerNames}</span>
    </button>
  );
}

function ExploreSearchOption({ option, index, onSelect }) {
  const providerNames = option.providers.map((provider) => PROVIDER_NAMES[provider]).join(" + ");

  return (
    <button
      className="reaction-tile explore-category-tile"
      type="button"
      onClick={onSelect}
      aria-label={`Search for ${option.title} on ${providerNames}`}
    >
      <span className={`reaction-tile-art hue-${index % 6}`}>
        {option.imageUrl ? (
          <img src={option.imageUrl} alt="" loading="lazy" />
        ) : (
          <span aria-hidden="true">{["✦", "☺", "♥", "✳", "☁", "✧"][index % 6]}</span>
        )}
        <span className="reaction-tile-arrow" aria-hidden="true">↗</span>
      </span>
      <span className="reaction-tile-name">{option.title}</span>
      <span className="reaction-tile-sources">{providerNames}</span>
    </button>
  );
}
