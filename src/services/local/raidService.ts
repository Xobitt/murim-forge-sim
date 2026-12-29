import {
  DAILY_RAID_ROOMS,
  WEEKLY_RAID_MILESTONES,
  getDailyRaidTiers,
  getWeeklyRaidPhases,
} from '../../core/engine';
import type { IRaidService } from '../types';

export const localRaidService: IRaidService = {
  getDailyRooms() {
    return DAILY_RAID_ROOMS;
  },
  getDailyTiers(roomId) {
    return getDailyRaidTiers(roomId);
  },
  getWeeklyPhases(rosterCp) {
    return getWeeklyRaidPhases(rosterCp);
  },
  getWeeklyMilestones() {
    return WEEKLY_RAID_MILESTONES;
  },
};
