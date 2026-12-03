export const SEARCH_TAGS = [
  { tag: "gaming", terms: ["gaming meme", "video game reaction", "gamer"] },
  { tag: "wholesome", terms: ["wholesome", "cute reaction", "feel good"] },
  { tag: "tech", terms: ["technology meme", "programming", "tech reaction"] },
  { tag: "reaction", terms: ["reaction meme", "surprised reaction", "funny reaction"] },
];

const RANDOM_CAPTIONS = [
  ["ME: JUST ONE MORE MEME", "ALSO ME: IT'S BEEN THREE HOURS"],
  ["I HAVE A PLAN", "THE PLAN: VIBES"],
  ["EXPECTATION: PRODUCTIVITY", "REALITY: THIS GIF"],
  ["WHEN THE IDEA FINALLY CLICKS", "AFTER 47 TABS"],
  ["I CAN EXPLAIN", "I ABSOLUTELY CANNOT"],
];

export function getSearchSuggestions(query, searches, frequencies = {}) {
  const normalizedQuery = String(query ?? "").trim().toLocaleLowerCase();
  if (!normalizedQuery) return [];
  return searches
    .map((term, index) => ({ term, index, frequency: frequencies[term.toLocaleLowerCase()] ?? 0 }))
    .filter(({ term }) => term.toLocaleLowerCase().includes(normalizedQuery))
    .sort((left, right) => {
      const leftStartsWith = left.term.toLocaleLowerCase().startsWith(normalizedQuery);
      const rightStartsWith = right.term.toLocaleLowerCase().startsWith(normalizedQuery);
      return Number(rightStartsWith) - Number(leftStartsWith) ||
        right.frequency - left.frequency ||
        left.index - right.index;
    })
    .slice(0, 6)
    .map(({ term }) => term);
}

export function getRandomCaption(random = Math.random) {
  const index = Math.min(RANDOM_CAPTIONS.length - 1, Math.floor(random() * RANDOM_CAPTIONS.length));
  const [top, bottom] = RANDOM_CAPTIONS[index];
  return { top, bottom };
}
