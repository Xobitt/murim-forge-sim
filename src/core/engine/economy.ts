import type {
  AchievementDef,
  BlackMarketOffer,
  BuffPotionId,
  BulkPercent,
  CraftedItem,
  Customer,
  CustomerArchetype,
  DailyKioskOfferDef,
  DailyMission,
  ExchangeShopItemDef,
  GameState,
  MaterialId,
  MissionKind,
  PotionId,
  RarityId,
  RelicBatchPullSummary,
  RelicGroupedEntry,
  RelicPullResult,
  RewardBundle,
  SafeBulkRarity,
  SectOrderDef,
  SetId,
  SpiritGem,
  TransmuteRecipeDef,
} from '../types';
import {
  ARCHETYPES,
  BLUEPRINTS,
  BLUEPRINT_MAP,
  CURRENT_SCHEMA_VERSION,
  CUSTOMER_POOL,
  EVENT_MAP,
  FORGE_PASS_MAX_LEVEL,
  HEROES,
  ITEM_ICONS,
  MARKET_EVENTS,
  MATERIAL_MAP,
  PASS_XP_REWARDS,
  POTION_MAP,
  SHOP_DAILY_SALES_TARGET,
  SLOT_LABELS,
  SLOT_ORDER,
  createDefaultAutomation,
  createDefaultAwakening,
  createDefaultHeroSkillLevels,
  createDefaultSquads,
  createWelcomeMail,
  getActiveBuffEffects,
  getActiveTitle,
  getMaxShopQueue,
  getTodayKey,
  getWeekKey,
  isTierUnlocked,
  randInt,
  uid,
} from './constants';
import { createDefaultArenaState } from './arena';
import { createDefaultRaidsState } from './raids';
import { createDefaultSquadPresets } from './squads';
import { createDailyQuests, createWeeklyQuests, incrementQuestProgressPure } from './quests';
import { GEM_KINDS, GEM_META, createGem, getItemPowerScore, getStarStatMultiplier } from './enhance';
import { createCraftedItem } from './crafting';
import { createInitialWorldBoss } from './combat';
import {
  createDefaultArtifactsState,
  createDefaultCodexState,
  createDefaultHeroMeridians,
  createDefaultHeroPillsConsumed,
  createDefaultPermanentPills,
  scanCodexRetroactive,
} from './progression';
import { createStarterInnerArts } from './innerArts';
import { ECONOMY_GUARDRAILS } from './economyConfig';
import { V36_STARTER_PACK, createDefaultGachaState } from './gacha';
import { createDefaultSectState } from './sect';
import { createDefaultSeasonalEventState } from './seasonalEvents';

export function getShopOfferPrice(item: CraftedItem, customer: Customer, state: GameState): number {
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  let price = item.baseValue * (1 + item.enhanceLevel * 0.18) * getStarStatMultiplier(item.stars ?? 0);
  price *= customer.priceMult;
  price *= 1 + (state.upgrades.rack - 1) * 0.08;
  price *= 1 + Math.min(0.35, state.reputation / 400);
  price *= 1 + (getActiveTitle(state)?.goldPct ?? 0) / 100;
  price *= getActiveBuffEffects(state).shopPriceMult;

  if (event.slotPriceMult?.[item.slot]) price *= event.slotPriceMult[item.slot]!;
  if (event.highTierMult && item.tier >= 2) price *= event.highTierMult;
  if (event.epicPriceMult && (item.rarity === 'epic' || item.rarity === 'legendary' || item.rarity === 'mythic')) {
    price *= event.epicPriceMult;
  }
  if (customer.requestedSlot === item.slot) price *= 1.15;
  if (customer.requestedSetId && customer.requestedSetId === item.setId) price *= 1.2;
  return Math.max(10, Math.round(price));
}

/** Pure shop sale transition (shared by manual Counter & Auto-Shop) */
export function applyShopSalePure(
  state: GameState,
  customerId: string,
  itemId: string,
  price: number,
  repDelta: number,
  isAuto = false,
): GameState {
  const maxQueue = getMaxShopQueue(state.upgrades.rack);
  const remaining = state.customers.filter((c) => c.id !== customerId);
  while (remaining.length < maxQueue) remaining.push(generateCustomer(state, remaining));
  const nextSales = state.salesToday + 1;
  const advanceDay = nextSales >= SHOP_DAILY_SALES_TARGET;
  const nextDay = advanceDay ? state.day + 1 : state.day;
  let next: GameState = {
    ...state,
    gold: state.gold + price,
    reputation: state.reputation + repDelta,
    day: nextDay,
    salesToday: advanceDay ? 0 : nextSales,
    eventId: advanceDay ? MARKET_EVENTS[nextDay % MARKET_EVENTS.length].id : state.eventId,
    inventory: state.inventory.filter((i) => i.id !== itemId),
    customers: remaining,
    stats: { ...state.stats, totalSold: state.stats.totalSold + 1 },
  };
  next = advanceDailyMission(next, 'sell', 1);
  next = addForgePassXp(next, isAuto ? PASS_XP_REWARDS.autoSell : PASS_XP_REWARDS.sell);
  return next;
}

/** Pure negotiation transition for Counter Surcharge / Discount / Decline */
export function applyNegotiationPure(
  state: GameState,
  customerId: string,
  action: 'surcharge' | 'discount' | 'decline',
): { state: GameState; customerLeft: boolean } {
  if (action === 'decline') {
    const rest = state.customers.filter((c) => c.id !== customerId);
    rest.push(generateCustomer(state, rest));
    return { state: { ...state, customers: rest }, customerLeft: false };
  }
  const updated = state.customers
    .map((c) => {
      if (c.id !== customerId) return c;
      return action === 'surcharge'
        ? { ...c, surcharged: true, priceMult: c.priceMult * 1.25, patience: c.patience - 35 }
        : { ...c, discounted: true, priceMult: c.priceMult * 0.85, patience: Math.min(c.maxPatience, c.patience + 20) };
    })
    .filter((c) => c.patience > 0);
  const customerLeft = updated.length < state.customers.length;
  if (customerLeft) {
    updated.push(generateCustomer(state, updated));
  }
  return {
    customerLeft,
    state: {
      ...state,
      reputation: action === 'discount' ? state.reputation + 5 : state.reputation,
      customers: updated,
    },
  };
}

/** Pure day advance respecting Rack customer queue capacity */
export function advanceDayPure(state: GameState): { state: GameState; nextEventName: string; nextEventBadge: string } {
  const nextDay = state.day + 1;
  const nextEvent = MARKET_EVENTS[nextDay % MARKET_EVENTS.length];
  const maxQueue = getMaxShopQueue(state.upgrades.rack);
  const nextCustomers: Customer[] = [];
  for (let i = 0; i < maxQueue; i++) {
    nextCustomers.push(generateCustomer({ ...state, eventId: nextEvent.id }, nextCustomers));
  }
  return {
    nextEventName: nextEvent.name,
    nextEventBadge: nextEvent.badge,
    state: {
      ...state,
      day: nextDay,
      salesToday: 0,
      eventId: nextEvent.id,
      customers: nextCustomers,
    },
  };
}

/** Pure Black Market mystery chest roll */
export function rollBlackMarketChestItem(
  state: GameState,
  rng: () => number = Math.random,
): CraftedItem {
  const bp = BLUEPRINTS[Math.floor(rng() * BLUEPRINTS.length)] ?? BLUEPRINTS[0];
  const r = rng();
  const rarity = r < 0.08 ? 'mythic' : r < 0.35 ? 'legendary' : 'epic';
  return createCraftedItem(bp, 86, state.upgrades.anvil, rarity);
}

const RARITY_ORDER_RANK: Record<RarityId, number> = {
  common: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
  mythic: 5,
};

const SECT_NAMES = [
  'Sekte Kunlun',
  'Paviliun Giok Abadi',
  'Klan Naga Hitam',
  'Benteng Besi Utara',
  'Istana Bulan Sabit',
  'Aliran Guntur Langit',
];

/** Generates 3 Murim Sect Orders scaled to unlocked tiers */
export function generateSectOrders(
  state: GameState,
  count = 3,
  rng: () => number = Math.random,
): SectOrderDef[] {
  const maxUnlockedTier = isTierUnlocked(state, 5).unlocked
    ? 5
    : isTierUnlocked(state, 4).unlocked
      ? 4
      : isTierUnlocked(state, 3).unlocked
        ? 3
        : isTierUnlocked(state, 2).unlocked
          ? 2
          : 1;

  const orders: SectOrderDef[] = [];
  const usedSlots = new Set<string>();
  const pickIdx = (len: number) => Math.min(len - 1, Math.floor(rng() * len));

  for (let i = 0; i < count; i++) {
    let slot = SLOT_ORDER[pickIdx(SLOT_ORDER.length)];
    if (usedSlots.has(slot)) {
      slot = SLOT_ORDER.find((s) => !usedSlots.has(s)) ?? slot;
    }
    usedSlots.add(slot);

    const minTier = Math.max(1, Math.min(maxUnlockedTier, i === 0 ? 1 : maxUnlockedTier - (i === 1 ? 1 : 0)));
    const minRarity: RarityId =
      i === 0 ? 'common' : i === 1 ? (minTier >= 3 ? 'rare' : 'common') : minTier >= 3 ? 'epic' : 'rare';
    const requiredQty = i === 0 ? 2 : i === 1 ? 2 : 1;
    const sectName = SECT_NAMES[(i * 2 + pickIdx(2)) % SECT_NAMES.length];
    const rarityLabel = minRarity === 'common' ? 'Semua Rarity' : `${minRarity.toUpperCase()}+`;

    const tierScale = 1 + (minTier - 1) * 0.65;
    const rarScale = RARITY_ORDER_RANK[minRarity] * 0.55;
    const rewardGold = Math.round((260 + requiredQty * 140) * tierScale * rarScale);
    const rewardRep = Math.round((8 + minTier * 4) * requiredQty);
    const rewardSkillBooks = minTier >= 3 || minRarity === 'epic' ? 2 : 1;
    const rewardAbyssCoins = 8 + minTier * 5;
    const rewardTransferScrolls = i === 2 || minRarity === 'epic' ? 1 : 0;

    orders.push({
      id: `ord_${Date.now().toString(36)}_${i}_${Math.floor(rng() * 1e5)}`,
      sectName,
      title: `${requiredQty}× ${SLOT_LABELS[slot]} T${minTier}+ (${rarityLabel})`,
      slot,
      minTier,
      minRarity,
      requiredQty,
      rewardGold,
      rewardRep,
      rewardSkillBooks,
      rewardAbyssCoins,
      rewardTransferScrolls,
      completed: false,
    });
  }
  return orders;
}

/** Finds safe (+0, unlocked, unequipped) items matching a Sect Order, sorted lowest CP first */
export function findMatchingSectOrderItems(inventory: CraftedItem[], order: SectOrderDef): CraftedItem[] {
  const minRarRank = RARITY_ORDER_RANK[order.minRarity] ?? 1;
  return inventory
    .filter(
      (it) =>
        !it.locked &&
        !it.equippedBy &&
        (it.enhanceLevel ?? 0) === 0 &&
        it.slot === order.slot &&
        it.tier >= order.minTier &&
        (RARITY_ORDER_RANK[it.rarity] ?? 1) >= minRarRank,
    )
    .sort((a, b) => getItemPowerScore(a) - getItemPowerScore(b));
}

export function fulfillSectOrderPure(
  state: GameState,
  orderId: string,
): { ok: false; error: string } | { ok: true; state: GameState; order: SectOrderDef } {
  const order = (state.sectOrders ?? []).find((o) => o.id === orderId && !o.completed);
  if (!order) return { ok: false, error: 'Kontrak Sekte tidak ditemukan atau sudah selesai.' };

  const matches = findMatchingSectOrderItems(state.inventory, order);
  if (matches.length < order.requiredQty) {
    return {
      ok: false,
      error: `Butuh ${order.requiredQty}× item bebas (+0) sesuai syarat (tersedia ${matches.length}).`,
    };
  }

  const consumeIds = new Set(matches.slice(0, order.requiredQty).map((m) => m.id));
  let next: GameState = {
    ...state,
    gold: state.gold + order.rewardGold,
    reputation: state.reputation + order.rewardRep,
    skillBooks: (state.skillBooks ?? 0) + order.rewardSkillBooks,
    abyssCoins: (state.abyssCoins ?? 0) + order.rewardAbyssCoins,
    transferScrolls: (state.transferScrolls ?? 0) + order.rewardTransferScrolls,
    inventory: state.inventory.filter((it) => !consumeIds.has(it.id)),
    sectOrders: state.sectOrders.map((o) => (o.id === orderId ? { ...o, completed: true } : o)),
    stats: { ...state.stats, totalSold: state.stats.totalSold + order.requiredQty },
  };
  next = advanceDailyMission(next, 'sell', order.requiredQty);
  next = addForgePassXp(next, PASS_XP_REWARDS.sell * 2);
  return { ok: true, state: next, order };
}

export function refreshSectOrdersPure(
  state: GameState,
  costGold = 120,
  rng: () => number = Math.random,
): { ok: false; error: string } | { ok: true; state: GameState } {
  const allCompleted = (state.sectOrders ?? []).length > 0 && state.sectOrders.every((o) => o.completed);
  const fee = allCompleted ? 0 : costGold;
  if (state.gold < fee) {
    return { ok: false, error: `Butuh ${fee.toLocaleString('id-ID')}g untuk menyegarkan Kontrak Sekte.` };
  }
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - fee,
      sectOrders: generateSectOrders(state, 3, rng),
    },
  };
}

/**
 * Safe Bulk Fast-Sell from Display Rack (ONLY unequipped, unlocked, +0, ★0 items up to maxRarity).
 * Sorts lowest-CP first before taking `percent%` so best rolls remain safe when selling 25%/50%/75%.
 */
export function bulkSellFreeItemsPure(
  state: GameState,
  maxRarity: SafeBulkRarity,
  percent: BulkPercent = 100,
): { ok: false; error: string } | { ok: true; state: GameState; count: number; totalGold: number; repGain: number } {
  const maxRank = RARITY_ORDER_RANK[maxRarity];
  const candidates = state.inventory.filter(
    (it) =>
      !it.locked &&
      !it.equippedBy &&
      (it.enhanceLevel ?? 0) === 0 &&
      (it.stars ?? 0) === 0 &&
      it.rarity !== 'mythic' &&
      RARITY_ORDER_RANK[it.rarity] <= maxRank,
  );
  if (candidates.length === 0) {
    return { ok: false, error: `Tidak ada item bebas (+0 ★0) dengan rarity ≤ ${maxRarity.toUpperCase()}.` };
  }
  candidates.sort((a, b) => getItemPowerScore(a) - getItemPowerScore(b));
  const takeCount = percent >= 100 ? candidates.length : Math.max(1, Math.floor(candidates.length * (percent / 100)));
  const targets = candidates.slice(0, takeCount);

  const rackMult = 1 + (state.upgrades.rack - 1) * 0.08;
  const repMult = 1 + Math.min(0.35, state.reputation / 400);
  const titleMult = 1 + (getActiveTitle(state)?.goldPct ?? 0) / 100;
  const buffMult = getActiveBuffEffects(state).shopPriceMult;

  let totalGold = 0;
  for (let i = 0; i < targets.length; i++) {
    const it = targets[i];
    totalGold += Math.max(
      10,
      Math.round(it.baseValue * getStarStatMultiplier(it.stars ?? 0) * rackMult * repMult * titleMult * buffMult),
    );
  }

  const sellIds = new Set(targets.map((t) => t.id));
  const repGain = Math.min(40, targets.length * 2);
  let next: GameState = {
    ...state,
    gold: state.gold + totalGold,
    reputation: state.reputation + repGain,
    inventory: state.inventory.filter((it) => !sellIds.has(it.id)),
    stats: { ...state.stats, totalSold: state.stats.totalSold + targets.length },
  };
  next = advanceDailyMission(next, 'sell', targets.length);
  next = addForgePassXp(next, Math.min(180, targets.length * PASS_XP_REWARDS.autoSell));
  return { ok: true, state: next, count: targets.length, totalGold, repGain };
}

/**
 * Pure High-Throughput Auto-Shop Batch (v3.5.2):
 * Sells up to `maxItemsPerTick` (default 25) safe (+0 ★0, unlocked, unequipped, <= autoShopMaxRarity, never Mythic)
 * items in 1 atomic state transition, lowest CP first, respecting negotiation strategy, merchant_elixir, and quests!
 */
export function runAutoShopBatchPure(
  state: GameState,
  maxItemsPerTick = 25,
): { state: GameState; soldCount: number; totalGold: number; repGain: number } {
  if (!state.automation.autoShop || state.customers.length === 0) {
    return { state, soldCount: 0, totalGold: 0, repGain: 0 };
  }
  const maxRank = RARITY_ORDER_RANK[state.automation.autoShopMaxRarity] ?? 2;
  const sellable = state.inventory.filter(
    (i) =>
      !i.locked &&
      !i.equippedBy &&
      (i.enhanceLevel ?? 0) === 0 &&
      (i.stars ?? 0) === 0 &&
      i.rarity !== 'mythic' &&
      (RARITY_ORDER_RANK[i.rarity] ?? 9) <= maxRank,
  );
  if (sellable.length === 0) {
    return { state, soldCount: 0, totalGold: 0, repGain: 0 };
  }

  // Lowest CP first so top rolls survive if the player toggles Auto-Shop off mid-way
  sellable.sort((a, b) => getItemPowerScore(a) - getItemPowerScore(b));
  const batch = sellable.slice(0, Math.max(1, Math.floor(maxItemsPerTick)));

  let totalGold = 0;
  let totalRep = 0;
  const maxQueue = getMaxShopQueue(state.upgrades.rack);
  const queue = [...state.customers];

  for (let i = 0; i < batch.length; i++) {
    const item = batch[i];
    const customer = queue[i % queue.length] ?? state.customers[0];
    let priceMult = 1;
    let repGain = item.slot === customer.requestedSlot ? 6 : 2;
    if (state.automation.autoShopStrategy === 'safe_surcharge' && !customer.surcharged && customer.patience >= 60) {
      priceMult = 1.25;
    } else if (state.automation.autoShopStrategy === 'reputation') {
      priceMult = 0.85;
      repGain += 5;
    }
    totalGold += Math.round(getShopOfferPrice(item, customer, state) * priceMult);
    totalRep += repGain;
  }

  const sellIds = new Set(batch.map((b) => b.id));
  const soldCount = batch.length;
  const totalSales = state.salesToday + soldCount;
  const daysAdvanced = Math.floor(totalSales / SHOP_DAILY_SALES_TARGET);
  const nextDay = state.day + daysAdvanced;
  const nextSalesToday = totalSales % SHOP_DAILY_SALES_TARGET;
  const nextEventId = daysAdvanced > 0 ? MARKET_EVENTS[nextDay % MARKET_EVENTS.length].id : state.eventId;

  // Refresh front customer cleanly so queue feels alive without allocating 25 throwaway customers
  const refreshedCustomers = state.customers.slice(1);
  while (refreshedCustomers.length < maxQueue) {
    refreshedCustomers.push(generateCustomer({ ...state, day: nextDay, eventId: nextEventId }, refreshedCustomers));
  }

  let next: GameState = {
    ...state,
    gold: state.gold + totalGold,
    reputation: state.reputation + totalRep,
    day: nextDay,
    salesToday: nextSalesToday,
    eventId: nextEventId,
    inventory: state.inventory.filter((it) => !sellIds.has(it.id)),
    customers: refreshedCustomers,
    stats: { ...state.stats, totalSold: state.stats.totalSold + soldCount },
  };
  next = advanceDailyMission(next, 'sell', soldCount);
  next = addForgePassXp(next, Math.min(200, soldCount * PASS_XP_REWARDS.autoSell));
  return { state: next, soldCount, totalGold, repGain: totalRep };
}

/** Daily Kiosk Discounted Catalog (resets 00:00 via dailyKioskDate) — 100% verified .webp paths */
export const DAILY_KIOSK_OFFERS: DailyKioskOfferDef[] = [
  {
    id: 'dk_stones_10',
    label: '10× Batu Penguatan',
    desc: 'Paket diskon harian untuk tempa +15 hingga +90.',
    icon: '/assets/icons/mat_enhance_stone.webp',
    discountPct: 40,
    origPrice: 450,
    price: 270,
    dailyLimit: 3,
    kind: 'material',
    materialId: 'enhance_stone',
    qty: 10,
    badge: '-40%',
  },
  {
    id: 'dk_transfer_scroll',
    label: '1× Gulungan Pewarisan',
    desc: 'Transfer level enhance gratis tanpa biaya Gold/Batu+.',
    icon: ITEM_ICONS.transfer_scroll,
    discountPct: 50,
    origPrice: 1200,
    price: 600,
    dailyLimit: 2,
    kind: 'transfer_scroll',
    qty: 1,
    badge: '-50%',
  },
  {
    id: 'dk_skill_books_3',
    label: '3× Kitab Jurus Murim',
    desc: 'Tingkatkan level Jurus S1–S3 Hero lebih cepat.',
    icon: ITEM_ICONS.skill_book,
    discountPct: 35,
    origPrice: 1100,
    price: 715,
    dailyLimit: 2,
    kind: 'skill_book',
    qty: 3,
    badge: '-35%',
  },
  {
    id: 'dk_reforge_3',
    label: '3× Reforge Essence',
    desc: 'Bahan Gacha Potensi B–SSS di Meja Reforge.',
    icon: '/assets/icons/mat_jade_crystal.webp',
    discountPct: 40,
    origPrice: 840,
    price: 505,
    dailyLimit: 2,
    kind: 'reforge',
    qty: 3,
    badge: '-40%',
  },
  {
    id: 'dk_stabilizer_2',
    label: '2× Batu Stabilizer',
    desc: '+20% peluang sukses penguatan tingkat tinggi.',
    icon: ITEM_ICONS.stabilizer,
    discountPct: 35,
    origPrice: 720,
    price: 470,
    dailyLimit: 2,
    kind: 'stabilizer',
    qty: 2,
    badge: '-35%',
  },
  {
    id: 'dk_demon_core_4',
    label: '4× Inti Iblis Merah',
    desc: 'Material inti set Crimson Asura (T3).',
    icon: '/assets/icons/mat_demon_core.webp',
    discountPct: 30,
    origPrice: 840,
    price: 590,
    dailyLimit: 2,
    kind: 'material',
    materialId: 'demon_core',
    qty: 4,
    badge: '-30%',
  },
  {
    id: 'dk_phoenix_3',
    label: '3× Batangan Bara Phoenix',
    desc: 'Ingot langka untuk senjata & zirah T3–T5.',
    icon: '/assets/icons/mat_phoenix_ingot.webp',
    discountPct: 30,
    origPrice: 1020,
    price: 715,
    dailyLimit: 2,
    kind: 'material',
    materialId: 'phoenix_ingot',
    qty: 3,
    badge: '-30%',
  },
  {
    id: 'dk_dragon_scale_2',
    label: '2× Sisik Naga Langit',
    desc: 'Bahan langka Set T4 (Celestial Dragon / Void Phantom).',
    icon: '/assets/icons/mat_dragon_scale.webp',
    discountPct: 30,
    origPrice: 1600,
    price: 1120,
    dailyLimit: 2,
    kind: 'material',
    materialId: 'dragon_scale',
    qty: 2,
    badge: '-30%',
  },
];

export function buyDailyKioskOfferPure(
  state: GameState,
  offerId: string,
  todayKey = getTodayKey(),
): { ok: false; error: string } | { ok: true; state: GameState; offer: DailyKioskOfferDef } {
  const offer = DAILY_KIOSK_OFFERS.find((o) => o.id === offerId);
  if (!offer) return { ok: false, error: 'Promo Kios Harian tidak ditemukan.' };
  const claims = state.dailyKioskDate === todayKey ? { ...(state.dailyKioskClaims ?? {}) } : {};
  const exchangeClaims = state.dailyKioskDate === todayKey ? { ...(state.exchangeShopClaims ?? {}) } : {};
  const bought = claims[offerId] ?? 0;
  if (bought >= offer.dailyLimit) {
    return { ok: false, error: `Batas harian tercapai (${bought}/${offer.dailyLimit}). Reset pukul 00:00.` };
  }
  if (state.gold < offer.price) {
    return { ok: false, error: `Gold tidak cukup (butuh ${offer.price.toLocaleString('id-ID')}g).` };
  }

  const nextMats = { ...state.materials };
  const nextCons = { ...state.consumables };
  let nextSkillBooks = state.skillBooks ?? 0;
  let nextScrolls = state.transferScrolls ?? 0;

  if (offer.kind === 'material' && offer.materialId) {
    nextMats[offer.materialId] = (nextMats[offer.materialId] ?? 0) + offer.qty;
  } else if (offer.kind === 'stabilizer') {
    nextCons.stabilizer = (nextCons.stabilizer ?? 0) + offer.qty;
  } else if (offer.kind === 'reforge') {
    nextCons.reforgeCrystal = (nextCons.reforgeCrystal ?? 0) + offer.qty;
  } else if (offer.kind === 'skill_book') {
    nextSkillBooks += offer.qty;
  } else if (offer.kind === 'transfer_scroll') {
    nextScrolls += offer.qty;
  }

  claims[offerId] = bought + 1;
  return {
    ok: true,
    offer,
    state: {
      ...state,
      gold: state.gold - offer.price,
      materials: nextMats,
      consumables: nextCons,
      skillBooks: nextSkillBooks,
      transferScrolls: nextScrolls,
      dailyKioskDate: todayKey,
      dailyKioskClaims: claims,
      exchangeShopClaims: exchangeClaims,
    },
  };
}

/** Exchange Shop Catalog (Abyss Coins & Boss Medals) — 100% verified .webp paths */
export const EXCHANGE_SHOP_ITEMS: ExchangeShopItemDef[] = [
  // Abyss Coins section
  {
    id: 'ex_abyss_shard_5',
    currency: 'abyssCoins',
    label: 'Peti Pilihan 5× Hero Shard',
    desc: 'Pilih langsung Hero favorit untuk mempercepat Awakening ★5.',
    icon: '/assets/heroes/hero_kael.webp',
    cost: 40,
    dailyLimit: 3,
    kind: 'hero_shard_5',
    qty: 5,
    badge: 'POPULER',
  },
  {
    id: 'ex_abyss_skill_book',
    currency: 'abyssCoins',
    label: '2× Kitab Jurus Murim',
    desc: 'Upgrade Jurus S1–S3 Hero menuju Lv.10.',
    icon: ITEM_ICONS.skill_book,
    cost: 30,
    dailyLimit: 4,
    kind: 'skill_book',
    qty: 2,
  },
  {
    id: 'ex_abyss_transfer_scroll',
    currency: 'abyssCoins',
    label: '1× Gulungan Pewarisan',
    desc: 'Wariskan level +90 antar equipment slot sama tanpa biaya.',
    icon: ITEM_ICONS.transfer_scroll,
    cost: 45,
    dailyLimit: 2,
    kind: 'transfer_scroll',
    qty: 1,
    badge: 'BARU',
  },
  {
    id: 'ex_abyss_reforge',
    currency: 'abyssCoins',
    label: '3× Reforge Essence',
    desc: 'Berburu baris potensi SS & SSS di Meja Reforge.',
    icon: '/assets/icons/mat_jade_crystal.webp',
    cost: 35,
    dailyLimit: 3,
    kind: 'reforge',
    qty: 3,
  },
  {
    id: 'ex_abyss_stones_50',
    currency: 'abyssCoins',
    label: 'Paket 50× Batu Penguatan',
    desc: 'Stok besar Batu+ untuk menembus +45 sampai +90.',
    icon: '/assets/icons/mat_enhance_stone.webp',
    cost: 60,
    dailyLimit: 2,
    kind: 'enhance_stone_50',
    qty: 50,
    badge: 'HEMAT',
  },
  // Boss Medals section
  {
    id: 'ex_boss_star_seal',
    currency: 'bossMedals',
    label: '1× Segel Pelindung Bintang',
    desc: 'Melindungi item/batu utama 100% dari kehancuran saat Ascension.',
    icon: ITEM_ICONS.star_seal,
    tintStarSeal: true,
    cost: 35,
    dailyLimit: 2,
    kind: 'star_seal',
    qty: 1,
    badge: 'MITOS',
  },
  {
    id: 'ex_boss_gem_t34',
    currency: 'bossMedals',
    label: 'Peti Batu Roh T3–T4',
    desc: 'Berisi 1 Batu Roh acak Tier 3 (65%) atau Tier 4 (35%).',
    icon: '/assets/icons/gems/gem_ruby.webp',
    cost: 30,
    dailyLimit: 3,
    kind: 'gem_chest_t34',
    qty: 1,
    badge: 'T3–T4',
  },
  {
    id: 'ex_boss_dragon_scale',
    currency: 'bossMedals',
    label: '3× Sisik Naga Langit (T4)',
    desc: 'Material tempa Set Celestial Dragon & Void Phantom.',
    icon: '/assets/icons/mat_dragon_scale.webp',
    cost: 25,
    dailyLimit: 3,
    kind: 'dragon_scale',
    qty: 3,
  },
  {
    id: 'ex_boss_celestial',
    currency: 'bossMedals',
    label: '2× Esensi Kaisar Langit (T5)',
    desc: 'Material puncak Set Primordial Sovereign (Tier 5).',
    icon: '/assets/icons/mat_celestial_essence.webp',
    cost: 40,
    dailyLimit: 2,
    kind: 'celestial_essence',
    qty: 2,
    badge: 'ENDGAME',
  },
  // Arena Coins section (Koin Arena Murim)
  {
    id: 'ex_arena_shard_5',
    currency: 'arenaCoins',
    label: 'Peti Pilihan 5× Hero Shard',
    desc: 'Pilih langsung Hero favorit untuk mempercepat Awakening ★5.',
    icon: '/assets/heroes/hero_kael.webp',
    cost: 65,
    dailyLimit: 3,
    kind: 'hero_shard_5',
    qty: 5,
    badge: 'ARENA',
  },
  {
    id: 'ex_arena_star_seal',
    currency: 'arenaCoins',
    label: '1× Segel Pelindung Bintang',
    desc: 'Melindungi item/batu utama 100% dari kehancuran saat gagal Ascension.',
    icon: ITEM_ICONS.star_seal,
    tintStarSeal: true,
    cost: 120,
    dailyLimit: 2,
    kind: 'star_seal',
    qty: 1,
    badge: 'MITOS',
  },
  {
    id: 'ex_arena_transfer_scroll',
    currency: 'arenaCoins',
    label: '1× Gulungan Pewarisan',
    desc: 'Wariskan level +90 antar equipment slot sama tanpa biaya Gold/Batu+.',
    icon: ITEM_ICONS.transfer_scroll,
    cost: 75,
    dailyLimit: 2,
    kind: 'transfer_scroll',
    qty: 1,
  },
  {
    id: 'ex_arena_skill_book',
    currency: 'arenaCoins',
    label: '3× Kitab Jurus Murim',
    desc: 'Upgrade Jurus S1–S3 Hero menuju Lv.10.',
    icon: ITEM_ICONS.skill_book,
    cost: 60,
    dailyLimit: 3,
    kind: 'skill_book',
    qty: 3,
  },
  {
    id: 'ex_arena_gem_t34',
    currency: 'arenaCoins',
    label: 'Peti Batu Roh T3–T4',
    desc: 'Berisi 1 Batu Roh acak Tier 3 (65%) atau Tier 4 (35%).',
    icon: '/assets/icons/gems/gem_sapphire.webp',
    cost: 85,
    dailyLimit: 3,
    kind: 'gem_chest_t34',
    qty: 1,
    badge: 'T3–T4',
  },
];

export function buyExchangeShopItemPure(
  state: GameState,
  itemId: string,
  opts?: { chosenHeroId?: string; todayKey?: string; rng?: () => number },
): { ok: false; error: string } | { ok: true; state: GameState; item: ExchangeShopItemDef; rewardNote: string } {
  const item = EXCHANGE_SHOP_ITEMS.find((x) => x.id === itemId);
  if (!item) return { ok: false, error: 'Item Toko Tukar tidak ditemukan.' };
  const todayKey = opts?.todayKey ?? getTodayKey();
  const rng = opts?.rng ?? Math.random;

  const kioskClaims = state.dailyKioskDate === todayKey ? { ...(state.dailyKioskClaims ?? {}) } : {};
  const claims = state.dailyKioskDate === todayKey ? { ...(state.exchangeShopClaims ?? {}) } : {};
  const bought = claims[itemId] ?? 0;
  if (bought >= item.dailyLimit) {
    return { ok: false, error: `Batas tukar harian tercapai (${bought}/${item.dailyLimit}).` };
  }

  const balance =
    item.currency === 'abyssCoins'
      ? (state.abyssCoins ?? 0)
      : item.currency === 'bossMedals'
        ? (state.bossMedals ?? 0)
        : (state.arenaCoins ?? 0);
  if (balance < item.cost) {
    const cLabel =
      item.currency === 'abyssCoins'
        ? 'Koin Abyss'
        : item.currency === 'bossMedals'
          ? 'Lencana Boss'
          : 'Koin Arena';
    return { ok: false, error: `${cLabel} tidak cukup (butuh ${item.cost}, milik ${balance}).` };
  }

  const nextMats = { ...state.materials };
  const nextCons = { ...state.consumables };
  const nextAwk = { ...state.heroAwakening };
  let nextGems = state.gems;
  let nextSkillBooks = state.skillBooks ?? 0;
  let nextScrolls = state.transferScrolls ?? 0;
  let rewardNote = item.label;

  switch (item.kind) {
    case 'hero_shard_5': {
      const hid = opts?.chosenHeroId && HEROES.some((h) => h.id === opts.chosenHeroId) ? opts.chosenHeroId : HEROES[0].id;
      const cur = nextAwk[hid] ?? { stars: 1, shards: 0 };
      nextAwk[hid] = { ...cur, shards: cur.shards + item.qty };
      const hName = HEROES.find((h) => h.id === hid)?.name ?? hid;
      rewardNote = `+${item.qty} Shard ${hName}`;
      break;
    }
    case 'skill_book':
      nextSkillBooks += item.qty;
      break;
    case 'transfer_scroll':
      nextScrolls += item.qty;
      break;
    case 'reforge':
      nextCons.reforgeCrystal = (nextCons.reforgeCrystal ?? 0) + item.qty;
      break;
    case 'enhance_stone_50':
      nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + item.qty;
      break;
    case 'star_seal':
      nextCons.starSeal = (nextCons.starSeal ?? 0) + item.qty;
      break;
    case 'gem_chest_t34': {
      const kind = GEM_KINDS[Math.min(GEM_KINDS.length - 1, Math.floor(rng() * GEM_KINDS.length))];
      const tier = rng() < 0.35 ? 4 : 3;
      const g = createGem(kind, tier, 0);
      nextGems = [g, ...nextGems];
      rewardNote = `${GEM_META[kind].name} T${tier}`;
      break;
    }
    case 'dragon_scale':
      nextMats.dragon_scale = (nextMats.dragon_scale ?? 0) + item.qty;
      break;
    case 'celestial_essence':
      nextMats.celestial_essence = (nextMats.celestial_essence ?? 0) + item.qty;
      break;
  }

  claims[itemId] = bought + 1;
  return {
    ok: true,
    item,
    rewardNote,
    state: {
      ...state,
      abyssCoins: item.currency === 'abyssCoins' ? balance - item.cost : (state.abyssCoins ?? 0),
      bossMedals: item.currency === 'bossMedals' ? balance - item.cost : (state.bossMedals ?? 0),
      arenaCoins: item.currency === 'arenaCoins' ? balance - item.cost : (state.arenaCoins ?? 0),
      materials: nextMats,
      consumables: nextCons,
      heroAwakening: nextAwk,
      gems: nextGems,
      skillBooks: nextSkillBooks,
      transferScrolls: nextScrolls,
      dailyKioskDate: todayKey,
      dailyKioskClaims: kioskClaims,
      exchangeShopClaims: claims,
    },
  };
}

/** Atomic O(1) purchase of buyable base materials (supports arbitrary count up to 99,999) */
export function buyBaseMaterialPure(
  state: GameState,
  materialId: MaterialId,
  count: number,
): { ok: false; error: string } | { ok: true; state: GameState; qty: number; totalCost: number } {
  const mat = MATERIAL_MAP[materialId];
  if (!mat) return { ok: false, error: 'Material tidak ditemukan.' };
  if (mat.buyable === false) return { ok: false, error: `${mat.name} tidak dijual bebas dengan Gold.` };
  const qty = Math.min(99_999, Math.floor(count));
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: 'Jumlah pembelian minimal 1.' };
  const totalCost = mat.buyPrice * qty;
  if (state.gold < totalCost) {
    return {
      ok: false,
      error: `Gold tidak cukup (butuh ${totalCost.toLocaleString('id-ID')}g, milik ${state.gold.toLocaleString('id-ID')}g).`,
    };
  }
  return {
    ok: true,
    qty,
    totalCost,
    state: {
      ...state,
      gold: state.gold - totalCost,
      materials: {
        ...state.materials,
        [materialId]: (state.materials[materialId] ?? 0) + qty,
      },
    },
  };
}

/** Atomic O(1) purchase of battle potions / elixirs with Gold (v3.6.1b: Stabilizer blocked from unlimited Gold buy!) */
export function buyPotionWithGoldPure(
  state: GameState,
  potionId: PotionId,
  count: number,
): { ok: false; error: string } | { ok: true; state: GameState; qty: number; totalCost: number } {
  if (potionId === 'stabilizer') {
    return {
      ok: false,
      error: 'Batu Stabilizer tidak dijual bebas dengan Gold — racik di Alkimia, Kios Harian, atau Peti Suplai.',
    };
  }
  const def = POTION_MAP[potionId];
  if (!def) return { ok: false, error: 'Ramuan tidak ditemukan.' };
  const qty = Math.min(99_999, Math.floor(count));
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: 'Jumlah pembelian minimal 1.' };
  const totalCost = def.buyPrice * qty;
  if (state.gold < totalCost) {
    return {
      ok: false,
      error: `Gold tidak cukup untuk ${qty}× ${def.shortName} (butuh ${totalCost.toLocaleString('id-ID')}g).`,
    };
  }
  const nextState: GameState = {
    ...state,
    gold: state.gold - totalCost,
    potions: { ...state.potions, [potionId]: (state.potions[potionId] ?? 0) + qty },
  };
  return { ok: true, qty, totalCost, state: nextState };
}

/** Atomic O(1) batch consumption of buff Elixirs with 24h anti-overflow stack cap (v3.6.1b) */
export function useElixirBatchPure(
  state: GameState,
  potionId: BuffPotionId,
  count: number,
  nowMs = Date.now(),
): { ok: false; error: string } | { ok: true; state: GameState; used: number; addedSec: number } {
  const def = POTION_MAP[potionId];
  if (!def || def.kind !== 'buff') return { ok: false, error: 'Elixir buff tidak valid.' };
  const owned = state.potions[potionId] ?? 0;
  const qty = Math.min(99_999, Math.floor(count));
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: 'Jumlah pemakaian minimal 1.' };
  if (owned < qty) {
    return { ok: false, error: `Stok ${def.shortName} tidak cukup (butuh ${qty}, milik ${owned}).` };
  }
  const maxUntil = nowMs + ECONOMY_GUARDRAILS.maxElixirStackHours * 3600 * 1000;
  const baseUntil = Math.max(nowMs, state.activeBuffs[potionId] ?? 0);
  const remainingRoomSec = Math.floor((maxUntil - baseUntil) / 1000);
  if (remainingRoomSec < def.durationSec) {
    return {
      ok: false,
      error: `Durasi buff ${def.shortName} sudah mencapai batas maksimal ${ECONOMY_GUARDRAILS.maxElixirStackHours} jam!`,
    };
  }
  const maxUsableByCap = Math.max(1, Math.floor(remainingRoomSec / def.durationSec));
  const used = Math.min(qty, maxUsableByCap);
  const addedSec = used * def.durationSec;
  const nextUntil = Math.min(maxUntil, baseUntil + addedSec * 1000);
  return {
    ok: true,
    used,
    addedSec,
    state: {
      ...state,
      potions: { ...state.potions, [potionId]: owned - used },
      activeBuffs: { ...state.activeBuffs, [potionId]: nextUntil },
    },
  };
}

/** Pure Batch Potion Crafting (1x / 10x / N / Max) for the Forge Alchemy Station */
export function craftPotionBatchPure(
  state: GameState,
  potionId: PotionId,
  count: number | 'max',
): { ok: false; error: string } | { ok: true; state: GameState; crafted: number } {
  const def = POTION_MAP[potionId];
  if (!def) return { ok: false, error: 'Resep ramuan tidak ditemukan.' };
  const entries = Object.entries(def.craftMaterials) as [MaterialId, number][];
  let maxPossible = Number.MAX_SAFE_INTEGER;
  for (const [mid, req] of entries) {
    if (req <= 0) continue;
    maxPossible = Math.min(maxPossible, Math.floor((state.materials[mid] ?? 0) / req));
  }
  if (!Number.isFinite(maxPossible) || maxPossible <= 0) {
    return { ok: false, error: `Bahan tidak cukup untuk meracik ${def.name}.` };
  }
  const n = count === 'max' ? maxPossible : Math.min(maxPossible, Math.max(1, Math.floor(count)));
  const nextMats = { ...state.materials };
  entries.forEach(([mid, req]) => {
    nextMats[mid] = Math.max(0, (nextMats[mid] ?? 0) - req * n);
  });
  const nextState: GameState =
    potionId === 'stabilizer'
      ? {
          ...state,
          materials: nextMats,
          consumables: { ...state.consumables, stabilizer: (state.consumables.stabilizer ?? 0) + n },
        }
      : {
          ...state,
          materials: nextMats,
          potions: { ...state.potions, [potionId]: (state.potions[potionId] ?? 0) + n },
        };
  return { ok: true, state: nextState, crafted: n };
}

/** Material Transmutation & Surplus Recycling Recipes (Upcycling T1→T5 & Stabilizer/Ore Sinks) */
export const TRANSMUTE_RECIPES: TransmuteRecipeDef[] = [
  {
    id: 'tm_t1_t2',
    group: 'upcycle',
    label: '5× Besi (T1) → 1× Giok (T2)',
    desc: 'Memurnikan tumpukan Bijih Besi menjadi Kristal Jiwa Giok Tier 2.',
    inputKind: 'material',
    inputId: 'iron_ore',
    inputQty: 5,
    goldCost: 120,
    outputKind: 'material',
    outputId: 'jade_crystal',
    outputQty: 1,
    inputIcon: '/assets/icons/mat_iron_ore.webp',
    outputIcon: '/assets/icons/mat_jade_crystal.webp',
  },
  {
    id: 'tm_t2_t3_core',
    group: 'upcycle',
    label: '5× Giok (T2) → 1× Inti Iblis (T3)',
    desc: 'Memadatkan Kristal Giok menjadi Inti Iblis Merah Tier 3.',
    inputKind: 'material',
    inputId: 'jade_crystal',
    inputQty: 5,
    goldCost: 2000,
    outputKind: 'material',
    outputId: 'demon_core',
    outputQty: 1,
    inputIcon: '/assets/icons/mat_jade_crystal.webp',
    outputIcon: '/assets/icons/mat_demon_core.webp',
  },
  {
    id: 'tm_t2_t3_phoenix',
    group: 'upcycle',
    label: '5× Giok (T2) → 1× Phoenix (T3)',
    desc: 'Menempa ulang Giok dengan bara naga menjadi Batangan Bara Phoenix.',
    inputKind: 'material',
    inputId: 'jade_crystal',
    inputQty: 5,
    goldCost: 2200,
    outputKind: 'material',
    outputId: 'phoenix_ingot',
    outputQty: 1,
    inputIcon: '/assets/icons/mat_jade_crystal.webp',
    outputIcon: '/assets/icons/mat_phoenix_ingot.webp',
  },
  {
    id: 'tm_t3_t4',
    group: 'upcycle',
    label: '4× Inti Iblis (T3) → 1× Sisik Naga (T4)',
    desc: 'Transmutasi bahan Tier 3 menjadi Sisik Naga Langit untuk Set Tier 4.',
    inputKind: 'material',
    inputId: 'demon_core',
    inputQty: 4,
    goldCost: 5000,
    outputKind: 'material',
    outputId: 'dragon_scale',
    outputQty: 1,
    inputIcon: '/assets/icons/mat_demon_core.webp',
    outputIcon: '/assets/icons/mat_dragon_scale.webp',
  },
  {
    id: 'tm_t4_t5',
    group: 'upcycle',
    label: '4× Sisik Naga (T4) → 1× Esensi (T5)',
    desc: 'Alkimia puncak mengubah Sisik Naga menjadi Esensi Kaisar Langit Tier 5.',
    inputKind: 'material',
    inputId: 'dragon_scale',
    inputQty: 4,
    goldCost: 10000,
    outputKind: 'material',
    outputId: 'celestial_essence',
    outputQty: 1,
    inputIcon: '/assets/icons/mat_dragon_scale.webp',
    outputIcon: '/assets/icons/mat_celestial_essence.webp',
  },
  {
    id: 'tm_stab_essence',
    group: 'recycle',
    label: '5× Stabilizer → 1× Reforge Essence',
    desc: 'Daur ulang surplus Batu Stabilizer menjadi Reforge Essence untuk Gacha SS/SSS.',
    inputKind: 'stabilizer',
    inputId: 'stabilizer',
    inputQty: 5,
    goldCost: 260,
    outputKind: 'reforge',
    outputId: 'reforge',
    outputQty: 1,
    inputIcon: ITEM_ICONS.stabilizer,
    outputIcon: '/assets/icons/mat_jade_crystal.webp',
  },
  {
    id: 'tm_stab_stones',
    group: 'recycle',
    label: '3× Stabilizer → 10× Batu Penguatan',
    desc: 'Pecahkan Stabilizer berlebih menjadi pasokan Batu Penguatan (+90).',
    inputKind: 'stabilizer',
    inputId: 'stabilizer',
    inputQty: 3,
    goldCost: 150,
    outputKind: 'material',
    outputId: 'enhance_stone',
    outputQty: 10,
    inputIcon: ITEM_ICONS.stabilizer,
    outputIcon: '/assets/icons/mat_enhance_stone.webp',
  },
  {
    id: 'tm_low_stones',
    group: 'recycle',
    label: '10× Besi (T1) → 15× Batu Penguatan',
    desc: 'Olah surplus Bijih Besi menjadi Batu Penguatan Emas dalam jumlah besar.',
    inputKind: 'material',
    inputId: 'iron_ore',
    inputQty: 10,
    goldCost: 140,
    outputKind: 'material',
    outputId: 'enhance_stone',
    outputQty: 15,
    inputIcon: '/assets/icons/mat_iron_ore.webp',
    outputIcon: '/assets/icons/mat_enhance_stone.webp',
  },
];

export function getTransmuteMaxCount(state: GameState, recipe: TransmuteRecipeDef): number {
  const stock =
    recipe.inputKind === 'stabilizer'
      ? (state.consumables.stabilizer ?? 0)
      : (state.materials[recipe.inputId as MaterialId] ?? 0);
  const byInput = Math.floor(stock / Math.max(1, recipe.inputQty));
  const byGold = recipe.goldCost > 0 ? Math.floor(state.gold / recipe.goldCost) : Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.min(byInput, byGold));
}

/** Pure Material Transmutation & Surplus Recycling (supports 1x, 10x, 100x, Max) */
export function transmuteMaterialPure(
  state: GameState,
  recipeId: string,
  count: number | 'max' = 1,
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; recipe: TransmuteRecipeDef; times: number; totalOut: number; goldSpent: number } {
  const recipe = TRANSMUTE_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, error: 'Resep transmutasi tidak ditemukan.' };
  const maxAvail = getTransmuteMaxCount(state, recipe);
  if (maxAvail <= 0) {
    return { ok: false, error: 'Bahan atau Gold tidak cukup untuk transmutasi ini.' };
  }
  const times = count === 'max' ? maxAvail : Math.min(maxAvail, Math.max(1, Math.floor(count)));
  const goldSpent = times * recipe.goldCost;
  const totalIn = times * recipe.inputQty;
  const totalOut = times * recipe.outputQty;

  const nextMats = { ...state.materials };
  const nextCons = { ...state.consumables };

  if (recipe.inputKind === 'stabilizer') {
    nextCons.stabilizer = Math.max(0, (nextCons.stabilizer ?? 0) - totalIn);
  } else {
    const mid = recipe.inputId as MaterialId;
    nextMats[mid] = Math.max(0, (nextMats[mid] ?? 0) - totalIn);
  }

  if (recipe.outputKind === 'reforge') {
    nextCons.reforgeCrystal = (nextCons.reforgeCrystal ?? 0) + totalOut;
  } else {
    const outMid = recipe.outputId as MaterialId;
    nextMats[outMid] = (nextMats[outMid] ?? 0) + totalOut;
  }

  return {
    ok: true,
    recipe,
    times,
    totalOut,
    goldSpent,
    state: {
      ...state,
      gold: state.gold - goldSpent,
      materials: nextMats,
      consumables: nextCons,
    },
  };
}

/** Ensures zero duplicate customer names & avoids duplicate portraits when < 4 in queue */
export function generateCustomer(state: GameState, existingCustomers: Customer[] = []): Customer {
  const usedNames = new Set(existingCustomers.map((c) => c.name));
  const usedPortraits = new Set(existingCustomers.map((c) => c.portrait));

  let candidates = CUSTOMER_POOL.filter((c) => !usedNames.has(c.name) && !usedPortraits.has(c.portrait));
  if (candidates.length === 0) {
    candidates = CUSTOMER_POOL.filter((c) => !usedNames.has(c.name));
  }
  if (candidates.length === 0) {
    candidates = CUSTOMER_POOL;
  }
  const pick = candidates[randInt(0, candidates.length - 1)];

  const totalW = ARCHETYPES.reduce((acc, a) => acc + a.weight, 0);
  let r = Math.random() * totalW;
  let arch = ARCHETYPES[0];
  for (const a of ARCHETYPES) {
    r -= a.weight;
    if (r <= 0) {
      arch = a;
      break;
    }
  }
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const slot = SLOT_ORDER[randInt(0, SLOT_ORDER.length - 1)];
  const tier2Open = isTierUnlocked(state, 2).unlocked;
  const tier3Open = isTierUnlocked(state, 3).unlocked;
  const maxTier = tier3Open ? 3 : tier2Open ? 2 : 1;
  const minTier = Math.random() < 0.35 ? Math.min(maxTier, 2) : 1;
  const requestedSetId: SetId | null =
    Math.random() < 0.45 ? (minTier === 3 ? 'crimsonasura' : minTier === 2 ? 'jadesovereign' : 'ironwolf') : null;
  const maxPatience = Math.round(arch.patience * (1 + (event.patienceBonusPct ?? 0) / 100));

  const lines: Record<CustomerArchetype, string> = {
    'Bangsawan Royal': `Aku bersedia membayar tinggi untuk ${SLOT_LABELS[slot]} terbaik di bengkelmu.`,
    'Murid Sekte': `Sekteku butuh ${SLOT_LABELS[slot]} tangguh sebelum fajar.`,
    'Pedagang Pelit': `Berikan harga masuk akal untuk ${SLOT_LABELS[slot]}, jangan terlalu serakah.`,
    'Kolektor': `Tempaan langka seperti ${SLOT_LABELS[slot]} selalu menarik perhatianku.`,
  };

  return {
    id: uid('cust'),
    name: pick.name,
    title: pick.title,
    portrait: pick.portrait,
    archetype: arch.type,
    requestedSlot: slot,
    requestedSetId,
    minTier,
    priceMult: arch.mult,
    patience: maxPatience,
    maxPatience,
    dialogue: lines[arch.type],
    surcharged: false,
    discounted: false,
  };
}

const RELIC_RARITY_ORDER: Record<RarityId, number> = {
  mythic: 5,
  legendary: 4,
  epic: 3,
  rare: 2,
  common: 1,
};

export function rollRelicChestPull(
  count: number,
  startPity: number,
  rng: () => number = Math.random,
): {
  results: RelicPullResult[];
  groupedSummary: RelicGroupedEntry[];
  byRarity: Record<RarityId, number>;
  newPity: number;
  goldBonus: number;
  mats: Partial<Record<MaterialId, number>>;
  potions: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>>;
  stabilizers: number;
  reforgeCrystals: number;
  starSeals: number;
  skillBooks: number;
  innerArtDust: number;
  shards: Record<string, number>;
  gems: SpiritGem[];
} {
  const safeCount = Math.max(1, Math.min(2000, Math.floor(count)));
  const results: RelicPullResult[] = [];
  const groupMap = new Map<string, RelicGroupedEntry>();
  const byRarity: Record<RarityId, number> = { mythic: 0, legendary: 0, epic: 0, rare: 0, common: 0 };
  const mats: Partial<Record<MaterialId, number>> = {};
  const potions: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>> = {};
  const shards: Record<string, number> = {};
  const gems: SpiritGem[] = [];
  let stabilizers = 0;
  let reforgeCrystals = 0;
  const starSeals = 0;
  let skillBooks = 0;
  let innerArtDust = 0;
  let goldBonus = 0;
  let pity = startPity;

  const pickIdx = (len: number) => Math.min(len - 1, Math.floor(rng() * len));

  const recordPull = (entry: Omit<RelicPullResult, 'id'>) => {
    byRarity[entry.rarity] += 1;
    results.push({ ...entry, id: `rp_${results.length}_${Math.floor(rng() * 1e6)}` });
    const existing = groupMap.get(entry.groupKey);
    if (existing) {
      existing.totalQty += entry.qty;
      existing.pullCount += 1;
      if (RELIC_RARITY_ORDER[entry.rarity] > RELIC_RARITY_ORDER[existing.rarity]) {
        existing.rarity = entry.rarity;
      }
    } else {
      groupMap.set(entry.groupKey, {
        groupKey: entry.groupKey,
        label: entry.label,
        subLabel: entry.subLabel,
        rarity: entry.rarity,
        kind: entry.kind,
        icon: entry.icon,
        totalQty: entry.qty,
        pullCount: 1,
        badge: entry.badge,
        isPortrait: entry.isPortrait,
        tintStarSeal: entry.tintStarSeal,
      });
    }
  };

  // v3.6.1a Peti Suplai Bengkel (100% Ticket-Only, Unified Rarity, Anti-Cannibalization):
  // Zero Hero SSR Shards, Zero T3-T5 Gems, Zero Star Seals -> strictly Workshop Supply, Dust, Potions, & T1-T2 Gems!
  for (let i = 0; i < safeCount; i++) {
    pity += 1;
    const isPityJackpot = pity >= 10;
    const r = rng() * 100;
    if (isPityJackpot || r < 8) {
      pity = 0;
      const jackRoll = rng();
      if (jackRoll < 0.30) {
        reforgeCrystals += 1;
        recordPull({
          groupKey: 'reforge',
          label: 'Reforge Essence',
          subLabel: 'Gacha sub-stat B–SSS',
          rarity: 'legendary',
          kind: 'reforge',
          icon: '/assets/icons/mat_jade_crystal.webp',
          qty: 1,
          badge: 'Essence',
        });
      } else if (jackRoll < 0.60) {
        skillBooks += 2;
        recordPull({
          groupKey: 'skill_book',
          label: 'Kitab Jurus Murim',
          subLabel: 'Upgrade Jurus S1–S3',
          rarity: 'epic',
          kind: 'skill_book',
          icon: ITEM_ICONS.skill_book,
          qty: 2,
          badge: 'Kitab',
        });
      } else if (jackRoll < 0.85) {
        innerArtDust += 25;
        recordPull({
          groupKey: 'inner_art_dust_25',
          label: 'Debu Kitab Seni Dalam',
          subLabel: 'Upgrade Lv.1–10 Kitab Nei Gong',
          rarity: 'epic',
          kind: 'inner_art_dust',
          icon: '/assets/icons/mat_celestial_essence.webp',
          qty: 25,
          badge: 'Debu',
        });
      } else {
        stabilizers += 2;
        recordPull({
          groupKey: 'stabilizer',
          label: 'Batu Stabilizer',
          subLabel: '+20% Enhance +10..+90',
          rarity: 'epic',
          kind: 'stabilizer',
          icon: ITEM_ICONS.stabilizer,
          qty: 2,
          badge: 'Stab',
        });
      }
    } else if (r < 22) {
      const gKind = GEM_KINDS[pickIdx(GEM_KINDS.length)];
      const g = createGem(gKind, 2);
      gems.push(g);
      recordPull({
        groupKey: `gem_${gKind}_t2`,
        label: `${GEM_META[gKind].name} T2`,
        subLabel: GEM_META[gKind].statLabel(2),
        rarity: 'rare',
        kind: 'gem',
        icon: GEM_META[gKind].icon,
        qty: 1,
        badge: 'T2',
      });
    } else if (r < 34) {
      innerArtDust += 12;
      recordPull({
        groupKey: 'inner_art_dust_12',
        label: 'Debu Kitab Seni Dalam',
        subLabel: 'Bahan Upgrade Kitab Nei Gong',
        rarity: 'rare',
        kind: 'inner_art_dust',
        icon: '/assets/icons/mat_celestial_essence.webp',
        qty: 12,
        badge: 'Debu',
      });
    } else if (r < 48) {
      const pids: Exclude<PotionId, 'stabilizer'>[] = ['qi_pill', 'dragon_elixir', 'luck_elixir', 'merchant_elixir'];
      const pid = pids[pickIdx(pids.length)];
      potions[pid] = (potions[pid] ?? 0) + 1;
      recordPull({
        groupKey: `potion_${pid}`,
        label: POTION_MAP[pid].shortName,
        subLabel: 'Ramuan Alkimia',
        rarity: 'rare',
        kind: 'potion',
        icon: POTION_MAP[pid].icon,
        qty: 1,
        badge: 'Alkimia',
      });
    } else if (r < 68) {
      const gKind = GEM_KINDS[pickIdx(GEM_KINDS.length)];
      const g = createGem(gKind, 1);
      gems.push(g);
      recordPull({
        groupKey: `gem_${gKind}_t1`,
        label: `${GEM_META[gKind].name} T1`,
        subLabel: GEM_META[gKind].statLabel(1),
        rarity: 'common',
        kind: 'gem',
        icon: GEM_META[gKind].icon,
        qty: 1,
        badge: 'T1',
      });
    } else if (r < 84) {
      mats.enhance_stone = (mats.enhance_stone ?? 0) + 4;
      recordPull({
        groupKey: 'mat_enhance_stone',
        label: MATERIAL_MAP.enhance_stone.shortName,
        subLabel: 'Penguatan +0..+90',
        rarity: 'rare',
        kind: 'material',
        icon: MATERIAL_MAP.enhance_stone.icon,
        qty: 4,
        badge: 'Batu+',
      });
    } else {
      const matPool: MaterialId[] = ['iron_ore', 'jade_crystal', 'demon_core', 'phoenix_ingot'];
      const mid = matPool[pickIdx(matPool.length)];
      const qty = mid === 'iron_ore' ? 4 : mid === 'jade_crystal' ? 2 : 1;
      mats[mid] = (mats[mid] ?? 0) + qty;
      goldBonus += 80;
      const matRar: RarityId = mid === 'iron_ore' ? 'common' : mid === 'jade_crystal' ? 'rare' : 'epic';
      recordPull({
        groupKey: `mat_${mid}`,
        label: MATERIAL_MAP[mid].shortName,
        subLabel: '+80g bonus',
        rarity: matRar,
        kind: 'material',
        icon: MATERIAL_MAP[mid].icon,
        qty,
        badge: 'Bahan',
      });
    }
  }

  const groupedSummary = Array.from(groupMap.values()).sort(
    (a, b) =>
      RELIC_RARITY_ORDER[b.rarity] - RELIC_RARITY_ORDER[a.rarity] ||
      b.totalQty - a.totalQty ||
      a.label.localeCompare(b.label),
  );

  return {
    results,
    groupedSummary,
    byRarity,
    newPity: pity,
    goldBonus,
    mats,
    potions,
    stabilizers,
    reforgeCrystals,
    starSeals,
    skillBooks,
    innerArtDust,
    shards,
    gems,
  };
}

/**
 * Pure Batch Supply Chest Pull (v3.6.1a — 100% Ticket-Only Peti Suplai Bengkel):
 * - Strictly rejects Gold purchases so Soft Currency never cannibalizes Paviliun Gacha!
 * - Keeps 10-pull Pity Jackpot (Epic/Legendary workshop supplies) 100% accurate up to 2000x pulls.
 */
export function rollRelicChestBatchPure(
  state: GameState,
  count: number,
  currency: 'ticket' | 'gold' = 'ticket',
  rng: () => number = Math.random,
): { ok: false; error: string } | { ok: true; state: GameState; summary: RelicBatchPullSummary } {
  if (currency === 'gold') {
    return {
      ok: false,
      error: 'Peti Suplai Bengkel hanya dapat dibuka memakai Tiket Suplai (tidak dijual dengan Gold).',
    };
  }
  const n = Math.max(1, Math.min(2000, Math.floor(count)));
  const costPaid = n;

  if (state.relicChest.tickets < n) {
    return { ok: false, error: `Tiket Suplai tidak cukup (butuh ${n}, milik ${state.relicChest.tickets}).` };
  }

  const pull = rollRelicChestPull(n, state.relicChest.pity, rng);
  const nextMats = { ...state.materials };
  (Object.entries(pull.mats) as [MaterialId, number][]).forEach(([k, v]) => {
    nextMats[k] = (nextMats[k] ?? 0) + v;
  });
  const nextPotions = { ...state.potions };
  (Object.entries(pull.potions) as [Exclude<PotionId, 'stabilizer'>, number][]).forEach(([k, v]) => {
    nextPotions[k] = (nextPotions[k] ?? 0) + v;
  });
  const nextAwk = { ...state.heroAwakening };
  Object.entries(pull.shards).forEach(([heroId, amt]) => {
    const cur = nextAwk[heroId] ?? { stars: 1, shards: 0 };
    nextAwk[heroId] = { ...cur, shards: cur.shards + amt };
  });

  const nextState: GameState = {
    ...state,
    gold: state.gold + pull.goldBonus,
    skillBooks: (state.skillBooks ?? 0) + pull.skillBooks,
    innerArtDust: (state.innerArtDust ?? 0) + pull.innerArtDust,
    materials: nextMats,
    potions: nextPotions,
    heroAwakening: nextAwk,
    gems: [...pull.gems, ...state.gems],
    consumables: {
      stabilizer: (state.consumables.stabilizer ?? 0) + pull.stabilizers,
      reforgeCrystal: (state.consumables.reforgeCrystal ?? 0) + pull.reforgeCrystals,
      starSeal: (state.consumables.starSeal ?? 0) + pull.starSeals,
    },
    relicChest: {
      tickets: state.relicChest.tickets - n,
      pity: pull.newPity,
      totalPulls: state.relicChest.totalPulls + n,
    },
  };

  return {
    ok: true,
    state: nextState,
    summary: {
      count: n,
      currency,
      costPaid,
      goldBonus: pull.goldBonus,
      byRarity: pull.byRarity,
      rawPulls: pull.results,
      groupedSummary: pull.groupedSummary,
    },
  };
}

export function createDailyMissions(resetKey: string): DailyMission[] {
  return createDailyQuests(resetKey);
}

export function advanceDailyMission(state: GameState, kind: MissionKind, amount = 1): GameState {
  const eventMap: Record<MissionKind, 'forge' | 'shop' | 'enhance' | 'dungeon' | 'abyss'> = {
    forge: 'forge',
    sell: 'shop',
    enhance: 'enhance',
    expedition: 'dungeon',
    abyss: 'abyss',
    auction: 'shop',
  };
  return incrementQuestProgressPure(state, eventMap[kind], amount);
}

export function addForgePassXp(state: GameState, xpAmount: number): GameState {
  const totalXp = state.forgePass.xp + xpAmount;
  const newLevel = Math.min(FORGE_PASS_MAX_LEVEL, 1 + Math.floor(totalXp / 100));
  return { ...state, forgePass: { ...state.forgePass, xp: totalXp, level: newLevel } };
}

export function getAchievementMetric(state: GameState, metric: AchievementDef['metric']): number {
  switch (metric) {
    case 'forged': return state.stats.totalForged;
    case 'sold': return state.stats.totalSold;
    case 'enhance': return state.stats.highestEnhance;
    case 'expeditions': return state.stats.totalExpeditions;
    case 'abyss': return state.abyssTower.highestFloor;
    case 'reputation': return state.reputation;
    case 'bossDamage': return state.stats.totalBossDamage;
  }
}

export function generateBlackMarketOffers(day: number): BlackMarketOffer[] {
  const scale = 1 + Math.min(0.6, (day - 1) * 0.05);
  // v3.6.1b: Segel Pelindung Bintang removed from 3-min Gold Black Market (stays rare in Boss Medals, Arena, Sect, Weekly, Abyss Lt.10+ & Jade Shop!)
  return [
    {
      id: 'bm_stones',
      label: 'Batu Penguatan Emas ×15',
      desc: 'Stok cepat Batu Penguatan untuk menembus +15 hingga +90.',
      icon: '/assets/icons/mat_enhance_stone.webp',
      kind: 'material',
      materialId: 'enhance_stone',
      qty: 15,
      price: Math.round(950 * scale),
      stock: 2,
      badge: 'SUPLAI',
    },
    {
      id: 'bm_stab',
      label: 'Enhancement Stabilizer',
      desc: '+20% peluang sukses penguatan (+10 hingga +90).',
      icon: ITEM_ICONS.stabilizer,
      kind: 'stabilizer',
      qty: 1,
      price: Math.round(360 * scale),
      stock: 2,
      badge: 'LANGKA',
    },
    {
      id: 'bm_reforge',
      label: 'Reforge Essence',
      desc: 'Acak ulang seluruh sub-stat item agar lebih sempurna.',
      icon: '/assets/icons/mat_jade_crystal.webp',
      kind: 'reforge',
      qty: 1,
      price: Math.round(280 * scale),
      stock: 2,
      badge: 'POPULER',
    },
    {
      id: 'bm_demon',
      label: 'Inti Iblis Merah ×2',
      desc: 'Material inti tempa Crimson Asura tanpa menunggu dungeon.',
      icon: '/assets/icons/mat_demon_core.webp',
      kind: 'material',
      materialId: 'demon_core',
      qty: 2,
      price: Math.round(420 * scale),
      stock: 2,
    },
    {
      id: 'bm_phoenix',
      label: 'Batangan Bara Phoenix',
      desc: 'Ingot naga langka untuk senjata & zirah Endgame.',
      icon: '/assets/icons/mat_phoenix_ingot.webp',
      kind: 'material',
      materialId: 'phoenix_ingot',
      qty: 1,
      price: Math.round(340 * scale),
      stock: 2,
    },
    {
      id: 'bm_scroll',
      label: 'Gulungan Cetak Biru ×2',
      desc: 'Paket gulungan tempa tingkat lanjut.',
      icon: '/assets/icons/mat_blueprint_scroll.webp',
      kind: 'material',
      materialId: 'blueprint_scroll',
      qty: 2,
      price: Math.round(190 * scale),
      stock: 3,
    },
    {
      id: 'bm_chest',
      label: 'Peti Suplai Misteri (Epic+)',
      desc: 'Berisi 1 equipment acak minimal Epic (peluang Legendary/Mythic).',
      icon: ITEM_ICONS.relic_chest,
      kind: 'chest',
      qty: 1,
      price: Math.round(520 * scale),
      stock: 1,
      badge: 'HOT',
    },
  ];
}

/**
 * One-Door Pure Reward Helper (v3.5.12a):
 * Single modular entry point for granting currencies, materials, consumables, potions, shards, and Spirit Gems
 * from ANY feature (Gacha, Clan, Events, Story Chapters, Quests, Mail, or future modules) without duplicating state code!
 */
export function grantRewardsPure(state: GameState, bundle: RewardBundle): GameState {
  let nextMats = state.materials;
  if (bundle.materials && Object.keys(bundle.materials).length > 0) {
    nextMats = { ...state.materials };
    (Object.entries(bundle.materials) as [MaterialId, number][]).forEach(([mid, qty]) => {
      if (qty > 0) nextMats[mid] = (nextMats[mid] ?? 0) + Math.floor(qty);
    });
  }

  let nextPotions = state.potions;
  if (bundle.potions && Object.keys(bundle.potions).length > 0) {
    nextPotions = { ...state.potions };
    (Object.entries(bundle.potions) as [Exclude<PotionId, 'stabilizer'>, number][]).forEach(([pid, qty]) => {
      if (qty > 0) nextPotions[pid] = (nextPotions[pid] ?? 0) + Math.floor(qty);
    });
  }

  let nextAwk = state.heroAwakening;
  if (bundle.shards && bundle.shards.length > 0) {
    nextAwk = { ...state.heroAwakening };
    for (const sh of bundle.shards) {
      if (sh.amount <= 0) continue;
      const cur = nextAwk[sh.heroId] ?? { stars: 0, shards: 0 };
      nextAwk[sh.heroId] = { ...cur, shards: cur.shards + Math.floor(sh.amount) };
    }
  }

  const hasConsumableDelta =
    (bundle.stabilizer ?? 0) > 0 || (bundle.reforgeCrystal ?? 0) > 0 || (bundle.starSeal ?? 0) > 0;
  const nextConsumables = hasConsumableDelta
    ? {
        stabilizer: (state.consumables.stabilizer ?? 0) + Math.max(0, Math.floor(bundle.stabilizer ?? 0)),
        reforgeCrystal: (state.consumables.reforgeCrystal ?? 0) + Math.max(0, Math.floor(bundle.reforgeCrystal ?? 0)),
        starSeal: (state.consumables.starSeal ?? 0) + Math.max(0, Math.floor(bundle.starSeal ?? 0)),
      }
    : state.consumables;

  const nextTickets =
    (bundle.relicTickets ?? 0) > 0
      ? { ...state.relicChest, tickets: state.relicChest.tickets + Math.floor(bundle.relicTickets!) }
      : state.relicChest;

  const nextGems =
    bundle.gems && bundle.gems.length > 0 ? [...bundle.gems, ...state.gems] : state.gems;
  const nextInnerArts =
    bundle.innerArts && bundle.innerArts.length > 0
      ? [...bundle.innerArts, ...(state.innerArts ?? [])]
      : (state.innerArts ?? []);

  return {
    ...state,
    gold: state.gold + Math.max(0, Math.floor(bundle.gold ?? 0)),
    jadeCurrency: (state.jadeCurrency ?? 0) + Math.max(0, Math.floor(bundle.jadeCurrency ?? 0)),
    abyssCoins: (state.abyssCoins ?? 0) + Math.max(0, Math.floor(bundle.abyssCoins ?? 0)),
    bossMedals: (state.bossMedals ?? 0) + Math.max(0, Math.floor(bundle.bossMedals ?? 0)),
    arenaCoins: (state.arenaCoins ?? 0) + Math.max(0, Math.floor(bundle.arenaCoins ?? 0)),
    skillBooks: (state.skillBooks ?? 0) + Math.max(0, Math.floor(bundle.skillBooks ?? 0)),
    transferScrolls: (state.transferScrolls ?? 0) + Math.max(0, Math.floor(bundle.transferScrolls ?? 0)),
    innerArtDust: (state.innerArtDust ?? 0) + Math.max(0, Math.floor(bundle.innerArtDust ?? 0)),
    heroSeals: (state.heroSeals ?? 0) + Math.max(0, Math.floor(bundle.heroSeals ?? 0)),
    innerArtScrolls: (state.innerArtScrolls ?? 0) + Math.max(0, Math.floor(bundle.innerArtScrolls ?? 0)),
    relicKeys: (state.relicKeys ?? 0) + Math.max(0, Math.floor(bundle.relicKeys ?? 0)),
    starDust: (state.starDust ?? 0) + Math.max(0, Math.floor(bundle.starDust ?? 0)),
    artifactCores: (state.artifactCores ?? 0) + Math.max(0, Math.floor(bundle.artifactCores ?? 0)),
    sectCoins: (state.sectCoins ?? 0) + Math.max(0, Math.floor(bundle.sectCoins ?? 0)),
    eventCoins: (state.eventCoins ?? 0) + Math.max(0, Math.floor(bundle.eventCoins ?? 0)),
    materials: nextMats,
    potions: nextPotions,
    consumables: nextConsumables,
    heroAwakening: nextAwk,
    relicChest: nextTickets,
    gems: nextGems,
    innerArts: nextInnerArts,
  };
}

export function createInitialState(): GameState {
  const starterSword = createCraftedItem(BLUEPRINT_MAP['iw_weapon'], 78, 1, 'rare');
  starterSword.locked = false;
  const today = getTodayKey();
  const weekKey = getWeekKey();
  const now = Date.now();

  const baseState: GameState = {
    version: 18,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    savedAt: now,
    workshopName: 'Bengkel Bara Murim',
    activeTitleId: null,
    gold: 380,
    jadeCurrency: V36_STARTER_PACK.jadeCurrency,
    vipPoints: 0,
    monthlyPassDaysLeft: 0,
    monthlyPassLastClaimDate: null,
    dailyTopUpClaims: {
      dateKey: today,
      purchasedProductIds: [],
    },
    firstTimeTopUpIds: [],
    dailyJadeShopClaims: {
      dateKey: today,
      counts: {},
    },
    topUpHistory: [],
    reputation: 15,
    day: 1,
    salesToday: 0,
    eventId: MARKET_EVENTS[0].id,
    materials: {
      iron_ore: 20,
      jade_crystal: 4,
      demon_core: 0,
      enhance_stone: 10,
      blueprint_scroll: 2,
      phoenix_ingot: 0,
      dragon_scale: 0,
      celestial_essence: 0,
    },
    consumables: {
      stabilizer: 1,
      reforgeCrystal: 1,
      starSeal: 1,
    },
    inventory: [starterSword],
    mastery: {},
    clearedDungeons: {},
    dungeonClears: {},
    selectedDungeonDifficulty: 'normal',
    lastAbyssSweepDate: null,
    claimedAbyssMilestones: [],
    customers: [],
    heroLoadouts: Object.fromEntries(HEROES.map((h) => [h.id, {}])),
    squads: createDefaultSquads(),
    squadPresets: createDefaultSquadPresets(),
    expeditions: [],
    upgrades: { furnace: 1, anvil: 1, rack: 1, apprentice: 1 },
    audio: { bgmVolume: 0.35, sfxVolume: 0.65, muted: false },
    dailyMissions: {
      resetKey: today,
      missions: createDailyQuests(today),
    },
    goldExchange: {
      dateKey: today,
      claims: {},
    },
    weeklyQuests: {
      weekKey,
      quests: createWeeklyQuests(weekKey),
    },
    dailyActivityPoints: 0,
    claimedDailyMilestones: [],
    weeklyActivityPoints: 0,
    claimedWeeklyMilestones: [],
    loginStreak: {
      lastClaimDate: null,
      dayIndex: 0,
      claimedDays: [],
    },
    forgePass: {
      xp: 0,
      level: 1,
      claimedLevels: [],
    },
    achievements: {
      unlockedIds: [],
      claimedIds: [],
    },
    abyssTower: {
      highestFloor: 0,
      currentFloor: 1,
      lastRunLog: [],
    },
    worldBoss: createInitialWorldBoss(1),
    auction: {
      listings: [],
      marketListings: [],
      marketNextRefreshAt: now + 3 * 60 * 1000,
      history: [],
    },
    blackMarket: {
      nextRestockAt: now + 3 * 60 * 1000,
      offers: generateBlackMarketOffers(1),
    },
    uiPrefs: {
      showTicker: true,
    },
    potions: {
      qi_pill: 3,
      dragon_elixir: 1,
      luck_elixir: 1,
      merchant_elixir: 1,
    },
    activeBuffs: {},
    gems: [createGem('ruby', 1), createGem('ruby', 1), createGem('ruby', 1)],
    heroAwakening: createDefaultAwakening(),
    heroSkillLevels: createDefaultHeroSkillLevels(),
    skillBooks: 0,
    abyssCoins: 0,
    bossMedals: 0,
    arenaCoins: 0,
    transferScrolls: 2,
    arena: createDefaultArenaState(today),
    raids: createDefaultRaidsState(today, weekKey),
    sectOrders: [],
    dailyKioskClaims: {},
    dailyKioskDate: today,
    exchangeShopClaims: {},
    codex: createDefaultCodexState(),
    heroMeridians: createDefaultHeroMeridians(),
    permanentPills: createDefaultPermanentPills(),
    heroPillsConsumed: createDefaultHeroPillsConsumed(),
    equippedSkins: {},
    innerArts: createStarterInnerArts(),
    innerArtDust: 120,
    heroSeals: V36_STARTER_PACK.heroSeals,
    innerArtScrolls: V36_STARTER_PACK.innerArtScrolls,
    relicKeys: V36_STARTER_PACK.relicKeys,
    starDust: 0,
    artifactCores: 0,
    sectCoins: 0,
    eventCoins: 0,
    starterV36Claimed: true,
    gacha: createDefaultGachaState(),
    sect: createDefaultSectState(today, weekKey),
    seasonalEvent: createDefaultSeasonalEventState(today),
    artifacts: createDefaultArtifactsState(),
    lastBattleReport: null,
    relicChest: { tickets: 3, pity: 0, totalPulls: 0 },
    inbox: [createWelcomeMail()],
    redeemedCodes: [],
    automation: createDefaultAutomation(),
    raidSession: { dungeonId: null, runs: 0, totalGold: 0, totalMats: 0, totalShards: 0, totalGems: 0 },
    stats: {
      totalForged: 1,
      totalSold: 0,
      totalExpeditions: 0,
      highestEnhance: 0,
      totalBossDamage: 0,
      auctionsWon: 0,
    },
    lastSavedAt: now,
  };

  const c1 = generateCustomer(baseState, []);
  const c2 = generateCustomer(baseState, [c1]);
  const c3 = generateCustomer(baseState, [c1, c2]);
  baseState.customers = [c1, c2, c3];
  baseState.sectOrders = generateSectOrders(baseState, 3);
  baseState.codex = scanCodexRetroactive(baseState);
  return baseState;
}
