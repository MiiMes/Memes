import arabic from "../locales/ar.json" with { type: "json" };
import english from "../locales/en.json" with { type: "json" };
import hebrew from "../locales/he.json" with { type: "json" };
import japanese from "../locales/ja.json" with { type: "json" };
import russian from "../locales/ru.json" with { type: "json" };
import spanish from "../locales/es.json" with { type: "json" };
import chinese from "../locales/zh.json" with { type: "json" };

const DICTIONARIES = {
  ar: arabic,
  en: english,
  es: spanish,
  he: hebrew,
  ja: japanese,
  ru: russian,
  zh: chinese,
};

const RTL_LANGUAGES = new Set(["ar", "fa", "he", "ur"]);

export function getUiLanguage(locale) {
  const language = String(locale ?? "en").split(/[_-]/, 1)[0].toLowerCase();
  return DICTIONARIES[language] ? language : "en";
}

export function isRightToLeftLocale(locale) {
  const language = String(locale ?? "").split(/[_-]/, 1)[0].toLowerCase();
  return RTL_LANGUAGES.has(language);
}

export function translateUi(locale, key) {
  const language = getUiLanguage(locale);
  return DICTIONARIES[language][key] ?? english[key] ?? key;
}
