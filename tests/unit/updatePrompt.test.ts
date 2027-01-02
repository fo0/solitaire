import { describe, expect, it } from 'vitest';
import {
  clearStaleDismissedUpdateVersion,
  getUpdatePromptVersionKey,
  PENDING_UPDATE_VERSION_KEY,
  readDismissedUpdateVersion,
  shouldShowUpdatePrompt,
  writeDismissedUpdateVersion,
} from '../../src/pwa/updatePrompt';
import { UPDATE_PROMPT_DISMISSED_KEY, type StorageLike } from '../../src/storage/save';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  key(index: number): string | null {
    const keys = Array.from(this.map.keys());
    return keys[index] ?? null;
  }
}

describe('updatePrompt helpers', () => {
  it('normalizes version keys and falls back to __pending__', () => {
    expect(getUpdatePromptVersionKey('1.4.0')).toBe('1.4.0');
    expect(getUpdatePromptVersionKey('  1.4.1  ')).toBe('1.4.1');
    expect(getUpdatePromptVersionKey(null)).toBe(PENDING_UPDATE_VERSION_KEY);
    expect(getUpdatePromptVersionKey('')).toBe(PENDING_UPDATE_VERSION_KEY);
    expect(getUpdatePromptVersionKey('   ')).toBe(PENDING_UPDATE_VERSION_KEY);
  });

  it('shows update prompt once for startup/visibility when available and not dismissed', () => {
    expect(
      shouldShowUpdatePrompt(
        { status: 'available', availableVersion: '1.4.0', autoPromptEligible: true },
        null,
      ),
    ).toBe(true);
  });

  it('suppresses update prompt when not eligible (hourly/manual) or status is not available', () => {
    expect(
      shouldShowUpdatePrompt(
        { status: 'available', availableVersion: '1.4.0', autoPromptEligible: false },
        null,
      ),
    ).toBe(false);

    for (const status of ['checking', 'up-to-date', 'offline'] as const) {
      expect(
        shouldShowUpdatePrompt(
          { status, availableVersion: '1.4.0', autoPromptEligible: true },
          null,
        ),
      ).toBe(false);
    }
  });

  it('suppresses update prompt when version is dismissed in storage or session set, but shows newer version', () => {
    const state = {
      status: 'available' as const,
      availableVersion: '1.4.0',
      autoPromptEligible: true,
    };

    expect(shouldShowUpdatePrompt(state, '1.4.0')).toBe(false);
    expect(shouldShowUpdatePrompt(state, ' 1.4.0 ')).toBe(false);
    expect(shouldShowUpdatePrompt(state, null, new Set(['1.4.0']))).toBe(false);

    // Newer version shows again
    const newerState = {
      status: 'available' as const,
      availableVersion: '1.5.0',
      autoPromptEligible: true,
    };
    expect(shouldShowUpdatePrompt(newerState, '1.4.0', new Set(['1.4.0']))).toBe(true);
  });

  it('handles __pending__ fallback version key consistently', () => {
    const pendingState = {
      status: 'available' as const,
      availableVersion: null,
      autoPromptEligible: true,
    };

    expect(shouldShowUpdatePrompt(pendingState, null)).toBe(true);
    expect(shouldShowUpdatePrompt(pendingState, PENDING_UPDATE_VERSION_KEY)).toBe(false);
    expect(
      shouldShowUpdatePrompt(pendingState, null, new Set([PENDING_UPDATE_VERSION_KEY])),
    ).toBe(false);

    // Concrete version shows even if __pending__ was previously dismissed
    expect(
      shouldShowUpdatePrompt(
        { status: 'available', availableVersion: '1.4.0', autoPromptEligible: true },
        PENDING_UPDATE_VERSION_KEY,
      ),
    ).toBe(true);
  });

  it('reads, writes, and clears stale dismissed version in storage', () => {
    const storage = new MemoryStorage();

    expect(readDismissedUpdateVersion(storage)).toBeNull();

    writeDismissedUpdateVersion(storage, ' 1.4.0 ');
    expect(storage.getItem(UPDATE_PROMPT_DISMISSED_KEY)).toBe('1.4.0');
    expect(readDismissedUpdateVersion(storage)).toBe('1.4.0');

    // Different installed version must NOT clear the dismissal
    clearStaleDismissedUpdateVersion(storage, '1.3.0');
    expect(readDismissedUpdateVersion(storage)).toBe('1.4.0');

    // Matching installed version clears the stale dismissal
    clearStaleDismissedUpdateVersion(storage, '1.4.0');
    expect(storage.getItem(UPDATE_PROMPT_DISMISSED_KEY)).toBeNull();
    expect(readDismissedUpdateVersion(storage)).toBeNull();

    // Writing blank string falls back to __pending__
    writeDismissedUpdateVersion(storage, '   ');
    expect(storage.getItem(UPDATE_PROMPT_DISMISSED_KEY)).toBe(PENDING_UPDATE_VERSION_KEY);
  });

  it('handles storage errors gracefully without throwing', () => {
    const brokenStorage: StorageLike = {
      length: 0,
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('quota');
      },
      removeItem() {
        throw new Error('denied');
      },
      key() {
        return null;
      },
    };

    expect(readDismissedUpdateVersion(brokenStorage)).toBeNull();
    expect(() => writeDismissedUpdateVersion(brokenStorage, '1.4.0')).not.toThrow();
    expect(() => clearStaleDismissedUpdateVersion(brokenStorage, '1.4.0')).not.toThrow();
  });
});
