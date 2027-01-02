import { UPDATE_PROMPT_DISMISSED_KEY, type StorageLike } from '../storage/save';
import type { UpdateViewState } from '../ui/dialogs';

export const PENDING_UPDATE_VERSION_KEY = '__pending__';

export function getUpdatePromptVersionKey(availableVersion: string | null): string {
  return availableVersion?.trim() || PENDING_UPDATE_VERSION_KEY;
}

export function shouldShowUpdatePrompt(
  state: Pick<UpdateViewState, 'status' | 'availableVersion' | 'autoPromptEligible'>,
  dismissedVersion: string | null,
  sessionDismissedVersions?: ReadonlySet<string>,
): boolean {
  if (state.status !== 'available' || !state.autoPromptEligible) {
    return false;
  }
  const versionKey = getUpdatePromptVersionKey(state.availableVersion);
  if (dismissedVersion !== null && dismissedVersion.trim() === versionKey) {
    return false;
  }
  if (sessionDismissedVersions?.has(versionKey)) {
    return false;
  }
  return true;
}

export function readDismissedUpdateVersion(storage: Pick<StorageLike, 'getItem'>): string | null {
  try {
    const raw = storage.getItem(UPDATE_PROMPT_DISMISSED_KEY);
    if (raw === null) return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function writeDismissedUpdateVersion(
  storage: Pick<StorageLike, 'setItem'>,
  versionKey: string,
): void {
  const normalized = versionKey.trim() || PENDING_UPDATE_VERSION_KEY;
  try {
    storage.setItem(UPDATE_PROMPT_DISMISSED_KEY, normalized);
  } catch {
    // Ignore storage quota / access errors
  }
}

export function clearStaleDismissedUpdateVersion(
  storage: Pick<StorageLike, 'getItem' | 'removeItem'>,
  installedVersion: string,
): void {
  const normalizedInstalled = installedVersion.trim();
  if (!normalizedInstalled) return;
  try {
    const stored = storage.getItem(UPDATE_PROMPT_DISMISSED_KEY);
    if (stored !== null && stored.trim() === normalizedInstalled) {
      storage.removeItem(UPDATE_PROMPT_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}
