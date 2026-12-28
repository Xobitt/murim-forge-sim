import type {
  AchievementDef,
  BlackMarketOffer,
  CraftedItem,
  Customer,
  CustomerArchetype,
  DailyMission,
  GameState,
  MaterialId,
  MissionKind,
  PotionId,
  RelicPullResult,
  SetId,
  SpiritGem,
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
  HERO_MAP,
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
  isTierUnlocked,
  randInt,
  uid,
} from './constants';
import { GEM_KINDS, GEM_META, createGem, getStarStatMultiplier } from './enhance';
import { createCraftedItem } from './crafting';
import { createInitialWorldBoss } from './combat';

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

export function rollRelicChestPull(count: 1 | 10, startPity: number): {
  results: RelicPullResult[];
  newPity: number;
  goldBonus: number;
  mats: Partial<Record<MaterialId, number>>;
  potions: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>>;
  stabilizers: number;
  reforgeCrystals: number;
  starSeals: number;
  shards: { heroId: string; amount: number }[];
  gems: SpiritGem[];
} {
  const results: RelicPullResult[] = [];
  const mats: Partial<Record<MaterialId, number>> = {};
  const potions: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>> = {};
  const shards: { heroId: string; amount: number }[] = [];
  const gems: SpiritGem[] = [];
  let stabilizers = 0;
  let reforgeCrystals = 0;
  let starSeals = 0;
  let goldBonus = 0;
  let pity = startPity;

  for (let i = 0; i < count; i++) {
    pity += 1;
    const isPityJackpot = pity >= 10;
    const r = Math.random() * 100;
    if (isPityJackpot || r < 7) {
      pity = 0;
      const jackRoll = Math.random();
      if (jackRoll < 0.28) {
        starSeals += 1;
        results.push({ id: uid('rp'), label: '1× Segel Pelindung Bintang', subLabel: 'Lindungi item saat Ascension!', rarity: 'mythic', kind: 'star_seal' });
      } else if (jackRoll < 0.65) {
        const hid = HEROES[randInt(0, HEROES.length - 1)].id;
        shards.push({ heroId: hid, amount: 8 });
        results.push({ id: uid('rp'), label: `8× Shard ${HERO_MAP[hid].name}`, subLabel: 'Jackpot Pity!', rarity: 'legendary', kind: 'shard' });
      } else {
        const g = createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.random() < 0.3 ? 3 : 2);
        gems.push(g);
        results.push({ id: uid('rp'), label: `${GEM_META[g.kind].name} T${g.tier}`, subLabel: GEM_META[g.kind].statLabel(g.tier), rarity: g.tier >= 3 ? 'mythic' : 'legendary', kind: 'gem' });
      }
    } else if (r < 13) {
      starSeals += 1;
      results.push({ id: uid('rp'), label: '1× Segel Pelindung Bintang', subLabel: 'Anti-pecah Ascension', rarity: 'legendary', kind: 'star_seal' });
    } else if (r < 25) {
      stabilizers += 1;
      results.push({ id: uid('rp'), label: '1× Batu Stabilizer', subLabel: '+20% Enhance +10..+90', rarity: 'epic', kind: 'stabilizer' });
    } else if (r < 39) {
      reforgeCrystals += 1;
      results.push({ id: uid('rp'), label: '1× Reforge Essence', subLabel: 'Acak ulang sub-stat', rarity: 'epic', kind: 'reforge' });
    } else if (r < 58) {
      const hid = HEROES[randInt(0, HEROES.length - 1)].id;
      const amt = randInt(2, 4);
      shards.push({ heroId: hid, amount: amt });
      results.push({ id: uid('rp'), label: `${amt}× Shard ${HERO_MAP[hid].name}`, subLabel: 'Awakening Hero', rarity: 'rare', kind: 'shard' });
    } else if (r < 75) {
      const g = createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], 1);
      gems.push(g);
      results.push({ id: uid('rp'), label: `${GEM_META[g.kind].name} T1`, subLabel: GEM_META[g.kind].statLabel(1), rarity: 'rare', kind: 'gem' });
    } else if (r < 90) {
      const pids: Exclude<PotionId, 'stabilizer'>[] = ['qi_pill', 'dragon_elixir', 'luck_elixir', 'merchant_elixir'];
      const pid = pids[randInt(0, pids.length - 1)];
      potions[pid] = (potions[pid] ?? 0) + 1;
      results.push({ id: uid('rp'), label: `1× ${POTION_MAP[pid].shortName}`, subLabel: 'Ramuan Alkimia', rarity: 'rare', kind: 'potion' });
    } else {
      const matPool: MaterialId[] = ['jade_crystal', 'enhance_stone', 'demon_core', 'phoenix_ingot'];
      const mid = matPool[randInt(0, matPool.length - 1)];
      const qty = mid === 'enhance_stone' ? 3 : 2;
      mats[mid] = (mats[mid] ?? 0) + qty;
      goldBonus += 60;
      results.push({ id: uid('rp'), label: `${qty}× ${MATERIAL_MAP[mid].shortName}`, subLabel: '+60g bonus', rarity: mid === 'phoenix_ingot' ? 'epic' : 'common', kind: 'material' });
    }
  }

  return { results, newPity: pity, goldBonus, mats, potions, stabilizers, reforgeCrystals, starSeals, shards, gems };
}

export function createDailyMissions(resetKey: string): DailyMission[] {
  const base: Omit<DailyMission, 'id'>[] = [
    { kind: 'forge', title: 'Tempa 5 Item di Bengkel', target: 5, progress: 0, claimed: false, rewardGold: 220, rewardStones: 3, rewardPassXp: 65 },
    { kind: 'sell', title: 'Jual 2 Item di Toko', target: 2, progress: 0, claimed: false, rewardGold: 180, rewardStones: 2, rewardPassXp: 55 },
    { kind: 'enhance', title: 'Lakukan 2 Penguatan Gear', target: 2, progress: 0, claimed: false, rewardGold: 160, rewardStones: 2, rewardPassXp: 50 },
    { kind: 'expedition', title: 'Selesaikan 1 Ekspedisi / Abyss', target: 1, progress: 0, claimed: false, rewardGold: 240, rewardStones: 3, rewardPassXp: 75 },
  ];
  return base.map((m, idx) => ({ ...m, id: `dm_${m.kind}_${idx}_${resetKey}` }));
}

export function advanceDailyMission(state: GameState, kind: MissionKind, amount = 1): GameState {
  const today = getTodayKey();
  const baseMissions =
    state.dailyMissions.resetKey === today ? state.dailyMissions.missions : createDailyMissions(today);
  const updated = baseMissions.map((m) =>
    m.kind === kind && m.progress < m.target ? { ...m, progress: Math.min(m.target, m.progress + amount) } : m,
  );
  return { ...state, dailyMissions: { resetKey: today, missions: updated } };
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
  return [
    {
      id: 'bm_star_seal',
      label: 'Segel Pelindung Bintang',
      desc: 'Melindungi item/batu utama agar tidak hancur saat gagal Ascension.',
      icon: ITEM_ICONS.star_seal,
      kind: 'star_seal',
      qty: 1,
      price: Math.round(980 * scale),
      stock: 1,
      badge: 'MITOS',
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
      label: 'Peti Relik Misteri (Epic+)',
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

export function createInitialState(): GameState {
  const starterSword = createCraftedItem(BLUEPRINT_MAP['iw_weapon'], 78, 1, 'rare');
  starterSword.locked = false;
  const today = getTodayKey();
  const now = Date.now();

  const baseState: GameState = {
    version: 9,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    savedAt: now,
    workshopName: 'Bengkel Bara Murim',
    activeTitleId: null,
    gold: 380,
    jadeCurrency: 0,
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
    customers: [],
    heroLoadouts: Object.fromEntries(HEROES.map((h) => [h.id, {}])),
    squads: createDefaultSquads(),
    expeditions: [],
    upgrades: { furnace: 1, anvil: 1, rack: 1, apprentice: 1 },
    audio: { bgmVolume: 0.35, sfxVolume: 0.65, muted: false },
    dailyMissions: {
      resetKey: today,
      missions: createDailyMissions(today),
    },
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
  return baseState;
}
