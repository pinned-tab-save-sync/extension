import { useState, useEffect, useCallback, useRef } from "react";
import { STORAGE_KEYS, type StartupPreference } from "@/lib/storage/keys";
import {
  DEFAULT_STARTUP_PREFERENCE,
  getStartupPreference,
  parseStartupPreference,
  setStartupPreference as storeStartupPreference,
} from "@/lib/storage/startup";

interface UseStartupPreferenceReturn {
  startupPreference: StartupPreference;
  /** Saves the preference; rejects, with the shown choice put back, when the browser refuses the write. */
  setStartupPreference: (preference: StartupPreference) => Promise<void>;
  /** Resets the in-memory preference to the default WITHOUT writing to storage.
   *  Used after "delete all local data" so the key is not re-written after clear(). */
  resetStartupPreference: () => void;
}

/** What a browser launch opens, as chosen in settings. Follows changes made elsewhere, such as the background clearing a deleted group. */
export function useStartupPreference(): UseStartupPreferenceReturn {
  const [startupPreference, setStartupPreferenceState] = useState<StartupPreference>(DEFAULT_STARTUP_PREFERENCE);
  // Once the user has chosen, a slow initial read must not replace their choice
  const hasChosen = useRef(false);

  // Load the saved preference on mount
  useEffect(() => {
    getStartupPreference()
      .then((preference) => {
        if (!hasChosen.current) {
          setStartupPreferenceState(preference);
        }
      })
      .catch((error) => console.warn("[useStartupPreference] Could not read the startup setting:", error));
  }, []);

  // Pick up writes from other contexts
  useEffect(() => {
    const handleStorageChange = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
      if (areaName === "local" && STORAGE_KEYS.STARTUP_PREFERENCE in changes) {
        setStartupPreferenceState(parseStartupPreference(changes[STORAGE_KEYS.STARTUP_PREFERENCE]?.newValue));
      }
    };

    browser.storage.onChanged.addListener(handleStorageChange);
    return () => {
      browser.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  const setStartupPreference = useCallback(async (preference: StartupPreference) => {
    hasChosen.current = true;
    setStartupPreferenceState(preference);
    try {
      await storeStartupPreference(preference);
    } catch (error) {
      // Show what a launch will really do
      setStartupPreferenceState(await getStartupPreference().catch(() => DEFAULT_STARTUP_PREFERENCE));
      throw error;
    }
  }, []);

  const resetStartupPreference = useCallback(() => {
    setStartupPreferenceState(DEFAULT_STARTUP_PREFERENCE);
  }, []);

  return { startupPreference, setStartupPreference, resetStartupPreference };
}
