import { useEffect, useState } from "react";
import { getPrefs, subscribe, watchSystem, type Prefs } from "./prefs";

/**
 * Reads preferences and re-renders when another component changes them, so the
 * settings panel, the header and anything color-driven all agree.
 *
 * The initial read is safe during pre-rendering: `getPrefs` answers with the
 * defaults when there is no `localStorage`, which is the same thing a brand-new
 * visitor sees.
 */
export function usePrefs(): Prefs {
  const [prefs, setPrefs] = useState<Prefs>(getPrefs);

  useEffect(() => {
    const off = subscribe(setPrefs);
    const offSystem = watchSystem();
    return () => {
      off();
      offSystem();
    };
  }, []);

  return prefs;
}
