import blueprintsData from '../data/blueprints.json';
import dungeonsData from '../data/dungeons.json';
import eventsData from '../data/events.json';
import heroesData from '../data/heroes.json';
import materialsData from '../data/materials.json';
import setsData from '../data/sets.json';
import type {
  ActiveExpedition,
  BlueprintDef,
  CraftedItem,
  Customer,
  CustomerArchetype,
  DungeonDef,
  ExpeditionLogEntry,
  GameState,
  HeroComputedStats,
  HeroDef,
  MarketEventDef,
  MaterialDef,
  MaterialId,
  OfflineReward,
  RarityId,
  SetDef,
  SetId,
  SlotId,
  Stats,
  SubStat,
  WorkshopKey,
} from '../types';

export const SAVE_KEY = 'murim_forge_save_v1';

export const MATERIALS = materialsData as MaterialDef[];
export const SETS = setsData as SetDef[];
export const BLUEPRINTS = blueprintsData as BlueprintDef[];
export const HEROES = heroesData as HeroDef[];
export const DUNGEONS = dungeonsData as DungeonDef[];
export const MARKET_EVENTS = eventsData as MarketEventDef[];

export const MATERIAL_MAP = Object.fromEntries(MATERIALS.map((m) => [m.id, m])) as Record<MaterialId, MaterialDef>;
export const SET_MAP = Object.fromEntries(SETS.map((s) => [s.id, s])) as Record<SetId, SetDef>;
export const BLUEPRINT_MAP = Object.fromEntries(BLUEPRINTS.map((b) => [b.id, b])) as Record<string, BlueprintDef>;
export const HERO_MAP = Object.fromEntries(HEROES.map((h) => [h.id, h])) as Record<string, HeroDef>;
export const DUNGEON_MAP = Object.fromEntries(DUNGEONS.map((d) => [d.id, d])) as Record<string, DungeonDef>;
export const EVENT_MAP = Object.fromEntries(MARKET_EVENTS.map((e) => [e.id, e])) as Record<string, MarketEventDef>;

export const SLOT_LABELS: Record<SlotId, string> = {
  weapon: 'Senjata',
  helm: 'Helm',
  armor: 'Zirah',
  boots: 'Sepatu',
  ring: 'Cincin',
  amulet: 'Jimat',
};

export const SLOT_ORDER: SlotId[] = ['weapon', 'helm', 'armor', 'boots', 'ring', 'amulet'];

export const RARITY_META: Record<
  RarityId,
  { label: string; color: string; border: string; bg: string; statMult: number; priceMult: number }
> = {
  common: {
    label: 'Common',
    color: '#cbd5e1',
    border: 'border-slate-500/50',
    bg: 'bg-slate-800/40',
    statMult: 1.0,
    priceMult: 1.0,
  },
  rare: {
    label: 'Rare',
    color: '#38bdf8',
    border: 'border-sky-400/60',
    bg: 'bg-sky-950/40',
    statMult: 1.22,
    priceMult: 1.38,
  },
  epic: {
    label: 'Epic',
    color: '#c084fc',
    border: 'border-purple-400/70',
    bg: 'bg-purple-950/45',
    statMult: 1.48,
    priceMult: 1.9,
  },
  legendary: {
    label: 'Legendary',
    color: '#fbbf24',
    border: 'border-amber-400/80',
    bg: 'bg-amber-950/45',
    statMult: 1.82,
    priceMult: 2.8,
  },
  mythic: {
    label: 'Mythic',
    color: '#fb7185',
    border: 'border-rose-400/90',
    bg: 'bg-rose-950/55',
    statMult: 2.25,
    priceMult: 4.2,
  },
};

export const WORKSHOP_META: Record<
  WorkshopKey,
  { name: string; desc: string; baseCost: number; maxLevel: number }
> = {
  furnace: {
    name: 'Tungku Naga',
    desc: 'Memperlebar Golden Zone & bonus suhu tempa.',
    baseCost: 180,
    maxLevel: 5,
  },
  anvil: {
    name: 'Paron Obsidian',
    desc: 'Meningkatkan peluang Rare/Epic/Legendary/Mythic & +5% kualitas.',
    baseCost: 220,
    maxLevel: 5,
  },
  rack: {
    name: 'Rak Pusaka',
    desc: 'Menambah harga jual toko (+8%/lv) & kapasitas pelanggan.',
    baseCost: 160,
    maxLevel: 5,
  },
  apprentice: {
    name: 'Murid Bengkel',
    desc: 'Mempercepat Auto-Forge & menaikkan hasil Idle offline.',
    baseCost: 240,
    maxLevel: 5,
  },
};

const CUSTOMER_POOL = [
  { name: 'Wei Long', title: 'Pengawal Menara Barat', portrait: '/assets/portraits/char_swordsman.png' },
  { name: 'Shen Yue', title: 'Bayangan Paviliun', portrait: '/assets/portraits/char_assassin.png' },
  { name: 'Mei Lin', title: 'Utusan Gunung Giok', portrait: '/assets/portraits/char_cultivator.png' },
  { name: 'Jenderal Hua', title: 'Panglima Perbatasan', portrait: '/assets/portraits/char_general.png' },
  { name: 'Jin Feng', title: 'Pendekar Bebas', portrait: '/assets/portraits/char_swordsman.png' },
  { name: 'Xiao Hei', title: 'Mata-Mata Sekte', portrait: '/assets/portraits/char_assassin.png' },
  { name: 'Qiu Lan', title: 'Tabib Rohani', portrait: '/assets/portraits/char_cultivator.png' },
  { name: 'Kapten Lian', title: 'Komandan Istana', portrait: '/assets/portraits/char_general.png' },
];

const ARCHETYPES: { type: CustomerArchetype; mult: number; patience: number; weight: number }[] = [
  { type: 'Bangsawan Royal', mult: 1.28, patience: 110, weight: 20 },
  { type: 'Murid Sekte', mult: 1.04, patience: 95, weight: 35 },
  { type: 'Pedagang Pelit', mult: 0.88, patience: 78, weight: 25 },
  { type: 'Kolektor', mult: 1.38, patience: 88, weight: 20 },
];

const SUBSTAT_POOL: { key: SubStat['key']; label: string; min: number; max: number; suffix: string }[] = [
  { key: 'atk', label: 'ATK', min: 6, max: 16, suffix: '' },
  { key: 'def', label: 'DEF', min: 5, max: 14, suffix: '' },
  { key: 'hp', label: 'HP', min: 40, max: 110, suffix: '' },
  { key: 'crit', label: 'CRIT', min: 2, max: 6, suffix: '%' },
  { key: 'spd', label: 'SPD', min: 3, max: 9, suffix: '' },
  { key: 'bossDmg', label: 'Boss DMG', min: 4, max: 11, suffix: '%' },
  { key: 'lifesteal', label: 'Lifesteal', min: 2, max: 5, suffix: '%' },
];

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function getUpgradeCost(key: WorkshopKey, currentLevel: number): number {
  const meta = WORKSHOP_META[key];
  return Math.round(meta.baseCost * Math.pow(1.65, currentLevel - 1));
}

export function canAffordMaterials(
  materials: Record<MaterialId, number>,
  cost: Partial<Record<MaterialId, number>>,
): boolean {
  return (Object.entries(cost) as [MaterialId, number][]).every(([k, amt]) => (materials[k] ?? 0) >= amt);
}

export function rollForgeRarity(qualityScore: number, anvilLevel: number): RarityId {
  // qualityScore: 0..100
  const bonus = (anvilLevel - 1) * 4.5 + Math.max(0, qualityScore - 50) * 0.45;
  const r = Math.random() * 100 - bonus;
  if (qualityScore >= 88 && r < 4) return 'mythic';
  if (qualityScore >= 72 && r < 15) return 'legendary';
  if (r < 34) return 'epic';
  if (r < 68) return 'rare';
  return 'common';
}

export function createCraftedItem(
  blueprint: BlueprintDef,
  qualityScore: number,
  anvilLevel: number,
  forcedRarity?: RarityId,
): CraftedItem {
  const rarity = forcedRarity ?? rollForgeRarity(qualityScore, anvilLevel);
  const rMeta = RARITY_META[rarity];
  const statFactor = rMeta.statMult * (0.92 + (qualityScore / 100) * 0.16);

  const scaledBase: Stats = {};
  (Object.entries(blueprint.baseStats) as [keyof Stats, number][]).forEach(([k, v]) => {
    scaledBase[k] = Math.max(1, Math.round(v * statFactor));
  });

  // 1-3 random sub-stats depending on rarity
  const subCount = rarity === 'mythic' ? 3 : rarity === 'legendary' ? 3 : rarity === 'epic' ? 2 : 1;
  const available = [...SUBSTAT_POOL];
  const subStats: SubStat[] = [];
  for (let i = 0; i < subCount && available.length > 0; i++) {
    const idx = Math.floor(Math.random() * available.length);
    const pick = available.splice(idx, 1)[0];
    const mult = 1 + (blueprint.tier - 1) * 0.35 + (rarity === 'mythic' ? 0.55 : rarity === 'legendary' ? 0.35 : 0);
    subStats.push({
      key: pick.key,
      label: pick.label,
      value: Math.round(randInt(pick.min, pick.max) * mult),
      suffix: pick.suffix,
    });
  }

  const baseValue = Math.round(blueprint.basePrice * rMeta.priceMult * (0.95 + (qualityScore / 100) * 0.25));

  return {
    id: uid('itm'),
    blueprintId: blueprint.id,
    name: blueprint.name,
    setId: blueprint.setId,
    slot: blueprint.slot,
    tier: blueprint.tier,
    icon: blueprint.icon,
    tint: blueprint.tint,
    rarity,
    enhanceLevel: 0,
    enhancePity: 0,
    qualityScore: Math.round(qualityScore),
    baseStats: scaledBase,
    subStats,
    baseValue,
    locked: false,
    equippedBy: null,
    createdAt: Date.now(),
  };
}

export function getEnhanceMultiplier(level: number): number {
  let mult = 1 + level * 0.12;
  if (level >= 5) mult += 0.16;
  if (level >= 10) mult += 0.28;
  if (level >= 15) mult += 0.45;
  return mult;
}

export function getItemEffectiveStats(item: CraftedItem): Required<Stats> {
  const mult = getEnhanceMultiplier(item.enhanceLevel);
  const out: Required<Stats> = { atk: 0, def: 0, hp: 0, crit: 0, spd: 0, bossDmg: 0, lifesteal: 0 };
  (Object.entries(item.baseStats) as [keyof Stats, number][]).forEach(([k, v]) => {
    out[k] += Math.round(v * mult);
  });
  item.subStats.forEach((s) => {
    out[s.key] += Math.round(s.value * (1 + item.enhanceLevel * 0.05));
  });
  return out;
}

export function getItemPowerScore(item: CraftedItem): number {
  const s = getItemEffectiveStats(item);
  return Math.round(s.atk * 3.1 + s.def * 2.4 + s.hp * 0.45 + s.crit * 6 + s.spd * 2.5 + s.bossDmg * 5 + s.lifesteal * 7);
}

export function getEnhanceInfo(item: CraftedItem): {
  nextLevel: number;
  goldCost: number;
  stoneCost: number;
  baseChance: number;
  effectiveChance: number;
  isMilestone: boolean;
} {
  const nextLevel = Math.min(15, item.enhanceLevel + 1);
  const goldCost = Math.round((45 + item.tier * 35) * Math.pow(1.28, item.enhanceLevel));
  const stoneCost = Math.max(1, Math.floor(item.enhanceLevel / 3) + (item.tier >= 3 ? 2 : 1));
  let baseChance = 100;
  if (nextLevel > 5) {
    const table: Record<number, number> = {
      6: 82,
      7: 72,
      8: 62,
      9: 52,
      10: 44,
      11: 38,
      12: 32,
      13: 27,
      14: 22,
      15: 18,
    };
    baseChance = table[nextLevel] ?? 18;
  }
  const effectiveChance = Math.min(100, baseChance + item.enhancePity);
  const isMilestone = nextLevel === 5 || nextLevel === 10 || nextLevel === 15;
  return { nextLevel, goldCost, stoneCost, baseChance, effectiveChance, isMilestone };
}

export function getSalvageYield(item: CraftedItem, event: MarketEventDef): Partial<Record<MaterialId, number>> {
  const mult = event.salvageMult ?? 1;
  const rBonus = item.rarity === 'mythic' ? 4 : item.rarity === 'legendary' ? 3 : item.rarity === 'epic' ? 2 : 1;
  const out: Partial<Record<MaterialId, number>> = {
    iron_ore: Math.max(1, Math.round((1 + item.tier) * rBonus * mult)),
    enhance_stone: Math.max(1, Math.round((rBonus + Math.floor(item.enhanceLevel / 3)) * mult)),
  };
  if (item.tier >= 2) {
    out.jade_crystal = Math.max(1, Math.round(rBonus * 0.8 * mult));
  }
  if (item.tier >= 3) {
    out.demon_core = Math.max(1, Math.round(0.7 * rBonus * mult));
  }
  return out;
}

export function computeHeroStats(state: GameState, heroId: string): HeroComputedStats {
  const hero = HERO_MAP[heroId];
  const loadout = state.heroLoadouts[heroId] ?? {};
  const itemById = new Map(state.inventory.map((it) => [it.id, it]));

  let atk = hero.baseStats.atk;
  let def = hero.baseStats.def;
  let hp = hero.baseStats.hp;
  let crit = hero.baseStats.crit;
  let spd = hero.baseStats.spd;
  let bossDmg = 0;
  let lifesteal = 0;

  const setCounts: Record<SetId, number> = { ironwolf: 0, jadesovereign: 0, crimsonasura: 0 };

  SLOT_ORDER.forEach((slot) => {
    const id = loadout[slot];
    if (!id) return;
    const item = itemById.get(id);
    if (!item) return;
    const s = getItemEffectiveStats(item);
    atk += s.atk;
    def += s.def;
    hp += s.hp;
    crit += s.crit;
    spd += s.spd;
    bossDmg += s.bossDmg;
    lifesteal += s.lifesteal;
    setCounts[item.setId] += 1;
  });

  let atkPct = 0;
  let defPct = 0;
  let expeditionSpeedPct = 0;
  let rareDropPct = 0;
  const activeSets: HeroComputedStats['activeSets'] = [];

  SETS.forEach((setDef) => {
    const count = setCounts[setDef.id];
    if (count <= 0) return;
    const unlockedBonuses = setDef.bonuses.filter((b) => count >= b.pieces);
    unlockedBonuses.forEach((b) => {
      atkPct += b.atkPct ?? 0;
      defPct += b.defPct ?? 0;
      hp += b.hpFlat ?? 0;
      crit += b.critPct ?? 0;
      spd += b.spdPct ?? 0;
      bossDmg += b.bossDmgPct ?? 0;
      lifesteal += b.lifestealPct ?? 0;
      expeditionSpeedPct += b.expeditionSpeedPct ?? 0;
      rareDropPct += b.rareDropPct ?? 0;
    });
    activeSets.push({
      setId: setDef.id,
      name: setDef.name,
      count,
      color: setDef.color,
      unlockedBonuses,
    });
  });

  atk = Math.round(atk * (1 + atkPct / 100));
  def = Math.round(def * (1 + defPct / 100));
  const cp = Math.round(atk * 3.1 + def * 2.4 + hp * 0.48 + crit * 6.5 + spd * 2.6 + bossDmg * 5.2 + lifesteal * 7.5);

  return {
    atk,
    def,
    hp,
    crit,
    spd,
    bossDmg,
    lifesteal,
    expeditionSpeedPct,
    rareDropPct,
    cp,
    activeSets,
  };
}

export function getShopOfferPrice(item: CraftedItem, customer: Customer, state: GameState): number {
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  let price = item.baseValue * (1 + item.enhanceLevel * 0.18);
  price *= customer.priceMult;
  price *= 1 + (state.upgrades.rack - 1) * 0.08;
  price *= 1 + Math.min(0.35, state.reputation / 400);

  if (event.slotPriceMult?.[item.slot]) {
    price *= event.slotPriceMult[item.slot]!;
  }
  if (event.highTierMult && item.tier >= 2) {
    price *= event.highTierMult;
  }
  if (event.epicPriceMult && (item.rarity === 'epic' || item.rarity === 'legendary' || item.rarity === 'mythic')) {
    price *= event.epicPriceMult;
  }
  if (customer.requestedSlot === item.slot) {
    price *= 1.15;
  }
  if (customer.requestedSetId && customer.requestedSetId === item.setId) {
    price *= 1.2;
  }
  return Math.max(10, Math.round(price));
}

export function generateCustomer(state: GameState): Customer {
  const pick = CUSTOMER_POOL[randInt(0, CUSTOMER_POOL.length - 1)];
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
  const maxTier = state.day >= 5 ? 3 : state.day >= 2 ? 2 : 1;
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

export function buildExpedition(state: GameState, dungeonId: string, heroIds: string[]): ActiveExpedition {
  const dungeon = DUNGEON_MAP[dungeonId];
  let teamCp = 0;
  let speedBonus = 0;
  heroIds.forEach((hid) => {
    const st = computeHeroStats(state, hid);
    teamCp += st.cp;
    speedBonus += st.expeditionSpeedPct;
  });
  const ratio = teamCp / Math.max(1, dungeon.recommendedCp);
  const winChance = Math.max(20, Math.min(99, Math.round(ratio >= 1 ? 78 + (ratio - 1) * 32 : 25 + ratio * 53)));
  const durationSec = Math.max(15, Math.round(dungeon.durationSec * (1 - Math.min(0.45, speedBonus / 100))));

  const logs: ExpeditionLogEntry[] = [
    { atProgress: 5, text: `Regu (${heroIds.map((h) => HERO_MAP[h].name).join(', ')}) memasuki ${dungeon.name}.`, kind: 'info' },
    { atProgress: 28, text: dungeon.waves[0], kind: 'info' },
    { atProgress: 56, text: dungeon.waves[1], kind: 'crit' },
    { atProgress: 84, text: dungeon.waves[2], kind: 'boss' },
  ];

  return {
    id: uid('exp'),
    dungeonId,
    heroIds,
    teamCp,
    winChance,
    startedAt: Date.now(),
    durationMs: durationSec * 1000,
    completed: false,
    logs,
  };
}

export function resolveExpedition(state: GameState, exp: ActiveExpedition): ActiveExpedition {
  if (exp.completed) return exp;
  const dungeon = DUNGEON_MAP[exp.dungeonId];
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  let rareDropPct = event.rareDropBonusPct ?? 0;
  exp.heroIds.forEach((hid) => {
    rareDropPct += computeHeroStats(state, hid).rareDropPct;
  });

  const won = Math.random() * 100 <= exp.winChance;
  const rewardMult = won ? 1 : 0.4;
  const rewardGold = Math.round(randInt(dungeon.goldMin, dungeon.goldMax) * rewardMult);
  const rewardMaterials: Partial<Record<MaterialId, number>> = {};

  dungeon.drops.forEach((d) => {
    const chance = Math.min(1, d.chance * (1 + rareDropPct / 100));
    if (won ? Math.random() <= chance : Math.random() <= chance * 0.45) {
      rewardMaterials[d.materialId] = Math.max(1, Math.round(randInt(d.min, d.max) * rewardMult));
    }
  });

  return {
    ...exp,
    completed: true,
    won,
    rewardGold,
    rewardMaterials,
    logs: [
      ...exp.logs,
      {
        atProgress: 100,
        text: won ? `Kemenangan! Tim kembali membawa harta ${dungeon.name}.` : `Mundur taktis. Tim hanya menyelamatkan sebagian rampasan.`,
        kind: 'loot',
      },
    ],
  };
}

export function createInitialState(): GameState {
  const starterSword = createCraftedItem(BLUEPRINT_MAP['iw_weapon'], 78, 1, 'rare');
  starterSword.locked = false;

  const baseState: GameState = {
    version: 1,
    gold: 380,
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
    },
    inventory: [starterSword],
    mastery: {},
    customers: [],
    heroLoadouts: { kael: {}, vex: {}, lyra: {}, aurelia: {} },
    expeditions: [],
    upgrades: { furnace: 1, anvil: 1, rack: 1, apprentice: 1 },
    audio: { bgmVolume: 0.35, sfxVolume: 0.65, muted: false },
    stats: {
      totalForged: 1,
      totalSold: 0,
      totalExpeditions: 0,
      highestEnhance: 0,
    },
    lastSavedAt: Date.now(),
  };

  baseState.customers = [generateCustomer(baseState), generateCustomer(baseState), generateCustomer(baseState)];
  return baseState;
}

export function saveGameState(state: GameState): void {
  try {
    const payload: GameState = { ...state, lastSavedAt: Date.now() };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export function loadGameState(): { state: GameState; offlineReward: OfflineReward | null } {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { state: createInitialState(), offlineReward: null };
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || typeof parsed.gold !== 'number' || !parsed.materials) {
      return { state: createInitialState(), offlineReward: null };
    }
    const base = createInitialState();
    const state: GameState = {
      ...base,
      ...parsed,
      materials: { ...base.materials, ...parsed.materials },
      upgrades: { ...base.upgrades, ...parsed.upgrades },
      audio: { ...base.audio, ...parsed.audio },
      heroLoadouts: { ...base.heroLoadouts, ...parsed.heroLoadouts },
      stats: { ...base.stats, ...parsed.stats },
    };

    const elapsedSec = Math.floor((Date.now() - (state.lastSavedAt || Date.now())) / 1000);
    let offlineReward: OfflineReward | null = null;
    if (elapsedSec >= 60) {
      const cappedSec = Math.min(elapsedSec, 8 * 3600);
      const mins = cappedSec / 60;
      const appLv = state.upgrades.apprentice;
      const gold = Math.round(mins * (4 + appLv * 3.5));
      const iron = Math.max(1, Math.round(mins * (0.35 + appLv * 0.2)));
      const stone = Math.floor(mins / (appLv >= 3 ? 6 : 10));
      const mats: Partial<Record<MaterialId, number>> = { iron_ore: iron };
      if (stone > 0) mats.enhance_stone = stone;
      offlineReward = { secondsAway: cappedSec, gold, materials: mats };
    }
    return { state, offlineReward };
  } catch {
    return { state: createInitialState(), offlineReward: null };
  }
}
