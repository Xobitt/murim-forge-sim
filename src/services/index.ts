import { localAuctionService } from './local/auctionService';
import { localLeaderboardService } from './local/leaderboardService';
import { localSaveService } from './local/saveService';
import { localWorldBossService } from './local/worldBossService';
import { localWorldFeedService } from './local/worldFeedService';
import type { AppMode, ServiceRegistry } from './types';

/**
 * Switch to 'online' once remote Firebase/Supabase providers in `src/services/remote/`
 * are implemented. Zero changes needed in UI components or game engine.
 */
export const APP_MODE: AppMode = 'offline';

export const services: ServiceRegistry = {
  mode: APP_MODE,
  save: localSaveService,
  leaderboard: localLeaderboardService,
  auction: localAuctionService,
  worldFeed: localWorldFeedService,
  worldBoss: localWorldBossService,
};
