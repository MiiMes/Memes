function getItemKey(item, provider) {
  return `${item.kind}:${item.imageUrl || `${provider}:${item.id}`}`;
}

export function mergeProviderPages(pages, providers) {
  const items = [];
  const itemsByKey = new Map();

  for (const page of pages) {
    let index = 0;
    while (providers.some((provider) => page[provider]?.items?.[index])) {
      for (const provider of providers) {
        const item = page[provider]?.items?.[index];
        if (!item) continue;
        const key = getItemKey(item, provider);
        const existing = itemsByKey.get(key);
        if (existing) {
          if (!existing.providers.includes(provider)) existing.providers.push(provider);
          continue;
        }
        const merged = { ...item, provider, providers: [provider] };
        itemsByKey.set(key, merged);
        items.push(merged);
      }
      index += 1;
    }
  }

  return items;
}
