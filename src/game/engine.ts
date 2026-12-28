import blueprintsData from '../data/blueprints.json';
import dungeonsData from '../data/dungeons.json';
import eventsData from '../data/events.json';
import heroesData from '../data/heroes.json';
import materialsData from '../data/materials.json';
import setsData from '../data/sets.json';
import type {
  AchievementDef,
  ActiveExpedition,
  BlackMarketOffer,
  BlueprintDef,
  CraftedItem,
  Customer,
  CustomerArchetype,
  DailyMission,
  DungeonDef,
  ExpeditionLogEntry,
  GameState,
  HeroComputedStats,
  HeroDef,
  MarketEventDef,
  MaterialDef,
  MaterialId,
  MissionKind,
  RarityId,
  SetDef,
  SetId,
  SlotId,
  Stats,
  SubStat,
  TitleDef,
  WorkshopKey,
  WorldBossState,
} from '../types';

export const SAVE_KEY = 'murim_forge_save_v1';
export const SAVE_BACKUP_KEY = 'murim_forge_save_v1_backup';
export const CURRENT_SCHEMA_VERSION = 2;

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
    desc: 'Memperlebar Golden Zone & +peluang kualitas tempa.',
    baseCost: 180,
    maxLevel: 5,
  },
  anvil: {
    name: 'Paron Obsidian',
    desc: 'Meningkatkan peluang Epic/Legendary/Mythic & +3% kualitas.',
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

// 24 unique Murim customer personas across the 4 portraits (prevents duplicate names/portraits in queue)
const CUSTOMER_POOL = [
  { name: 'Wei Long', title: 'Pengawal Menara Barat', portrait: '/assets/portraits/char_swordsman.png' },
  { name: 'Jin Feng', title: 'Pendekar Bebas', portrait: '/assets/portraits/char_swordsman.png' },
  { name: 'Zhao Wu', title: 'Tetua Pedang Besi', portrait: '/assets/portraits/char_swordsman.png' },
  { name: 'Bai Han', title: 'Ksatria Kabut Utara', portrait: '/assets/portraits/char_swordsman.png' },
  { name: 'Gu Chen', title: 'Pengembara Bilah Hitam', portrait: '/assets/portraits/char_swordsman.png' },
  { name: 'Li Xuan', title: 'Kapten Sekte Langit', portrait: '/assets/portraits/char_swordsman.png' },
  { name: 'Shen Yue', title: 'Bayangan Paviliun', portrait: '/assets/portraits/char_assassin.png' },
  { name: 'Xiao Hei', title: 'Mata-Mata Sekte', portrait: '/assets/portraits/char_assassin.png' },
  { name: 'Mo Ying', title: 'Pembunuh Bulan Sabit', portrait: '/assets/portraits/char_assassin.png' },
  { name: 'Ye Feng', title: 'Kurir Malam Giok', portrait: '/assets/portraits/char_assassin.png' },
  { name: 'Rui Xie', title: 'Pemburu Buronan', portrait: '/assets/portraits/char_assassin.png' },
  { name: 'Tang Jiu', title: 'Ahli Jarum Beracun', portrait: '/assets/portraits/char_assassin.png' },
  { name: 'Mei Lin', title: 'Utusan Gunung Giok', portrait: '/assets/portraits/char_cultivator.png' },
  { name: 'Qiu Lan', title: 'Tabib Rohani', portrait: '/assets/portraits/char_cultivator.png' },
  { name: 'Su Wan', title: 'Pendeta Alkimia', portrait: '/assets/portraits/char_cultivator.png' },
  { name: 'Hua Yao', title: 'Penjaga Formasi', portrait: '/assets/portraits/char_cultivator.png' },
  { name: 'Ning Xue', title: 'Sarjana Qi Zamrud', portrait: '/assets/portraits/char_cultivator.png' },
  { name: 'Yu Zhen', title: 'Sastrawati Pedang', portrait: '/assets/portraits/char_cultivator.png' },
  { name: 'Jenderal Hua', title: 'Panglima Perbatasan', portrait: '/assets/portraits/char_general.png' },
  { name: 'Kapten Lian', title: 'Komandan Istana', portrait: '/assets/portraits/char_general.png' },
  { name: 'Nyonya Feng', title: 'Bangsawan Selatan', portrait: '/assets/portraits/char_general.png' },
  { name: 'Surya Wei', title: 'Inspektur Kekaisaran', portrait: '/assets/portraits/char_general.png' },
  { name: 'Panglima Qin', title: 'Penjaga Gerbang Emas', portrait: '/assets/portraits/char_general.png' },
  { name: 'Laksamana Mei', title: 'Penguasa Sungai Merah', portrait: '/assets/portraits/char_general.png' },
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

export const TITLES: TitleDef[] = [
  { id: 'apprentice_smith', name: 'Pandai Besi Muda', bonusLabel: '+4% Gold Toko', goldPct: 4, color: '#94a3b8' },
  { id: 'blade_merchant', name: 'Saudagar Bilah', bonusLabel: '+8% Gold Toko', goldPct: 8, color: '#fbbf24' },
  { id: 'jade_artisan', name: 'Empu Giok', bonusLabel: '+5% Luck Craft', craftLuckPct: 5, color: '#10b981' },
  { id: 'star_enhancer', name: 'Penempa Bintang', bonusLabel: '+6% CP Regu', cpPct: 6, color: '#38bdf8' },
  { id: 'abyss_breaker', name: 'Penakluk Abyss', bonusLabel: '+10% CP Regu', cpPct: 10, color: '#c084fc' },
  { id: 'demon_slayer_smith', name: 'Empu Iblis Langit', bonusLabel: '+12% Gold, +6% Luck', goldPct: 12, craftLuckPct: 6, color: '#fb7185' },
  { id: 'grandmaster_pass', name: 'Grandmaster Murim', bonusLabel: '+10% Gold, +8% CP', goldPct: 10, cpPct: 8, color: '#f59e0b' },
];

export const TITLE_MAP = Object.fromEntries(TITLES.map((t) => [t.id, t])) as Record<string, TitleDef>;

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'forge_10', name: 'Bara Pertama', desc: 'Tempa total 10 item di bengkel.', titleId: 'apprentice_smith', rewardGold: 220, target: 10, metric: 'forged' },
  { id: 'sell_10', name: 'Lidah Emas', desc: 'Jual total 10 item di toko.', titleId: 'blade_merchant', rewardGold: 260, target: 10, metric: 'sold' },
  { id: 'enh_5', name: 'Aura +5', desc: 'Capai penguatan +5 pada satu item.', titleId: 'star_enhancer', rewardGold: 300, target: 5, metric: 'enhance' },
  { id: 'enh_10', name: 'Cahaya Giok +10', desc: 'Capai penguatan +10 pada satu item.', titleId: 'jade_artisan', rewardGold: 650, target: 10, metric: 'enhance' },
  { id: 'exp_5', name: 'Komandan Ekspedisi', desc: 'Selesaikan 5 ekspedisi dungeon.', titleId: 'jade_artisan', rewardGold: 350, target: 5, metric: 'expeditions' },
  { id: 'abyss_10', name: 'Pemecah Menara', desc: 'Taklukkan Lantai 10 Menara Abyss.', titleId: 'abyss_breaker', rewardGold: 800, target: 10, metric: 'abyss' },
  { id: 'boss_50k', name: 'Pemburu Tian Mo', desc: 'Catat 50.000 total damage ke World Boss.', titleId: 'demon_slayer_smith', rewardGold: 1200, target: 50000, metric: 'bossDamage' },
];

export const LOGIN_REWARDS_7D: { day: number; label: string; gold: number; materials?: Partial<Record<MaterialId, number>>; stabilizer?: number; reforge?: number; epicChest?: boolean }[] = [
  { day: 1, label: '150g + 6 Besi', gold: 150, materials: { iron_ore: 6 } },
  { day: 2, label: '220g + 3 Batu+', gold: 220, materials: { enhance_stone: 3 } },
  { day: 3, label: '300g + 3 Giok', gold: 300, materials: { jade_crystal: 3 } },
  { day: 4, label: '380g + 1 Scroll + 1 Reforge', gold: 380, materials: { blueprint_scroll: 1 }, reforge: 1 },
  { day: 5, label: '500g + 1 Stabilizer', gold: 500, stabilizer: 1, materials: { enhance_stone: 4 } },
  { day: 6, label: '650g + 2 Inti Iblis', gold: 650, materials: { demon_core: 2, jade_crystal: 2 } },
  { day: 7, label: '1000g + Peti Epic+ + 2 Phoenix', gold: 1000, materials: { phoenix_ingot: 2 }, stabilizer: 1, epicChest: true },
];

export const FORGE_PASS_MAX_LEVEL = 30;

export function getForgePassReward(level: number): {
  label: string;
  gold: number;
  stones: number;
  stabilizer?: number;
  reforge?: number;
  titleId?: string;
} {
  if (level === 30) return { label: '2500g + Gelar Grandmaster', gold: 2500, stones: 10, stabilizer: 2, reforge: 2, titleId: 'grandmaster_pass' };
  if (level % 10 === 0) return { label: `${level * 45}g + 1 Stabilizer`, gold: level * 45, stones: 4, stabilizer: 1, reforge: 1 };
  if (level % 5 === 0) return { label: `${level * 30}g + 1 Reforge`, gold: level * 30, stones: 3, reforge: 1 };
  return { label: `${80 + level * 15}g + 1 Batu+`, gold: 80 + level * 15, stones: 1 };
}

export function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getReputationLevel(rep: number): number {
  if (rep >= 600) return 8;
  if (rep >= 420) return 7;
  if (rep >= 280) return 6;
  if (rep >= 190) return 5;
  if (rep >= 120) return 4;
  if (rep >= 65) return 3;
  if (rep >= 25) return 2;
  return 1;
}

export function isTierUnlocked(state: GameState, tier: number): { unlocked: boolean; reason: string } {
  if (tier <= 1) return { unlocked: true, reason: '' };
  const repLv = getReputationLevel(state.reputation);
  // Preserve legacy access if a migrated v1 player already owns/mastered higher-tier items
  const hasLegacyItem = state.inventory.some((it) => it.tier >= tier);
  const hasLegacyMastery = BLUEPRINTS.some((bp) => bp.tier >= tier && (state.mastery[bp.id] ?? 0) > 0);
  if (tier === 2) {
    if (repLv >= 3 || (state.clearedDungeons.crypt_iron ?? 0) > 0 || hasLegacyItem || hasLegacyMastery) {
      return { unlocked: true, reason: '' };
    }
    return { unlocked: false, reason: 'Butuh Rep Lv.3 (65 Rep) atau taklukkan Crypt of Iron' };
  }
  if (repLv >= 6 || (state.clearedDungeons.jade_pagoda ?? 0) > 0 || hasLegacyItem || hasLegacyMastery) {
    return { unlocked: true, reason: '' };
  }
  return { unlocked: false, reason: 'Butuh Rep Lv.6 (280 Rep) atau taklukkan Jade Pagoda' };
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function getActiveTitle(state: GameState): TitleDef | null {
  if (!state.activeTitleId) return null;
  return TITLE_MAP[state.activeTitleId] ?? null;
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

/** Tighter early progression curve: Legendary/Mythic feel genuinely special at low workshop levels */
export function rollForgeRarity(
  qualityScore: number,
  anvilLevel: number,
  furnaceLevel = 1,
  luckBonusPct = 0,
): RarityId {
  const upgradeBonus = (anvilLevel - 1) * 2.8 + (furnaceLevel - 1) * 1.2 + luckBonusPct;
  const accuracyBonus = Math.max(0, qualityScore - 60) * 0.3;
  const roll = Math.random() * 100 - upgradeBonus - accuracyBonus * 0.4;

  const mythicThresh = qualityScore >= 94 ? 1.2 + (anvilLevel - 1) * 0.9 : -1;
  const legThresh = qualityScore >= 82 ? 5.2 + (anvilLevel - 1) * 2.1 : 1.0;
  const epicThresh = 19 + (anvilLevel - 1) * 3.0;
  const rareThresh = 52 + (anvilLevel - 1) * 2.5;

  if (roll < mythicThresh) return 'mythic';
  if (roll < legThresh) return 'legendary';
  if (roll < epicThresh) return 'epic';
  if (roll < rareThresh) return 'rare';
  return 'common';
}

export function createCraftedItem(
  blueprint: BlueprintDef,
  qualityScore: number,
  anvilLevel: number,
  forcedRarity?: RarityId,
  furnaceLevel = 1,
  luckBonusPct = 0,
): CraftedItem {
  const rarity = forcedRarity ?? rollForgeRarity(qualityScore, anvilLevel, furnaceLevel, luckBonusPct);
  const rMeta = RARITY_META[rarity];
  const statFactor = rMeta.statMult * (0.92 + (qualityScore / 100) * 0.16);

  const scaledBase: Stats = {};
  (Object.entries(blueprint.baseStats) as [keyof Stats, number][]).forEach(([k, v]) => {
    scaledBase[k] = Math.max(1, Math.round(v * statFactor));
  });

  const subStats = rollSubStats(blueprint.tier, rarity);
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

export function rollSubStats(tier: number, rarity: RarityId): SubStat[] {
  const subCount = rarity === 'mythic' ? 3 : rarity === 'legendary' ? 3 : rarity === 'epic' ? 2 : 1;
  const available = [...SUBSTAT_POOL];
  const subStats: SubStat[] = [];
  for (let i = 0; i < subCount && available.length > 0; i++) {
    const idx = Math.floor(Math.random() * available.length);
    const pick = available.splice(idx, 1)[0];
    const mult = 1 + (tier - 1) * 0.35 + (rarity === 'mythic' ? 0.55 : rarity === 'legendary' ? 0.35 : 0);
    subStats.push({
      key: pick.key,
      label: pick.label,
      value: Math.round(randInt(pick.min, pick.max) * mult),
      suffix: pick.suffix,
    });
  }
  return subStats;
}

export function reforgeItemSubStats(item: CraftedItem): CraftedItem {
  return { ...item, subStats: rollSubStats(item.tier, item.rarity) };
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
  (item.subStats ?? []).forEach((s) => {
    out[s.key] += Math.round(s.value * (1 + item.enhanceLevel * 0.05));
  });
  return out;
}

export function getItemPowerScore(item: CraftedItem): number {
  const s = getItemEffectiveStats(item);
  return Math.round(s.atk * 3.1 + s.def * 2.4 + s.hp * 0.45 + s.crit * 6 + s.spd * 2.5 + s.bossDmg * 5 + s.lifesteal * 7);
}

export function getEnhanceInfo(
  item: CraftedItem,
  useStabilizer = false,
): {
  nextLevel: number;
  goldCost: number;
  stoneCost: number;
  baseChance: number;
  effectiveChance: number;
  stabilizerAllowed: boolean;
  isMilestone: boolean;
} {
  const nextLevel = Math.min(15, item.enhanceLevel + 1);
  const goldCost = Math.round((45 + item.tier * 35) * Math.pow(1.28, item.enhanceLevel));
  const stoneCost = Math.max(1, Math.floor(item.enhanceLevel / 3) + (item.tier >= 3 ? 2 : 1));
  let baseChance = 100;
  if (nextLevel > 5) {
    const table: Record<number, number> = {
      6: 82, 7: 72, 8: 62, 9: 52, 10: 44,
      11: 38, 12: 32, 13: 27, 14: 22, 15: 18,
    };
    baseChance = table[nextLevel] ?? 18;
  }
  const stabilizerAllowed = nextLevel >= 10;
  const stabBonus = useStabilizer && stabilizerAllowed ? 18 : 0;
  const effectiveChance = Math.min(100, baseChance + (item.enhancePity ?? 0) + stabBonus);
  const isMilestone = nextLevel === 5 || nextLevel === 10 || nextLevel === 15;
  return { nextLevel, goldCost, stoneCost, baseChance, effectiveChance, stabilizerAllowed, isMilestone };
}

export function getSalvageYield(item: CraftedItem, event: MarketEventDef): Partial<Record<MaterialId, number>> {
  const mult = event.salvageMult ?? 1;
  const rBonus = item.rarity === 'mythic' ? 4 : item.rarity === 'legendary' ? 3 : item.rarity === 'epic' ? 2 : 1;
  const out: Partial<Record<MaterialId, number>> = {
    iron_ore: Math.max(1, Math.round((1 + item.tier) * rBonus * mult)),
    enhance_stone: Math.max(1, Math.round((rBonus + Math.floor(item.enhanceLevel / 3)) * mult)),
  };
  if (item.tier >= 2) out.jade_crystal = Math.max(1, Math.round(rBonus * 0.8 * mult));
  if (item.tier >= 3) out.demon_core = Math.max(1, Math.round(0.7 * rBonus * mult));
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

  const titleCpPct = getActiveTitle(state)?.cpPct ?? 0;
  atk = Math.round(atk * (1 + atkPct / 100));
  def = Math.round(def * (1 + defPct / 100));
  const rawCp = atk * 3.1 + def * 2.4 + hp * 0.48 + crit * 6.5 + spd * 2.6 + bossDmg * 5.2 + lifesteal * 7.5;
  const cp = Math.round(rawCp * (1 + titleCpPct / 100));

  return { atk, def, hp, crit, spd, bossDmg, lifesteal, expeditionSpeedPct, rareDropPct, cp, activeSets };
}

export function getTotalRosterCp(state: GameState): number {
  return HEROES.reduce((sum, h) => sum + computeHeroStats(state, h.id).cp, 0);
}

export function getShopOfferPrice(item: CraftedItem, customer: Customer, state: GameState): number {
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  let price = item.baseValue * (1 + item.enhanceLevel * 0.18);
  price *= customer.priceMult;
  price *= 1 + (state.upgrades.rack - 1) * 0.08;
  price *= 1 + Math.min(0.35, state.reputation / 400);
  price *= 1 + (getActiveTitle(state)?.goldPct ?? 0) / 100;

  if (event.slotPriceMult?.[item.slot]) price *= event.slotPriceMult[item.slot]!;
  if (event.highTierMult && item.tier >= 2) price *= event.highTierMult;
  if (event.epicPriceMult && (item.rarity === 'epic' || item.rarity === 'legendary' || item.rarity === 'mythic')) {
    price *= event.epicPriceMult;
  }
  if (customer.requestedSlot === item.slot) price *= 1.15;
  if (customer.requestedSetId && customer.requestedSetId === item.setId) price *= 1.2;
  return Math.max(10, Math.round(price));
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

// === ENDLESS ABYSS TOWER (1–100+) ===
export function getAbyssFloorInfo(floor: number): {
  floor: number;
  isBoss: boolean;
  enemyName: string;
  enemyCp: number;
  rewardGold: number;
  rewardStones: number;
  rewardReforge: number;
  rewardStabilizer: number;
  rareMat?: MaterialId;
  rareQty?: number;
} {
  const isBoss = floor % 5 === 0;
  // Smooth exponential scaling: Floor 1 = 500 CP, Floor 100 ~= 512,000+ CP
  const enemyCp = Math.round(500 * Math.pow(1.0725, floor - 1) * (isBoss ? 1.22 : 1));
  const bossNames = ['Raja Tulang Besi', 'Naga Giok Kelam', 'Panglima Bara', 'Kaisar Asura', 'Iblis Void'];
  const mobNames = ['Penjaga Abyss', 'Bayangan Menara', 'Roh Pedang Retak', 'Kultivator Sesat'];
  const enemyName = isBoss
    ? `${bossNames[Math.floor((floor / 5) - 1) % bossNames.length]} (Lt. ${floor})`
    : `${mobNames[floor % mobNames.length]} Lt. ${floor}`;
  return {
    floor,
    isBoss,
    enemyName,
    enemyCp,
    rewardGold: Math.round((75 + floor * 28) * (isBoss ? 2.4 : 1)),
    rewardStones: isBoss ? 3 + Math.floor(floor / 15) : 1 + Math.floor(floor / 25),
    rewardReforge: isBoss ? 1 : 0,
    rewardStabilizer: isBoss && floor % 10 === 0 ? 1 : 0,
    rareMat: isBoss ? (floor >= 15 ? 'phoenix_ingot' : floor >= 5 ? 'demon_core' : 'jade_crystal') : undefined,
    rareQty: isBoss ? 1 + Math.floor(floor / 20) : 0,
  };
}

export function runAbyssBattle(
  state: GameState,
  floor: number,
  heroIds: string[],
): {
  won: boolean;
  isFirstClear: boolean;
  logs: string[];
  rewardGold: number;
  rewardStones: number;
  rewardReforge: number;
  rewardStabilizer: number;
  rareMat?: MaterialId;
  rareQty?: number;
} {
  const info = getAbyssFloorInfo(floor);
  let teamCp = 0;
  let teamBossDmg = 0;
  let teamLifesteal = 0;
  heroIds.forEach((hid) => {
    const s = computeHeroStats(state, hid);
    teamCp += s.cp;
    teamBossDmg += s.bossDmg;
    teamLifesteal += s.lifesteal;
  });

  const effectiveTeamCp = Math.round(
    teamCp * (info.isBoss ? 1 + Math.min(0.8, teamBossDmg / 100) : 1) * (1 + Math.min(0.35, teamLifesteal / 100)),
  );
  const ratio = effectiveTeamCp / Math.max(1, info.enemyCp);
  const winChance = ratio >= 1.1 ? 99 : ratio >= 0.9 ? 78 : ratio >= 0.7 ? 45 : 15;
  const won = Math.random() * 100 <= winChance;
  const isFirstClear = won && floor > state.abyssTower.highestFloor;

  const names = heroIds.map((h) => HERO_MAP[h].name).join(', ');
  const logs = [
    `[${info.enemyName}] Regu (${names}) — CP Efektif ${effectiveTeamCp.toLocaleString('id-ID')} vs ${info.enemyCp.toLocaleString('id-ID')}.`,
    `Ronde 1: Gelombang qi bertabrakan! ${heroIds.map((h) => HERO_MAP[h].name)[0]} membuka serangan.`,
    info.isBoss
      ? `Ronde 2: ${info.enemyName} melepaskan aura merah (Boss DMG +${teamBossDmg}%, Lifesteal +${teamLifesteal}%).`
      : `Ronde 2: Regu menekan pertahanan lawan dengan kombo cepat.`,
    won
      ? `VICTORY! ${info.enemyName} tumbang.${isFirstClear ? ' [FIRST CLEAR BONUS!]' : ''}`
      : `DEFEAT! Regu dipaksa mundur dari Lantai ${floor}. Perkuat gear +15 atau susun Set Bonus!`,
  ];

  const mult = isFirstClear ? 1.6 : won ? 0.55 : 0;
  return {
    won,
    isFirstClear,
    logs,
    rewardGold: Math.round(info.rewardGold * mult),
    rewardStones: won ? Math.max(1, Math.round(info.rewardStones * (isFirstClear ? 1 : 0.5))) : 0,
    rewardReforge: isFirstClear ? info.rewardReforge : 0,
    rewardStabilizer: isFirstClear ? info.rewardStabilizer : 0,
    rareMat: isFirstClear ? info.rareMat : undefined,
    rareQty: isFirstClear ? info.rareQty : 0,
  };
}

// === LIVE-OPS HELPERS ===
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
      id: 'bm_stab',
      label: 'Enhancement Stabilizer',
      desc: '+18% peluang sukses untuk penguatan +10 hingga +15.',
      icon: '/assets/icons/mat_enhance_stone.png',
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
      icon: '/assets/icons/mat_jade_crystal.png',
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
      icon: '/assets/icons/mat_demon_core.png',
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
      icon: '/assets/icons/mat_phoenix_ingot.png',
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
      icon: '/assets/icons/mat_blueprint_scroll.png',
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
      icon: '/assets/icons/crimsonasura_amulet.png',
      kind: 'chest',
      qty: 1,
      price: Math.round(520 * scale),
      stock: 1,
      badge: 'HOT',
    },
  ];
}

export function createInitialWorldBoss(cycleId = 1): WorldBossState {
  const names = [
    { name: 'Tian Mo — Iblis Langit', title: 'Penguasa Gerhana Merah' },
    { name: 'Chi Yan — Naga Bara', title: 'Penjaga Tungku Abadi' },
    { name: 'Xue Wang — Raja Abyss', title: 'Pemakan Pedang Pusaka' },
  ];
  const pick = names[(cycleId - 1) % names.length];
  const maxHp = 5000000;
  return {
    cycleId,
    name: pick.name,
    title: pick.title,
    maxHp,
    currentHp: maxHp - 420000,
    endsAt: Date.now() + 30 * 60 * 1000, // 30-min cyclical boss window
    attacksLeft: 3,
    maxAttacks: 3,
    playerDamage: 0,
    claimedCycle: false,
    rivalDamages: [
      { name: 'Sekte Kunlun', sect: 'Gunung Suci', damage: 185000 },
      { name: 'Bengkel Naga Hitam', sect: 'Utara', damage: 124000 },
      { name: 'Paviliun Giok', sect: 'Timur', damage: 82000 },
      { name: 'Lembah Besi', sect: 'Barat', damage: 29000 },
    ],
  };
}

export function sanitizeItem(raw: Partial<CraftedItem>): CraftedItem {
  const bp = (raw.blueprintId && BLUEPRINT_MAP[raw.blueprintId]) || BLUEPRINTS[0];
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid('itm'),
    blueprintId: bp.id,
    name: typeof raw.name === 'string' ? raw.name : bp.name,
    setId: raw.setId && SET_MAP[raw.setId] ? raw.setId : bp.setId,
    slot: raw.slot && SLOT_LABELS[raw.slot] ? raw.slot : bp.slot,
    tier: typeof raw.tier === 'number' ? raw.tier : bp.tier,
    icon: typeof raw.icon === 'string' ? raw.icon : bp.icon,
    tint: raw.tint === 'jade' ? 'jade' : bp.tint,
    rarity: raw.rarity && RARITY_META[raw.rarity] ? raw.rarity : 'common',
    enhanceLevel: typeof raw.enhanceLevel === 'number' ? Math.max(0, Math.min(15, raw.enhanceLevel)) : 0,
    enhancePity: typeof raw.enhancePity === 'number' ? Math.max(0, Math.min(100, raw.enhancePity)) : 0,
    qualityScore: typeof raw.qualityScore === 'number' ? raw.qualityScore : 70,
    baseStats: raw.baseStats && typeof raw.baseStats === 'object' ? raw.baseStats : bp.baseStats,
    subStats: Array.isArray(raw.subStats) ? raw.subStats : [],
    baseValue: typeof raw.baseValue === 'number' ? raw.baseValue : bp.basePrice,
    locked: Boolean(raw.locked),
    equippedBy: typeof raw.equippedBy === 'string' ? raw.equippedBy : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
  };
}

export function createInitialState(): GameState {
  const starterSword = createCraftedItem(BLUEPRINT_MAP['iw_weapon'], 78, 1, 'rare');
  starterSword.locked = false;
  const today = getTodayKey();
  const now = Date.now();

  const baseState: GameState = {
    version: 2,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    savedAt: now,
    workshopName: 'Bengkel Bara Murim',
    activeTitleId: null,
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
    consumables: {
      stabilizer: 1,
      reforgeCrystal: 1,
    },
    inventory: [starterSword],
    mastery: {},
    clearedDungeons: {},
    customers: [],
    heroLoadouts: { kael: {}, vex: {}, lyra: {}, aurelia: {} },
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
      history: [],
    },
    blackMarket: {
      nextRestockAt: now + 3 * 60 * 1000,
      offers: generateBlackMarketOffers(1),
    },
    uiPrefs: {
      showTicker: true,
    },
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
