import {
  PRESET_SECTS,
  generateDeterministicSectMembersPure,
  getTodayKey,
  getWeekKey,
  syncSectDailyProgressPure,
} from '../../core/engine';
import type { GameState, PresetSectDef, SectMemberEntry } from '../../core/types';
import type { ISectService } from '../types';

/** Offline-First Sect Service using deterministic NPC clanmates — ready to swap to online v4.0 backend! */
export const localSectService: ISectService = {
  getPresetSects(): PresetSectDef[] {
    return PRESET_SECTS;
  },

  getMembers(state: GameState, playerCp: number, dailyKey = getTodayKey()): SectMemberEntry[] {
    if (!state.sect?.joined || !state.sect.sectId) return [];
    const { members } = generateDeterministicSectMembersPure(
      state.sect.sectId,
      state.workshopName,
      playerCp,
      dailyKey,
      (state.sect.dailyDonateGoldCount ?? 0) * 40 + (state.sect.dailyDonateEssenceCount ?? 0) * 80,
      state.sect.boss?.playerDamage ?? 0,
    );
    return members;
  },

  syncDailyState(state: GameState, playerCp: number, dailyKey = getTodayKey(), weeklyKey = getWeekKey()): GameState {
    return syncSectDailyProgressPure(state, playerCp, dailyKey, weeklyKey);
  },
};
