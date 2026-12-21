import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { getActiveGroupForWindow, setActiveGroupForWindow } from "@/lib/storage/activeGroups";
import { STORAGE_KEYS } from "@/lib/storage/keys";
import background from "@/entrypoints/background";

/** Start the background, give it a last used group and two windows with pinned tabs, then launch the browser. */
async function launchBrowser(createTab: (url: string) => Promise<{ id: number }>, storedSettings: Record<string, unknown> = {}): Promise<void> {
  await browser.storage.local.set({
    [STORAGE_KEYS.STARTUP_GROUP]: "Work",
    [STORAGE_KEYS.TAB_GROUPS]: { Work: ["https://a.example", "https://b.example"], Personal: ["https://c.example"] },
    ...storedSettings,
  });
  vi.spyOn(browser.windows, "getAll").mockResolvedValue([
    { id: 1, focused: false },
    { id: 2, focused: true },
  ] as never);
  vi.spyOn(browser.tabs, "query").mockResolvedValue([{ id: 10 }, { id: 20 }] as never);
  vi.spyOn(browser.tabs, "create").mockImplementation((({ url }: { url: string }) => createTab(url)) as never);
  vi.spyOn(browser.tabs, "remove").mockResolvedValue(undefined as never);

  background.main();
  await fakeBrowser.runtime.onStartup.trigger();
}

beforeEach(() => {
  fakeBrowser.reset();
  // Not in the fake browser; the Chrome build listens for the website's sign-in message
  vi.spyOn(browser.runtime.onMessageExternal, "addListener").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("restoring the startup group on launch", () => {
  it("opens the group in the focused window, closes the restored pinned tabs and marks the group active", async () => {
    await launchBrowser(async () => ({ id: 99 }));

    expect(browser.tabs.create).toHaveBeenCalledWith({ url: "https://a.example", pinned: true, active: false, windowId: 2 });
    expect(browser.tabs.remove).toHaveBeenCalledWith(10);
    expect(browser.tabs.remove).toHaveBeenCalledWith(20);
    expect(await getActiveGroupForWindow(2)).toBe("Work");
  });

  it("keeps the restored tabs and marks nothing active when the browser refuses every tab", async () => {
    await launchBrowser(async () => {
      throw new Error("Illegal URL");
    });

    expect(browser.tabs.remove).not.toHaveBeenCalled();
    expect(await getActiveGroupForWindow(2)).toBeNull();
  });
});

describe("choosing what a browser launch opens", () => {
  it("opens the chosen group rather than the last used group", async () => {
    await launchBrowser(async () => ({ id: 99 }), { [STORAGE_KEYS.STARTUP_PREFERENCE]: { kind: "group", name: "Personal" } });

    expect(browser.tabs.create).toHaveBeenCalledTimes(1);
    expect(browser.tabs.create).toHaveBeenCalledWith({ url: "https://c.example", pinned: true, active: false, windowId: 2 });
    expect(await getActiveGroupForWindow(2)).toBe("Personal");
  });

  it("leaves the restored pinned tabs alone when set to load no group", async () => {
    await launchBrowser(async () => ({ id: 99 }), { [STORAGE_KEYS.STARTUP_PREFERENCE]: { kind: "none" } });

    expect(browser.tabs.create).not.toHaveBeenCalled();
    expect(browser.tabs.remove).not.toHaveBeenCalled();
    expect(await getActiveGroupForWindow(2)).toBeNull();
  });

  it("opens the last used group when the chosen group has been deleted", async () => {
    await launchBrowser(async () => ({ id: 99 }), { [STORAGE_KEYS.STARTUP_PREFERENCE]: { kind: "group", name: "Deleted" } });

    expect(browser.tabs.create).toHaveBeenCalledWith({ url: "https://a.example", pinned: true, active: false, windowId: 2 });
    expect(await getActiveGroupForWindow(2)).toBe("Work");
  });
});

describe("tracking the last used group", () => {
  /** Longer than the background waits for the windows to settle. */
  const SETTLED_MS = 1000;

  async function lastUsedGroupName(): Promise<unknown> {
    return (await browser.storage.local.get(STORAGE_KEYS.STARTUP_GROUP))[STORAGE_KEYS.STARTUP_GROUP];
  }

  /** Window 1 has "Work" loaded and window 2 "Personal", the group loaded last. */
  beforeEach(async () => {
    vi.useFakeTimers();
    await browser.storage.local.set({
      [STORAGE_KEYS.STARTUP_GROUP]: "Personal",
      [STORAGE_KEYS.TAB_GROUPS]: { Work: ["https://a.example"], Personal: ["https://c.example"] },
    });
    await setActiveGroupForWindow(1, "Work");
    await setActiveGroupForWindow(2, "Personal");
    background.main();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("makes the group in the window focus returns to the last used group when another window closes", async () => {
    vi.spyOn(browser.windows, "getLastFocused").mockResolvedValue({ id: 1 } as never);

    await fakeBrowser.windows.onRemoved.trigger(2);
    await vi.advanceTimersByTimeAsync(SETTLED_MS);

    expect(await lastUsedGroupName()).toBe("Work");
  });

  it("follows the window that takes focus", async () => {
    vi.spyOn(browser.windows, "getLastFocused").mockResolvedValue({ id: 1 } as never);

    await fakeBrowser.windows.onFocusChanged.trigger(1);
    expect(await lastUsedGroupName()).toBe("Personal");

    await vi.advanceTimersByTimeAsync(SETTLED_MS);
    expect(await lastUsedGroupName()).toBe("Work");
  });

  it("waits for the windows to settle, reading them once however many events arrive", async () => {
    const getLastFocused = vi.spyOn(browser.windows, "getLastFocused").mockResolvedValue({ id: 1 } as never);

    await fakeBrowser.windows.onFocusChanged.trigger(2);
    await vi.advanceTimersByTimeAsync(300);
    await fakeBrowser.windows.onRemoved.trigger(2);
    await fakeBrowser.windows.onFocusChanged.trigger(1);
    await vi.advanceTimersByTimeAsync(300);

    expect(getLastFocused).not.toHaveBeenCalled();
    expect(await lastUsedGroupName()).toBe("Personal");

    await vi.advanceTimersByTimeAsync(SETTLED_MS);

    expect(getLastFocused).toHaveBeenCalledTimes(1);
    expect(await lastUsedGroupName()).toBe("Work");
  });

  it("keeps the last used group when the focused window's group has been deleted", async () => {
    await setActiveGroupForWindow(1, "Deleted");
    vi.spyOn(browser.windows, "getLastFocused").mockResolvedValue({ id: 1 } as never);

    await fakeBrowser.windows.onFocusChanged.trigger(1);
    await vi.advanceTimersByTimeAsync(SETTLED_MS);

    expect(await lastUsedGroupName()).toBe("Personal");
  });

  it("keeps the last used group when the focused window has no group loaded", async () => {
    vi.spyOn(browser.windows, "getLastFocused").mockResolvedValue({ id: 3 } as never);

    await fakeBrowser.windows.onFocusChanged.trigger(3);
    await vi.advanceTimersByTimeAsync(SETTLED_MS);

    expect(await lastUsedGroupName()).toBe("Personal");
  });

  it("ignores focus leaving the browser", async () => {
    const getLastFocused = vi.spyOn(browser.windows, "getLastFocused").mockResolvedValue({ id: 1 } as never);

    await fakeBrowser.windows.onFocusChanged.trigger(browser.windows.WINDOW_ID_NONE);
    await vi.advanceTimersByTimeAsync(SETTLED_MS);

    expect(getLastFocused).not.toHaveBeenCalled();
    expect(await lastUsedGroupName()).toBe("Personal");
  });

  it("keeps the last used group when no window is left", async () => {
    vi.spyOn(browser.windows, "getLastFocused").mockRejectedValue(new Error("No last-focused window"));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await fakeBrowser.windows.onRemoved.trigger(1);
    await vi.advanceTimersByTimeAsync(SETTLED_MS);

    expect(await lastUsedGroupName()).toBe("Personal");
  });
});

describe("clearing a startup group that is no longer saved", () => {
  async function storedStartupPreference(): Promise<unknown> {
    return (await browser.storage.local.get(STORAGE_KEYS.STARTUP_PREFERENCE))[STORAGE_KEYS.STARTUP_PREFERENCE];
  }

  /** Wait for the background's storage listener to finish its own read and write. */
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  beforeEach(async () => {
    await browser.storage.local.set({
      [STORAGE_KEYS.TAB_GROUPS]: { Work: ["https://a.example"], Personal: ["https://c.example"] },
      [STORAGE_KEYS.STARTUP_PREFERENCE]: { kind: "group", name: "Personal" },
    });
    background.main();
  });

  it("sets the startup choice back to the last used group when the chosen group is removed, however it went", async () => {
    // As a sync pull writes it: the whole set of groups at once, without the chosen one
    await browser.storage.local.set({ [STORAGE_KEYS.TAB_GROUPS]: { Work: ["https://a.example"] } });
    await settle();

    expect(await storedStartupPreference()).toEqual({ kind: "lastUsed" });

    // A group saved later under the same name is not opened on launch
    await browser.storage.local.set({ [STORAGE_KEYS.TAB_GROUPS]: { Work: ["https://a.example"], Personal: ["https://d.example"] } });
    await settle();

    expect(await storedStartupPreference()).toEqual({ kind: "lastUsed" });
  });

  it("keeps the chosen group while it is still saved", async () => {
    await browser.storage.local.set({ [STORAGE_KEYS.TAB_GROUPS]: { Personal: ["https://c.example"] } });
    await settle();

    expect(await storedStartupPreference()).toEqual({ kind: "group", name: "Personal" });
  });

  it("does not write the setting back after all local data is deleted", async () => {
    await browser.storage.local.clear();
    await settle();

    expect(await storedStartupPreference()).toBeUndefined();
  });
});

describe("updating the extension", () => {
  it("moves the old active group map into session storage", async () => {
    vi.spyOn(browser.windows, "getAll").mockResolvedValue([{ id: 1 }] as never);
    await browser.storage.local.set({ activeGroupsByWindow: { "1": "Work" } });

    background.main();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: "update", previousVersion: "0.1.0" });
    // The old key is removed after the session write, so wait for both
    await vi.waitFor(async () => {
      expect(await getActiveGroupForWindow(1)).toBe("Work");
      expect(await browser.storage.local.get("activeGroupsByWindow")).toEqual({});
    });
  });
});
