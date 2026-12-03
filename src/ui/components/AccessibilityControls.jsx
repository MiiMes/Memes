import { useEffect, useState } from "react";
import { translateUi } from "../services/uiLocalization.js";

const STORAGE_KEY = "memes:appearance:v1";
const DEFAULT_PREFERENCES = { theme: "default", colorVision: "none" };

function readPreferences() {
  try {
    const saved = globalThis.localStorage.getItem(STORAGE_KEY);
    if (!saved) return { ...DEFAULT_PREFERENCES, error: "" };
    const parsed = JSON.parse(saved);
    return {
      theme: ["default", "retro", "oled", "cyberpunk"].includes(parsed.theme)
        ? parsed.theme
        : DEFAULT_PREFERENCES.theme,
      colorVision: ["none", "protanopia", "deuteranopia"].includes(parsed.colorVision)
        ? parsed.colorVision
        : DEFAULT_PREFERENCES.colorVision,
      error: "",
    };
  } catch (cause) {
    return {
      ...DEFAULT_PREFERENCES,
      error: `Appearance preferences could not be loaded. ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }
}

export function AccessibilityControls({ locale }) {
  const [preferences, setPreferences] = useState(readPreferences);
  const t = (key) => translateUi(locale, key);

  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
    document.documentElement.dataset.colorVision = preferences.colorVision;
  }, []);

  function updatePreference(key, value) {
    const next = { ...preferences, [key]: value, error: "" };
    setPreferences(next);
    document.documentElement.dataset.theme = next.theme;
    document.documentElement.dataset.colorVision = next.colorVision;
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme: next.theme,
        colorVision: next.colorVision,
      }));
    } catch (cause) {
      setPreferences({
        ...next,
        error: `Appearance preference could not be saved. ${cause instanceof Error ? cause.message : String(cause)}`,
      });
    }
  }

  return (
    <>
      <details className="accessibility-controls">
        <summary aria-label={t("accessibility.label")}>◐</summary>
        <div className="accessibility-controls-panel">
          <label>
            <span>{t("accessibility.theme")}</span>
            <select
              value={preferences.theme}
              onChange={(event) => updatePreference("theme", event.target.value)}
            >
              <option value="default">{t("theme.default")}</option>
              <option value="retro">{t("theme.retro")}</option>
              <option value="oled">{t("theme.oled")}</option>
              <option value="cyberpunk">{t("theme.cyberpunk")}</option>
            </select>
          </label>
          <label>
            <span>{t("accessibility.colorVision")}</span>
            <select
              value={preferences.colorVision}
              onChange={(event) => updatePreference("colorVision", event.target.value)}
            >
              <option value="none">{t("accessibility.normal")}</option>
              <option value="protanopia">{t("accessibility.protanopia")}</option>
              <option value="deuteranopia">{t("accessibility.deuteranopia")}</option>
            </select>
          </label>
          <small>{t("accessibility.simulationNote")}</small>
          {preferences.error && <span className="accessibility-controls-error" role="status">{preferences.error}</span>}
        </div>
      </details>
      <svg className="accessibility-filter-definitions" aria-hidden="true">
        <filter id="color-vision-protanopia">
          <feColorMatrix type="matrix" values="0.567 0.433 0 0 0 0.558 0.442 0 0 0 0 0.242 0.758 0 0 0 0 0 1 0" />
        </filter>
        <filter id="color-vision-deuteranopia">
          <feColorMatrix type="matrix" values="0.625 0.375 0 0 0 0.700 0.300 0 0 0 0 0.300 0.700 0 0 0 0 0 1 0" />
        </filter>
      </svg>
    </>
  );
}
