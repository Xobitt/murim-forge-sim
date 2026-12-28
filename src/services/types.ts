import type {
  AuctionListing,
  BillingProductDef,
  CraftedItem,
  GameState,
  JadeShopItemDef,
  LeaderboardEntry,
  OfflineReward,
  SaveImportPreview,
  VipTierInfo,
  WorldBossState,
  WorldFeedItem,
} from '../core/types';

export type AppMode = 'offline' | 'online';

export type ImportResult =
  | { ok: true; state: GameState; preview: SaveImportPreview }
  | { ok: false; error: string };

export interface ISaveService {
  load(): { state: GameState; offlineReward: OfflineReward | null; migratedFromV1: boolean };
  save(state: GameState): number;
  exportJson(state: GameState): string;
  exportCode(state: GameState): string;
  parseImport(rawInput: string): ImportResult;
  syncTimestamp(state: GameState): number;
  clear(): void;
}

export interface ILeaderboardService {
  getTopRankings(state: GameState, playerTeamCp: number): LeaderboardEntry[];
  submitPlayerScore(state: GameState, playerTeamCp: number): LeaderboardEntry;
  getRankBonusLabel(rank: number): string;
}

export interface IAuctionService {
  getListings(state: GameState): AuctionListing[];
  createListing(item: CraftedItem, startPrice: number, now?: number): AuctionListing;
  tickListings(listings: AuctionListing[], now?: number): {
    listings: AuctionListing[];
    newBids: { listingId: string; itemName: string; bidder: string; amount: number }[];
    newlySettled: AuctionListing[];
  };
  placeBid(listing: AuctionListing, amount: number, bidder: string): AuctionListing;
  claimSold(state: GameState, listingId: string): {
    goldGained: number;
    itemName: string;
    winner: string;
  } | null;
}

export interface IWorldFeedService {
  subscribeFeed(listener: (items: WorldFeedItem[]) => void): () => void;
  broadcastEvent(item: Omit<WorldFeedItem, 'id' | 'at'>): void;
  getRecentFeed(): WorldFeedItem[];
  startSimulatedTicker(): void;
  stopSimulatedTicker(): void;
}

export interface IWorldBossService {
  getBossState(state: GameState): WorldBossState;
  tickBoss(boss: WorldBossState, now?: number, scaleCp?: number): WorldBossState;
  submitDamage(
    boss: WorldBossState,
    playerName: string,
    damage: number,
  ): { boss: WorldBossState; killed: boolean };
  getPlayerRank(boss: WorldBossState, playerName: string): number;
  getTierReward(rank: number, cycleId?: number): {
    label: string;
    gold: number;
    stones: number;
    demonCores: number;
    phoenix: number;
    stabilizer: number;
    starSeal: number;
  };
}

export interface IBillingService {
  getCatalog(): BillingProductDef[];
  getJadeShopCatalog(): JadeShopItemDef[];
  canPurchaseToday(state: GameState, productId: string, todayKey?: string): boolean;
  getDailyResetCountdown(nowMs?: number): { remainingSec: number; label: string };
  getVipInfo(vipPoints: number): VipTierInfo;
  purchaseProduct(
    state: GameState,
    productId: string,
    todayKey?: string,
    nowMs?: number,
  ):
    | { ok: false; error: string }
    | { ok: true; state: GameState; product: BillingProductDef; jadeGained: number; doubled: boolean };
  buyJadeShopItem(
    state: GameState,
    itemId: string,
    options?: { chosenHeroId?: string; todayKey?: string; nowMs?: number },
  ):
    | { ok: false; error: string }
    | { ok: true; state: GameState; item: JadeShopItemDef };
  grantMonthlyPassDailyMailIfDue(
    state: GameState,
    todayKey?: string,
    nowMs?: number,
  ): { state: GameState; granted: boolean };
}

export interface ServiceRegistry {
  mode: AppMode;
  save: ISaveService;
  leaderboard: ILeaderboardService;
  auction: IAuctionService;
  worldFeed: IWorldFeedService;
  worldBoss: IWorldBossService;
  billing: IBillingService;
}
