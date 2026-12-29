import type {
  ArenaLeaderboardEntry,
  ArenaLeagueDef,
  ArenaOpponent,
  AuctionAssetKind,
  AuctionListing,
  BillingProductDef,
  CraftedItem,
  DailyRaidRoomDef,
  DailyRaidRoomId,
  DailyRaidTierDef,
  GameState,
  JadeShopItemDef,
  LeaderboardEntry,
  MarketAuctionListing,
  MaterialId,
  OfflineReward,
  PresetSectDef,
  RarityId,
  SaveImportPreview,
  SectMemberEntry,
  SpiritGem,
  VipTierInfo,
  WeeklyRaidMilestoneDef,
  WeeklyRaidPhaseDef,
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

export interface PlayerAuctionListingPayload {
  assetKind: AuctionAssetKind;
  title: string;
  icon: string;
  tint?: 'none' | 'jade';
  rarity: RarityId;
  item?: CraftedItem;
  gem?: SpiritGem;
  materialBundle?: { materialId: MaterialId; qty: number };
  startPrice: number;
  buyoutPrice: number;
  durationSec: 60 | 120 | 180;
}

export interface IAuctionService {
  readonly maxPlayerSlots: number;
  readonly taxRate: number;
  readonly marketRefreshMs: number;
  getListings(state: GameState): AuctionListing[];
  estimateFairValue(payload: {
    assetKind: AuctionAssetKind;
    item?: CraftedItem;
    gem?: SpiritGem;
    materialBundle?: { materialId: MaterialId; qty: number };
  }): number;
  createListing(item: CraftedItem, startPrice: number, now?: number): AuctionListing;
  createPlayerListing(payload: PlayerAuctionListingPayload, now?: number): AuctionListing;
  generateMarketListings(state: GameState, count?: number, now?: number): MarketAuctionListing[];
  tickMarketListings(
    listings: MarketAuctionListing[],
    playerName: string,
    now?: number,
  ): {
    listings: MarketAuctionListing[];
    refunds: { listingId: string; title: string; amount: number }[];
    wonByPlayer: MarketAuctionListing[];
  };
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
    opts?: { barsBroken?: number; maxEnragePhase?: number },
  ): { boss: WorldBossState; killed: boolean; isNewRecord: boolean };
  getPlayerRank(boss: WorldBossState, playerName: string): number;
  getTierReward(rank: number, cycleId?: number): {
    label: string;
    gold: number;
    stones: number;
    demonCores: number;
    phoenix: number;
    stabilizer: number;
    starSeal: number;
    skillBooks: number;
    bossMedals: number;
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

export interface ITimeService {
  getNowMs(): number;
  getDailyKey(nowMs?: number): string;
  getWeeklyKey(nowMs?: number): string;
  getMsUntilDailyReset(nowMs?: number): number;
  getMsUntilWeeklyReset(nowMs?: number): number;
}

export interface IArenaService {
  getOpponents(rating: number, playerSquadCp: number, seed: number): ArenaOpponent[];
  getLeaderboard(playerRating: number, playerName: string, playerCp: number): ArenaLeaderboardEntry[];
  resolveRankRewards(rating: number): { league: ArenaLeagueDef; dailyJade: number; dailyCoins: number };
}

export interface IRaidService {
  getDailyRooms(): DailyRaidRoomDef[];
  getDailyTiers(roomId: DailyRaidRoomId): DailyRaidTierDef[];
  getWeeklyPhases(rosterCp: number): WeeklyRaidPhaseDef[];
  getWeeklyMilestones(): WeeklyRaidMilestoneDef[];
}

export interface ISectService {
  getPresetSects(): PresetSectDef[];
  getMembers(state: GameState, playerCp: number, dailyKey?: string): SectMemberEntry[];
  syncDailyState(state: GameState, playerCp: number, dailyKey?: string, weeklyKey?: string): GameState;
}

export interface ServiceRegistry {
  mode: AppMode;
  time: ITimeService;
  save: ISaveService;
  leaderboard: ILeaderboardService;
  auction: IAuctionService;
  worldFeed: IWorldFeedService;
  worldBoss: IWorldBossService;
  billing: IBillingService;
  arena: IArenaService;
  raid: IRaidService;
  sect: ISectService;
}
