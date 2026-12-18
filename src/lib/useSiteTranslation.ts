import { useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { usePrefs } from "./usePrefs";
import {
  getTranslationState,
  rescan,
  setLanguage,
  subscribeTranslation,
  type TranslationState,
} from "./translate";

const IDLE: TranslationState = { state: "idle" };

/**
 * Keeps the page in step with the language preference: applies the chosen language
 * through the browser's translator when it changes, and rescans after a route change.
 * Mounted once, from `Layout`.
 */
export function useSiteTranslation(): TranslationState {
  const prefs = usePrefs();
  const { pathname } = useLocation();
  const state = useSyncExternalStore(subscribeTranslation, getTranslationState, () => IDLE);

  useEffect(() => {
    void setLanguage(prefs.lang);
  }, [prefs.lang]);

  useEffect(() => {
    rescan();
  }, [pathname]);

  return state;
}
