import type { InstallViewState } from '../ui/dialogs';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface InstallController {
  getState(): InstallViewState;
  triggerInstall(): Promise<void>;
  subscribe(listener: (state: InstallViewState) => void): () => void;
}

function detectStandalone(): boolean {
  const mediaStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mediaStandalone || iosStandalone;
}

export function createInstallController(): InstallController {
  let isStandalone = detectStandalone();
  let deferredPrompt: BeforeInstallPromptEvent | null = null;
  const listeners = new Set<(state: InstallViewState) => void>();

  const getState = (): InstallViewState => ({
    isStandalone,
    canPromptInstall: !isStandalone && deferredPrompt !== null,
  });

  const notify = (): void => {
    const state = getState();
    for (const listener of listeners) {
      listener(state);
    }
  };

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    isStandalone = true;
    notify();
  });

  const displayModeQuery = window.matchMedia?.('(display-mode: standalone)');
  displayModeQuery?.addEventListener('change', (event) => {
    isStandalone = event.matches;
    if (isStandalone) {
      deferredPrompt = null;
    }
    notify();
  });

  const triggerInstall = async (): Promise<void> => {
    if (!deferredPrompt) return;
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    notify();
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } catch {
      // Prompt dismissal or browser error is non-fatal
    }
  };

  const subscribe = (listener: (state: InstallViewState) => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return { getState, triggerInstall, subscribe };
}
