import {
  AutoModeStepDeps,
  isAutoModeActive,
  runAutoModeStep,
  setAutoModeActive,
} from "./autofill/auto_mode";
import { getNextPageUrl } from "./pagination_reload";

function makeMockAnchor(
  href: string | null,
  opts: { disabledLi?: boolean; ariaDisabled?: string | null } = {}
) {
  const anchor = {
    href: href ?? "",
    getAttribute(attr: string) {
      if (attr === "href") return href;
      if (attr === "aria-disabled") return opts.ariaDisabled ?? null;
      return null;
    },
    closest(selector: string) {
      if (selector === "li.disabled") {
        return opts.disabledLi ? {} : null;
      }
      return null;
    },
  };
  return anchor as unknown as HTMLAnchorElement;
}

function makeMockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe("getNextPageUrl", () => {
  test("returns li.pager_next a URL when available", () => {
    const nextAnchor = makeMockAnchor(
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/3"
    );
    const mockDoc = {
      querySelector(selector: string) {
        if (selector === ".pagination li.pager_next:not(.disabled) a") {
          return nextAnchor;
        }
        return null;
      },
    } as unknown as ParentNode;

    expect(
      getNextPageUrl(
        mockDoc,
        "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/2"
      )
    ).toBe("https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/3");
  });

  test("falls back to active li nextElementSibling when pager_next is absent", () => {
    const siblingAnchor = makeMockAnchor(
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/4"
    );
    const mockActiveLi = {
      nextElementSibling: {
        classList: { contains: () => false },
        querySelector: (sel: string) => (sel === "a" ? siblingAnchor : null),
      },
    };
    const mockDoc = {
      querySelector(selector: string) {
        if (selector === ".pagination li.active") {
          return mockActiveLi;
        }
        return null;
      },
    } as unknown as ParentNode;

    expect(
      getNextPageUrl(
        mockDoc,
        "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/3"
      )
    ).toBe("https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/4");
  });

  test("returns null on last page, disabled next, # href, or empty pagination", () => {
    const disabledAnchor = makeMockAnchor(
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/54",
      { disabledLi: true }
    );
    const hashAnchor = makeMockAnchor("#");
    const samePageAnchor = makeMockAnchor(
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/54#"
    );

    const makeDoc = (nextAnchor: HTMLAnchorElement | null) =>
      ({
        querySelector(selector: string) {
          if (selector === ".pagination li.pager_next:not(.disabled) a") {
            return nextAnchor;
          }
          return null;
        },
      }) as unknown as ParentNode;

    const current = "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/54";
    expect(getNextPageUrl(makeDoc(disabledAnchor), current)).toBeNull();
    expect(getNextPageUrl(makeDoc(hashAnchor), current)).toBeNull();
    expect(getNextPageUrl(makeDoc(samePageAnchor), current)).toBeNull();
    expect(getNextPageUrl(makeDoc(null), current)).toBeNull();
  });
});

describe("AUTOFILL mode sessionStorage state", () => {
  test("stores and isolates Play/Pause state per operation and subject", () => {
    const storage = makeMockStorage();
    expect(isAutoModeActive("cursada", "Algoritmos", storage)).toBe(false);

    setAutoModeActive("cursada", "Algoritmos", true, storage);
    expect(isAutoModeActive("cursada", "Algoritmos", storage)).toBe(true);
    expect(isAutoModeActive("cursada", "OtraMateria", storage)).toBe(false);
    expect(isAutoModeActive("final", "Algoritmos", storage)).toBe(false);

    setAutoModeActive("cursada", "Algoritmos", false, storage);
    expect(isAutoModeActive("cursada", "Algoritmos", storage)).toBe(false);
  });
});

describe("runAutoModeStep", () => {
  function createDeps(
    overrides: Partial<AutoModeStepDeps> = {}
  ): AutoModeStepDeps & {
    events: string[];
    stoppedReason: string | null;
    navigatedTo: string | null;
  } {
    let active = true;
    const state = {
      events: [] as string[],
      stoppedReason: null as string | null,
      navigatedTo: null as string | null,
      isActive: () => active,
      stop: (reason: string) => {
        active = false;
        state.stoppedReason = reason;
        state.events.push(`stop:${reason}`);
      },
      fillPage: () => {
        state.events.push("fill");
        return { filledCount: 2 };
      },
      waitForPendingSaves: async () => {
        state.events.push("sync");
      },
      hasUnsavedChanges: () => false,
      triggerSaveAndWait: async () => {
        state.events.push("save");
        return { ok: true };
      },
      getNextUrl: () => "https://guarani/page/2",
      navigate: (url: string) => {
        state.navigatedTo = url;
        state.events.push(`nav:${url}`);
      },
      ...overrides,
    };
    return state;
  }

  test("fills, syncs, saves, and navigates when filledCount > 0", async () => {
    const deps = createDeps();
    const outcome = await runAutoModeStep(deps);

    expect(outcome).toBe("navigated");
    expect(deps.events).toEqual([
      "fill",
      "sync",
      "save",
      "nav:https://guarani/page/2",
    ]);
    expect(deps.navigatedTo).toBe("https://guarani/page/2");
    expect(deps.stoppedReason).toBeNull();
  });

  test("skips save and navigates when filledCount === 0 and no unsaved changes", async () => {
    const deps = createDeps({
      fillPage: () => {
        deps.events.push("fill0");
        return { filledCount: 0 };
      },
      hasUnsavedChanges: () => false,
    });
    const outcome = await runAutoModeStep(deps);

    expect(outcome).toBe("navigated");
    expect(deps.events).toEqual([
      "fill0",
      "sync",
      "nav:https://guarani/page/2",
    ]);
  });

  test("saves when filledCount === 0 but page already has unsaved changes", async () => {
    const deps = createDeps({
      fillPage: () => {
        deps.events.push("fill0");
        return { filledCount: 0 };
      },
      hasUnsavedChanges: () => true,
    });
    const outcome = await runAutoModeStep(deps);

    expect(outcome).toBe("navigated");
    expect(deps.events).toEqual([
      "fill0",
      "sync",
      "save",
      "nav:https://guarani/page/2",
    ]);
  });

  test("stops and does not navigate on save error", async () => {
    const deps = createDeps({
      triggerSaveAndWait: async () => {
        deps.events.push("save-fail");
        return { ok: false, reason: "save-validation-error" };
      },
    });
    const outcome = await runAutoModeStep(deps);

    expect(outcome).toBe("error");
    expect(deps.stoppedReason).toBe("save-validation-error");
    expect(deps.navigatedTo).toBeNull();
  });

  test("saves and stops with last-page on the final page", async () => {
    const deps = createDeps({
      getNextUrl: () => null,
    });
    const outcome = await runAutoModeStep(deps);

    expect(outcome).toBe("finished");
    expect(deps.stoppedReason).toBe("last-page");
    expect(deps.navigatedTo).toBeNull();
    expect(deps.events).toEqual(["fill", "sync", "save", "stop:last-page"]);
  });

  test("returns cancelled and does not navigate if paused mid-save", async () => {
    let active = true;
    const deps = createDeps({
      isActive: () => active,
      triggerSaveAndWait: async () => {
        deps.events.push("save");
        active = false;
        return { ok: false, reason: "cancelled" };
      },
    });
    const outcome = await runAutoModeStep(deps);

    expect(outcome).toBe("cancelled");
    expect(deps.navigatedTo).toBeNull();
    expect(deps.stoppedReason).toBeNull();
  });
});
