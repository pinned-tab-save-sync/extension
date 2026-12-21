import type { TabGroups } from "@/lib/types";
import { STORAGE_KEYS, type StartupPreference } from "./keys";

export const DEFAULT_STARTUP_PREFERENCE: StartupPreference = { kind: "lastUsed" };

/** Read a stored startup preference; anything unrecognised is the default. */
export function parseStartupPreference(value: unknown): StartupPreference {
  if (typeof value !== "object" || value === null) {
    return DEFAULT_STARTUP_PREFERENCE;
  }

  const stored = value as { kind?: unknown; name?: unknown };
  if (stored.kind === "none") {
    return { kind: "none" };
  }
  if (stored.kind === "group" && typeof stored.name === "string") {
    return { kind: "group", name: stored.name };
  }

  return DEFAULT_STARTUP_PREFERENCE;
}

/** The preference as it behaves: a chosen group that no longer exists falls back to the last used group. */
export function resolveStartupPreference(preference: StartupPreference, groups: TabGroups): StartupPreference {
  if (preference.kind === "group" && !Object.hasOwn(groups, preference.name)) {
    return DEFAULT_STARTUP_PREFERENCE;
  }

  return preference;
}

/** The group a browser launch opens, or null when it opens none. */
export function findStartupGroupName(preference: StartupPreference, lastUsedGroupName: string | null, groups: TabGroups): string | null {
  const resolvedPreference = resolveStartupPreference(preference, groups);
  if (resolvedPreference.kind === "none") {
    return null;
  }

  const groupName = resolvedPreference.kind === "group" ? resolvedPreference.name : lastUsedGroupName;

  return groupName !== null && Object.hasOwn(groups, groupName) ? groupName : null;
}

export async function getStartupPreference(): Promise<StartupPreference> {
  const result = await browser.storage.local.get(STORAGE_KEYS.STARTUP_PREFERENCE);

  return parseStartupPreference(result[STORAGE_KEYS.STARTUP_PREFERENCE]);
}

export async function setStartupPreference(preference: StartupPreference): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.STARTUP_PREFERENCE]: preference });
}

/**
 * Set the startup preference back to the default when its chosen group is no longer saved, however the group went
 * (deleted in the popup, removed by a sync pull or merge), so a group saved later under that name is not opened on launch.
 */
export async function clearMissingStartupGroup(groups: TabGroups): Promise<void> {
  const preference = await getStartupPreference();

  if (preference.kind === "group" && !Object.hasOwn(groups, preference.name)) {
    await setStartupPreference(DEFAULT_STARTUP_PREFERENCE);
  }
}

/**
 * Record the last used group. Nothing is written for a group that is no longer saved (a window can
 * still name one deleted from another window's popup), or when the group is already the last used one.
 */
export async function setLastUsedGroupName(groupName: string): Promise<void> {
  const result = await browser.storage.local.get([STORAGE_KEYS.STARTUP_GROUP, STORAGE_KEYS.TAB_GROUPS]);
  const groups = (result[STORAGE_KEYS.TAB_GROUPS] ?? {}) as TabGroups;

  if (Object.hasOwn(groups, groupName) && result[STORAGE_KEYS.STARTUP_GROUP] !== groupName) {
    await browser.storage.local.set({ [STORAGE_KEYS.STARTUP_GROUP]: groupName });
  }
}
