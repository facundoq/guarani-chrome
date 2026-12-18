export interface SaveWaitResult {
  ok: boolean;
  reason?: string;
}

export interface CancellableSaveWait {
  promise: Promise<SaveWaitResult>;
  cancel: () => void;
}

export interface AutoModeStepDeps {
  isActive: () => boolean;
  stop: (reason: string) => void;
  fillPage: () => { filledCount: number };
  waitForPendingSaves: () => Promise<void>;
  hasUnsavedChanges: () => boolean;
  triggerSaveAndWait: () => Promise<SaveWaitResult>;
  getNextUrl: () => string | null;
  navigate: (url: string) => void;
}

export type AutoModeStepOutcome = "navigated" | "finished" | "error" | "cancelled";

export function getAutoModeStorageKey(operation: string, subject: string): string {
  return `guarani_chrome_autofill_mode_${operation}_${subject}`;
}

function getDefaultSessionStorage(): Storage | undefined {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : undefined;
  } catch {
    return undefined;
  }
}

export function isAutoModeActive(
  operation: string,
  subject: string,
  storage: Storage | undefined = getDefaultSessionStorage()
): boolean {
  if (!storage) {
    return false;
  }
  try {
    return storage.getItem(getAutoModeStorageKey(operation, subject)) === "true";
  } catch {
    return false;
  }
}

export function setAutoModeActive(
  operation: string,
  subject: string,
  active: boolean,
  storage: Storage | undefined = getDefaultSessionStorage()
): void {
  if (!storage) {
    return;
  }
  try {
    const key = getAutoModeStorageKey(operation, subject);
    if (active) {
      storage.setItem(key, "true");
    } else {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function createRenglonesSaveWaiter(
  renglones: HTMLElement,
  timeoutMs = 15000,
  settleDelayMs = 100
): CancellableSaveWait {
  const oldForm = renglones.querySelector(".form-renglones");
  let settled = false;
  let observer: MutationObserver | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let settleId: ReturnType<typeof setTimeout> | null = null;
  let resolvePromise: (res: SaveWaitResult) => void = () => {};

  const cleanup = () => {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    if (settleId !== null) {
      clearTimeout(settleId);
      settleId = null;
    }
  };

  const finish = (res: SaveWaitResult) => {
    if (settled) {
      return;
    }
    settled = true;
    cleanup();
    resolvePromise(res);
  };

  const promise = new Promise<SaveWaitResult>((resolve) => {
    resolvePromise = resolve;

    observer = new MutationObserver(() => {
      const newForm = renglones.querySelector(".form-renglones");
      if (newForm && newForm !== oldForm && settleId === null) {
        settleId = setTimeout(() => {
          const hasError = renglones.querySelector(".error-renglon, .error") !== null;
          if (hasError) {
            finish({ ok: false, reason: "save-validation-error" });
          } else {
            finish({ ok: true });
          }
        }, settleDelayMs);
      }
    });

    observer.observe(renglones, { childList: true, subtree: false });

    timeoutId = setTimeout(() => {
      finish({ ok: false, reason: "timeout" });
    }, timeoutMs);
  });

  return {
    promise,
    cancel: () => finish({ ok: false, reason: "cancelled" }),
  };
}

export async function runAutoModeStep(
  deps: AutoModeStepDeps
): Promise<AutoModeStepOutcome> {
  if (!deps.isActive()) {
    return "cancelled";
  }

  const { filledCount } = deps.fillPage();
  await deps.waitForPendingSaves();

  if (!deps.isActive()) {
    return "cancelled";
  }

  if (filledCount > 0 || deps.hasUnsavedChanges()) {
    const saveResult = await deps.triggerSaveAndWait();
    if (!deps.isActive()) {
      return "cancelled";
    }
    if (!saveResult.ok) {
      deps.stop(saveResult.reason ?? "save-failed");
      return "error";
    }
  }

  const nextUrl = deps.getNextUrl();
  if (!deps.isActive()) {
    return "cancelled";
  }

  if (!nextUrl) {
    deps.stop("last-page");
    return "finished";
  }

  deps.navigate(nextUrl);
  return "navigated";
}
