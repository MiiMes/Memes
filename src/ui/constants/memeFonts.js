export const MEME_FONTS = [
  { value: 'Impact, "Arial Black", sans-serif', label: "Impact" },
  { value: "Arial, sans-serif", label: "Arial" },
  { value: "Georgia, serif", label: "Georgia" },
  { value: "monospace", label: "Monospace" },
  { value: '"Noto Sans Arabic", "Noto Naskh Arabic", sans-serif', label: "Arabic system sans" },
  { value: '"Noto Sans Hebrew", "Arial Hebrew", sans-serif', label: "Hebrew system sans" },
  { value: '"Noto Sans CJK JP", "Yu Gothic", sans-serif', label: "Japanese system sans" },
  { value: '"Noto Sans CJK SC", "Microsoft YaHei", sans-serif', label: "Chinese system sans" },
  { value: '"Noto Sans", "Arial", sans-serif', label: "Cyrillic system sans" },
];

export const MEME_FONT_FAMILIES = new Set(MEME_FONTS.map(({ value }) => value));
