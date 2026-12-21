import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { STORAGE_KEYS } from "./keys";
import {
  clearMissingStartupGroup,
  findStartupGroupName,
  getStartupPreference,
  parseStartupPreference,
  resolveStartupPreference,
  setLastUsedGroupName,
  setStartupPreference,
} from "./startup";

const groups = { Work: ["https://a.example"], Personal: ["https://b.example"] };

describe("parseStartupPreference", () => {
  it("reads each kind of stored preference", () => {
    expect(parseStartupPreference({ kind: "lastUsed" })).toEqual({ kind: "lastUsed" });
    expect(parseStartupPreference({ kind: "none" })).toEqual({ kind: "none" });
    expect(parseStartupPreference({ kind: "group", name: "Work" })).toEqual({ kind: "group", name: "Work" });
  });

  it("defaults to the last used group when nothing usable is stored", () => {
    expect(parseStartupPreference(undefined)).toEqual({ kind: "lastUsed" });
    expect(parseStartupPreference(null)).toEqual({ kind: "lastUsed" });
    expect(parseStartupPreference("none")).toEqual({ kind: "lastUsed" });
    expect(parseStartupPreference({ kind: "group" })).toEqual({ kind: "lastUsed" });
    expect(parseStartupPreference({ kind: "other" })).toEqual({ kind: "lastUsed" });
  });
});

describe("resolveStartupPreference", () => {
  it("keeps a chosen group that exists", () => {
    expect(resolveStartupPreference({ kind: "group", name: "Work" }, groups)).toEqual({ kind: "group", name: "Work" });
  });

  it("falls back to the last used group when the chosen group no longer exists", () => {
    expect(resolveStartupPreference({ kind: "group", name: "Deleted" }, groups)).toEqual({ kind: "lastUsed" });
    // An inherited property is not a saved group
    expect(resolveStartupPreference({ kind: "group", name: "constructor" }, groups)).toEqual({ kind: "lastUsed" });
  });

  it("leaves the other choices as they are", () => {
    expect(resolveStartupPreference({ kind: "none" }, groups)).toEqual({ kind: "none" });
    expect(resolveStartupPreference({ kind: "lastUsed" }, groups)).toEqual({ kind: "lastUsed" });
  });
});

describe("findStartupGroupName", () => {
  it("opens the last used group by default", () => {
    expect(findStartupGroupName({ kind: "lastUsed" }, "Personal", groups)).toBe("Personal");
  });

  it("opens the chosen group whatever was used last", () => {
    expect(findStartupGroupName({ kind: "group", name: "Work" }, "Personal", groups)).toBe("Work");
  });

  it("opens no group when set to none", () => {
    expect(findStartupGroupName({ kind: "none" }, "Personal", groups)).toBeNull();
  });

  it("opens the last used group when the chosen group no longer exists", () => {
    expect(findStartupGroupName({ kind: "group", name: "Deleted" }, "Personal", groups)).toBe("Personal");
  });

  it("opens no group when the last used group no longer exists or was never set", () => {
    expect(findStartupGroupName({ kind: "lastUsed" }, "Deleted", groups)).toBeNull();
    expect(findStartupGroupName({ kind: "lastUsed" }, "constructor", groups)).toBeNull();
    expect(findStartupGroupName({ kind: "lastUsed" }, null, groups)).toBeNull();
  });
});

describe("storing the startup setting", () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads back the preference it stored, and the default when none is stored", async () => {
    expect(await getStartupPreference()).toEqual({ kind: "lastUsed" });

    await setStartupPreference({ kind: "group", name: "Work" });

    expect(await getStartupPreference()).toEqual({ kind: "group", name: "Work" });
  });

  it("records a saved group as the last used group", async () => {
    await browser.storage.local.set({ [STORAGE_KEYS.TAB_GROUPS]: groups, [STORAGE_KEYS.STARTUP_GROUP]: "Work" });

    await setLastUsedGroupName("Personal");

    expect((await browser.storage.local.get(STORAGE_KEYS.STARTUP_GROUP))[STORAGE_KEYS.STARTUP_GROUP]).toBe("Personal");
  });

  it("does not record a group that is no longer saved", async () => {
    await browser.storage.local.set({ [STORAGE_KEYS.TAB_GROUPS]: groups, [STORAGE_KEYS.STARTUP_GROUP]: "Work" });

    await setLastUsedGroupName("Deleted");
    await setLastUsedGroupName("constructor");

    expect((await browser.storage.local.get(STORAGE_KEYS.STARTUP_GROUP))[STORAGE_KEYS.STARTUP_GROUP]).toBe("Work");
  });

  it("does not write when the group is already the last used group", async () => {
    await browser.storage.local.set({ [STORAGE_KEYS.TAB_GROUPS]: groups, [STORAGE_KEYS.STARTUP_GROUP]: "Work" });
    const storageSet = vi.spyOn(browser.storage.local, "set");

    await setLastUsedGroupName("Work");

    expect(storageSet).not.toHaveBeenCalled();
  });

  it("sets the preference back to the default when the chosen group is no longer saved", async () => {
    await setStartupPreference({ kind: "group", name: "Deleted" });

    await clearMissingStartupGroup(groups);

    expect((await browser.storage.local.get(STORAGE_KEYS.STARTUP_PREFERENCE))[STORAGE_KEYS.STARTUP_PREFERENCE]).toEqual({ kind: "lastUsed" });
  });

  it("leaves a chosen group that is still saved, and the other choices, unwritten", async () => {
    const storageSet = vi.spyOn(browser.storage.local, "set");

    await browser.storage.local.set({ [STORAGE_KEYS.STARTUP_PREFERENCE]: { kind: "group", name: "Work" } });
    await clearMissingStartupGroup(groups);
    await browser.storage.local.set({ [STORAGE_KEYS.STARTUP_PREFERENCE]: { kind: "none" } });
    await clearMissingStartupGroup({});

    expect(storageSet).toHaveBeenCalledTimes(2);
    expect(await getStartupPreference()).toEqual({ kind: "none" });
  });
});
