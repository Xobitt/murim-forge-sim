import { CURRENT_SCHEMA_VERSION, SAVE_KEY } from '../../core/engine';
import {
  exportSaveCode,
  exportSaveJson,
  loadAndMigrateFromStorage,
  parseAndValidateImport,
} from '../../core/saveMigration';
import type { GameState } from '../../core/types';
import type { ISaveService } from '../types';

export const localSaveService: ISaveService = {
  load() {
    return loadAndMigrateFromStorage();
  },
  save(state: GameState): number {
    const now = Date.now();
    try {
      const payload: GameState = {
        ...state,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        savedAt: now,
        lastSavedAt: now,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
    return now;
  },
  exportJson(state: GameState): string {
    return exportSaveJson(state);
  },
  exportCode(state: GameState): string {
    return exportSaveCode(state);
  },
  parseImport(rawInput: string) {
    return parseAndValidateImport(rawInput);
  },
  syncTimestamp(state: GameState): number {
    return state.savedAt || state.lastSavedAt || Date.now();
  },
  clear(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
  },
};
