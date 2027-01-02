import { registerSW } from 'virtual:pwa-register';
import { UPDATED_FROM_KEY } from '../storage/save';
import type { UpdateStatus, UpdateViewState } from '../ui/dialogs';
import { clearStaleDismissedUpdateVersion } from './updatePrompt';

interface VersionPayload {
  version: string;
  notes: string[];
}

export type UpdateCheckSource = 'startup' | 'visibility' | 'hourly' | 'manual';

export interface UpdateController {
  getState(): UpdateViewState;
  checkForUpdates(force?: boolean, source?: UpdateCheckSource): Promise<void>;
  applyUpdate(saveBeforeReload: () => void): Promise<void>;
  consumeJustUpdatedVersion(): string | null;
  subscribe(listener: (state: UpdateViewState) => void): () => void;
}

const FOCUS_THROTTLE_MS = 10 * 60 * 1000;
const HOURLY_CHECK_MS = 60 * 60 * 1000;
const SW_INSTALL_TIMEOUT_MS = 15_000;

function parseVersionPayload(raw: unknown): VersionPayload | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.version !== 'string' || record.version.trim().length === 0) return null;
  const notes = Array.isArray(record.notes)
    ? record.notes.filter((entry): entry is string => typeof entry === 'string')
    : [];
  return { version: record.version.trim(), notes };
}

function waitForWorkerInstalled(worker: ServiceWorker): Promise<void> {
  if (
    worker.state === 'installed' ||
    worker.state === 'activated' ||
    worker.state === 'redundant'
  ) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => {
      worker.removeEventListener('statechange', onStateChange);
      resolve();
    }, SW_INSTALL_TIMEOUT_MS);

    const onStateChange = (): void => {
      if (
        worker.state === 'installed' ||
        worker.state === 'activated' ||
        worker.state === 'redundant'
      ) {
        window.clearTimeout(timer);
        worker.removeEventListener('statechange', onStateChange);
        resolve();
      }
    };

    worker.addEventListener('statechange', onStateChange);
  });
}

export function createUpdateController(): UpdateController {
  const installedVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
  const versionUrl = `${import.meta.env.BASE_URL}version.json`;

  clearStaleDismissedUpdateVersion(window.localStorage, installedVersion);

  let status: UpdateStatus = 'checking';
  let availableVersion: string | null = null;
  let availableNotes: string[] = [];
  let autoPromptEligible = false;
  let registration: ServiceWorkerRegistration | undefined;
  let swUpdateReady = false;
  let lastCheckAt = 0;
  let checkInFlight: Promise<void> | null = null;
  let activeCheckSource: UpdateCheckSource | null = null;
  const listeners = new Set<(state: UpdateViewState) => void>();

  const getState = (): UpdateViewState => ({
    installedVersion,
    status,
    availableVersion,
    availableNotes,
    autoPromptEligible,
  });

  const notify = (): void => {
    const snapshot = getState();
    for (const listener of listeners) {
      listener(snapshot);
    }
  };

  const fetchRemoteVersion = async (): Promise<VersionPayload | null> => {
    try {
      const response = await fetch(versionUrl, { cache: 'no-store' });
      if (!response.ok) return null;
      const data: unknown = await response.json();
      return parseVersionPayload(data);
    } catch {
      return null;
    }
  };

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      swUpdateReady = true;
      const eligible = activeCheckSource !== 'hourly' && activeCheckSource !== 'manual';
      void fetchRemoteVersion().then((remote) => {
        availableVersion = remote?.version ?? availableVersion;
        availableNotes = remote?.notes ?? availableNotes;
        status = 'available';
        autoPromptEligible = eligible;
        notify();
      });
    },
    onRegisteredSW(_swUrl, reg) {
      registration = reg;
      if (reg?.waiting) {
        swUpdateReady = true;
      }
      void checkForUpdates(true, 'startup');
    },
    onRegisterError() {
      // Service worker unavailable; version check still runs
    },
  });

  const runCheck = async (source: UpdateCheckSource): Promise<void> => {
    const eligibleForSource = source === 'startup' || source === 'visibility';
    status = 'checking';
    autoPromptEligible = false;
    notify();

    if (!navigator.onLine) {
      status = swUpdateReady ? 'available' : 'offline';
      autoPromptEligible = swUpdateReady ? eligibleForSource : false;
      notify();
      return;
    }

    const remote = await fetchRemoteVersion();
    lastCheckAt = Date.now();

    if (!remote) {
      status = swUpdateReady ? 'available' : 'offline';
      autoPromptEligible = swUpdateReady ? eligibleForSource : false;
      notify();
      return;
    }

    if (registration) {
      try {
        await registration.update();
      } catch {
        // Ignore transient update() failure; keep checking waiting state
      }

      if (registration.installing) {
        await waitForWorkerInstalled(registration.installing);
      }

      if (registration.waiting) {
        swUpdateReady = true;
      }
    }

    if (swUpdateReady || registration?.waiting) {
      swUpdateReady = true;
      availableVersion = remote.version;
      availableNotes = remote.notes;
      status = 'available';
      autoPromptEligible = eligibleForSource;
      notify();
      return;
    }

    availableVersion = null;
    availableNotes = [];
    status = 'up-to-date';
    autoPromptEligible = false;
    notify();
  };

  const checkForUpdates = async (
    force = false,
    source: UpdateCheckSource = 'manual',
  ): Promise<void> => {
    if (!force && lastCheckAt > 0 && Date.now() - lastCheckAt < FOCUS_THROTTLE_MS) {
      return;
    }
    if (checkInFlight) {
      return checkInFlight;
    }
    activeCheckSource = source;
    checkInFlight = runCheck(source).finally(() => {
      checkInFlight = null;
      activeCheckSource = null;
    });
    return checkInFlight;
  };

  const applyUpdate = async (saveBeforeReload: () => void): Promise<void> => {
    saveBeforeReload();
    try {
      window.localStorage.setItem(UPDATED_FROM_KEY, installedVersion);
    } catch {
      // Ignore storage error
    }
    await updateSW(true);
  };

  const consumeJustUpdatedVersion = (): string | null => {
    try {
      const previous = window.localStorage.getItem(UPDATED_FROM_KEY);
      if (previous === null) return null;
      window.localStorage.removeItem(UPDATED_FROM_KEY);
      if (previous !== installedVersion) {
        return installedVersion;
      }
    } catch {
      // Ignore storage error
    }
    return null;
  };

  const subscribe = (listener: (state: UpdateViewState) => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  // Visibility return check (throttled to at most once every 10 minutes)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void checkForUpdates(false, 'visibility');
    }
  });

  // Hourly automatic update check
  window.setInterval(() => {
    void checkForUpdates(true, 'hourly');
  }, HOURLY_CHECK_MS);

  // Initial check fallback
  window.setTimeout(() => {
    if (lastCheckAt === 0 && !checkInFlight) {
      void checkForUpdates(true, 'startup');
    }
  }, 1200);

  return {
    getState,
    checkForUpdates,
    applyUpdate,
    consumeJustUpdatedVersion,
    subscribe,
  };
}
