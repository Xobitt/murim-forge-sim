import { localArenaService } from './local/arenaService';
import { localAuctionService } from './local/auctionService';
import { localBillingService } from './local/billingService';
import { localLeaderboardService } from './local/leaderboardService';
import { localRaidService } from './local/raidService';
import { localSaveService } from './local/saveService';
import { localSectService } from './local/sectService';
import { localTimeService } from './local/timeService';
import { localWorldBossService } from './local/worldBossService';
import { localWorldFeedService } from './local/worldFeedService';
import type { AppMode, ServiceRegistry } from './types';

/**
 * Switch to 'online' once remote Firebase/Supabase/Play Billing providers in `src/services/remote/`
 * are implemented. Zero changes needed in UI components or game engine.
 */
export const APP_MODE: AppMode = 'offline';

export const services: ServiceRegistry = {
  mode: APP_MODE,
  time: localTimeService,
  save: localSaveService,
  leaderboard: localLeaderboardService,
  auction: localAuctionService,
  worldFeed: localWorldFeedService,
  worldBoss: localWorldBossService,
  billing: localBillingService,
  arena: localArenaService,
  raid: localRaidService,
  sect: localSectService,
};
