import { useState, useEffect, useCallback } from "react";
import type { StartupPreference } from "@/lib/storage/keys";
import { DEFAULT_STARTUP_PREFERENCE, getStartupPreference, setStartupPreference as storeStartupPreference } from "@/lib/storage/startup";

interface UseStartupPreferenceReturn {
  startupPreference: StartupPreference;
  setStartupPreference: (preference: StartupPreference) => void;
  /** Resets the in-memory preference to the default WITHOUT writing to storage.
   *  Used after "delete all local data" so the key is not re-written after clear(). */
  resetStartupPreference: () => void;
}

/** What a browser launch opens, as chosen in settings. */
export function useStartupPreference(): UseStartupPreferenceReturn {
  const [startupPreference, setStartupPreferenceState] = useState<StartupPreference>(DEFAULT_STARTUP_PREFERENCE);

  // Load the saved preference on mount
  useEffect(() => {
    getStartupPreference().then(setStartupPreferenceState);
  }, []);

  const setStartupPreference = useCallback((preference: StartupPreference) => {
    setStartupPreferenceState(preference);
    storeStartupPreference(preference);
  }, []);

  const resetStartupPreference = useCallback(() => {
    setStartupPreferenceState(DEFAULT_STARTUP_PREFERENCE);
  }, []);

  return { startupPreference, setStartupPreference, resetStartupPreference };
}
