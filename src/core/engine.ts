import blueprintsData from '../data/blueprints.json';
import dungeonsData from '../data/dungeons.json';
import eventsData from '../data/events.json';
import heroesData from '../data/heroes.json';
import materialsData from '../data/materials.json';
import potionsData from '../data/potions.json';
import setsData from '../data/sets.json';
import type {
  AchievementDef,
  ActiveExpedition,
  AutomationSettings,
  BatchForgeSummary,
  BlackMarketOffer,
  BlueprintDef,
  CraftedItem,
  Customer,
  CustomerArchetype,
  DailyMission,
  DungeonDef,
  ExpeditionLogEntry,
  GameState,
  GemKind,
  HeroAwakeningEntry,
  HeroComputedStats,
  HeroDef,
  InboxMail,
  MarketEventDef,
  MaterialDef,
  MaterialId,
  MissionKind,
  PotionDef,
  PotionId,
  RarityId,
  RelicPullResult,
  SetDef,
  SetId,
  SlotId,
  SpiritGem,
  SquadId,
  SquadState,
  Stats,
  SubStat,
  TitleDef,
  WorkshopKey,
  WorldBossState,
} from './types';

export const SAVE_KEY = 'murim_forge_save_v1';
export const SAVE_BACKUP_KEY = 'murim_forge_save_v1_backup';
export const SAVE_V2_BACKUP_KEY = 'murim_forge_save_v2_backup';
export const SAVE_V3_BACKUP_KEY = 'murim_forge_save_v3_backup';
export const SAVE_V4_BACKUP_KEY = 'murim_forge_save_v4_backup';
export const SAVE_V5_BACKUP_KEY = 'murim_forge_save_v5_backup';
export const CURRENT_SCHEMA_VERSION = 6;

export const ITEM_ICONS = {
  qi_pill: '/assets/icons/items/item_qi_pill.png',
  dragon_elixir: '/assets/icons/items/item_dragon_elixir.png',
  luck_elixir: '/assets/icons/items/item_luck_elixir.png',
  merchant_elixir: '/assets/icons/items/item_merchant_elixir.png',
  stabilizer: '/assets/icons/items/item_stabilizer.png',
  relic_chest: '/assets/icons/items/item_relic_chest.png',
} as const;

/** Formats durations cleanly: 9267 -> "2j 34m", 245 -> "4m 05d", 38 -> "38d" */
export function formatDurationCompact(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  if (sec >= 3600) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return `${h}j ${m}m`;
  }
  if (sec >= 60) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${String(s).padStart(2, '0')}d`;
  }
  return `${sec}d`;
}

export const MATERIALS = materialsData as MaterialDef[];
export const POTIONS = potionsData as PotionDef[];
export const SETS = setsData as SetDef[];
export const BLUEPRINTS = blueprintsData as BlueprintDef[];
export const HEROES = heroesData as HeroDef[];
export const DUNGEONS = dungeonsData as DungeonDef[];
export const MARKET_EVENTS = eventsData as MarketEventDef[];

export const MATERIAL_MAP = Object.fromEntries(MATERIALS.map((m) => [m.id, m])) as Record<MaterialId, MaterialDef>;
export const MATERIAL_SOURCES: Record<MaterialId, { source: string; targetTab: 'shop' | 'expedition' }> = {
  iron_ore: { source: 'Beli di Toko Bahan / Drop Crypt of Iron', targetTab: 'shop' },
  jade_crystal: { source: 'Beli di Toko Bahan / Drop Jade Pagoda', targetTab: 'shop' },
  demon_core: { source: 'Drop Jade Pagoda, Asura Abyss & Black Market', targetTab: 'expedition' },
  enhance_stone: { source: 'Beli di Toko Bahan / Semua Dungeon & Misi', targetTab: 'shop' },
  blueprint_scroll: { source: 'Beli di Toko Bahan / Drop Dungeon & Black Market', targetTab: 'shop' },
  phoenix_ingot: { source: 'Drop Asura Abyss, World Boss & Black Market', targetTab: 'expedition' },
  dragon_scale: { source: 'Drop Dragon Sanctum (T4) & Pasar Lelang', targetTab: 'expedition' },
  celestial_essence: { source: 'Drop Sovereign Void (T5) & Pasar Lelang', targetTab: 'expedition' },
};
export const POTION_MAP = Object.fromEntries(POTIONS.map((p) => [p.id, p])) as Record<PotionId, PotionDef>;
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
  if (rep >= 2600) return 15;
  if (rep >= 2200) return 14;
  if (rep >= 1800) return 13;
  if (rep >= 1450) return 12;
  if (rep >= 1200) return 11;
  if (rep >= 980) return 10;
  if (rep >= 780) return 9;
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
  const hasLegacyItem = state.inventory.some((it) => it.tier >= tier);
  const hasLegacyMastery = BLUEPRINTS.some((bp) => bp.tier >= tier && (state.mastery[bp.id] ?? 0) > 0);
  if (tier === 2) {
    if (repLv >= 3 || (state.clearedDungeons.crypt_iron ?? 0) > 0 || hasLegacyItem || hasLegacyMastery) {
      return { unlocked: true, reason: '' };
    }
    return { unlocked: false, reason: 'Butuh Rep Lv.3 (65 Rep) atau taklukkan Crypt of Iron' };
  }
  if (tier === 3) {
    if (repLv >= 6 || (state.clearedDungeons.jade_pagoda ?? 0) > 0 || hasLegacyItem || hasLegacyMastery) {
      return { unlocked: true, reason: '' };
    }
    return { unlocked: false, reason: 'Butuh Rep Lv.6 (280 Rep) atau taklukkan Jade Pagoda' };
  }
  if (tier === 4) {
    if (repLv >= 7 || state.abyssTower.highestFloor >= 30 || hasLegacyItem || hasLegacyMastery) {
      return { unlocked: true, reason: '' };
    }
    return { unlocked: false, reason: 'Butuh Rep Lv.7 (420 Rep) atau Abyss Lt.30' };
  }
  if (repLv >= 12 || state.abyssTower.highestFloor >= 60 || hasLegacyItem || hasLegacyMastery) {
    return { unlocked: true, reason: '' };
  }
  return { unlocked: false, reason: 'Butuh Rep Lv.12 (1.450 Rep) atau Abyss Lt.60' };
}

// === MULTI-SQUAD (REGU 1–3, 12 HEROES) ===
export const SQUAD_UNLOCK_CONFIG: Record<
  SquadId,
  { name: string; reqRepLv: number; reqFloor: number; goldCost: number; defaultHeroIds: string[] }
> = {
  1: {
    name: 'Regu 1',
    reqRepLv: 1,
    reqFloor: 0,
    goldCost: 0,
    defaultHeroIds: ['kael', 'vex', 'lyra', 'aurelia'],
  },
  2: {
    name: 'Regu 2',
    reqRepLv: 5,
    reqFloor: 20,
    goldCost: 25000,
    defaultHeroIds: ['shen_lei', 'yue_ying', 'qing_yun', 'tie_shan'],
  },
  3: {
    name: 'Regu 3',
    reqRepLv: 10,
    reqFloor: 50,
    goldCost: 150000,
    defaultHeroIds: ['xue_ling', 'mo_yan', 'bing_xin', 'long_di'],
  },
};

export function createDefaultSquads(seedAutoRaid = false, seedDungeonId = 'crypt_iron'): SquadState[] {
  return [
    {
      id: 1,
      name: 'Regu 1',
      unlocked: true,
      heroIds: [...SQUAD_UNLOCK_CONFIG[1].defaultHeroIds],
      autoRaid: seedAutoRaid,
      autoRaidDungeonId: seedDungeonId,
    },
    {
      id: 2,
      name: 'Regu 2',
      unlocked: false,
      heroIds: [...SQUAD_UNLOCK_CONFIG[2].defaultHeroIds],
      autoRaid: false,
      autoRaidDungeonId: 'jade_pagoda',
    },
    {
      id: 3,
      name: 'Regu 3',
      unlocked: false,
      heroIds: [...SQUAD_UNLOCK_CONFIG[3].defaultHeroIds],
      autoRaid: false,
      autoRaidDungeonId: 'dragon_sanctum',
    },
  ];
}

export function canUnlockSquad(state: GameState, squadId: 2 | 3): { ok: boolean; reason: string } {
  const cfg = SQUAD_UNLOCK_CONFIG[squadId];
  const repLv = getReputationLevel(state.reputation);
  const reqMet = repLv >= cfg.reqRepLv || state.abyssTower.highestFloor >= cfg.reqFloor;
  if (!reqMet) {
    return { ok: false, reason: `Butuh Rep Lv.${cfg.reqRepLv} atau Abyss Lt.${cfg.reqFloor}` };
  }
  if (state.gold < cfg.goldCost) {
    return { ok: false, reason: `Butuh ${cfg.goldCost.toLocaleString('id-ID')}g` };
  }
  return { ok: true, reason: '' };
}

export function getMaxBatchCraftCount(
  materials: Record<MaterialId, number>,
  blueprint: BlueprintDef,
  cap = 100,
): number {
  let max = cap;
  (Object.entries(blueprint.materials) as [MaterialId, number][]).forEach(([mid, amt]) => {
    if (amt <= 0) return;
    const have = Math.floor(materials[mid] ?? 0);
    max = Math.min(max, Math.floor(have / amt));
  });
  return Math.max(0, Math.min(cap, max));
}

export function batchForgePure(
  state: GameState,
  blueprint: BlueprintDef,
  requestedCount: number,
): { ok: false; error: string } | { ok: true; state: GameState; summary: BatchForgeSummary } {
  const tierStatus = isTierUnlocked(state, blueprint.tier);
  if (!tierStatus.unlocked) return { ok: false, error: tierStatus.reason };
  const mastery = state.mastery[blueprint.id] ?? 0;
  if (mastery < blueprint.masteryRequired) {
    return { ok: false, error: `Butuh Mastery ${blueprint.masteryRequired}/${blueprint.masteryRequired} untuk Tempa Massal.` };
  }
  const available = getMaxBatchCraftCount(state.materials, blueprint, 100);
  const count = Math.min(Math.max(0, Math.floor(requestedCount)), available);
  if (count <= 0) return { ok: false, error: 'Material tidak cukup untuk Tempa Massal.' };

  const nextMats = { ...state.materials };
  (Object.entries(blueprint.materials) as [MaterialId, number][]).forEach(([mid, amt]) => {
    nextMats[mid] = Math.max(0, (nextMats[mid] ?? 0) - amt * count);
  });

  const buffs = getActiveBuffEffects(state);
  const titleLuck = getActiveTitle(state)?.craftLuckPct ?? 0;
  const luckBonus = buffs.forgeRarityBonus + titleLuck;
  const ev = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];

  const byRarity: Record<RarityId, number> = { common: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 };
  const salvagedMats: Partial<Record<MaterialId, number>> = {};
  const kept: CraftedItem[] = [];
  const highlights: CraftedItem[] = [];
  let salvagedCount = 0;

  for (let i = 0; i < count; i++) {
    const q = Math.min(
      100,
      Math.round(
        70 +
          state.upgrades.apprentice * 3.5 +
          state.upgrades.furnace * 2 +
          state.upgrades.anvil * 2 +
          buffs.forgeQualityBonus * 0.4 +
          Math.random() * 16,
      ),
    );
    const item = createCraftedItem(blueprint, q, state.upgrades.anvil, undefined, state.upgrades.furnace, luckBonus);
    byRarity[item.rarity] += 1;

    if (state.automation.autoSalvage && (item.rarity === 'common' || item.rarity === 'rare')) {
      salvagedCount += 1;
      (Object.entries(getSalvageYield(item, ev)) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
        salvagedMats[k] = (salvagedMats[k] ?? 0) + v;
      });
    } else {
      kept.push(item);
      if (item.rarity === 'mythic' || item.rarity === 'legendary') {
        highlights.push(item);
      }
    }
  }

  let nextState: GameState = {
    ...state,
    materials: nextMats,
    inventory: [...kept, ...state.inventory],
    mastery: { ...state.mastery, [blueprint.id]: mastery + count },
    stats: { ...state.stats, totalForged: state.stats.totalForged + count },
  };
  nextState = advanceDailyMission(nextState, 'forge', count);
  nextState = addForgePassXp(nextState, Math.min(400, count * 6));

  return {
    ok: true,
    state: nextState,
    summary: {
      blueprintName: blueprint.name,
      count,
      byRarity,
      salvagedCount,
      salvagedMats,
      highlights: highlights.slice(0, 12),
    },
  };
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
    stars: 0,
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
  return { ...item, subStats: rollSubStats(item.tier, item.rarity), pendingReforge: null };
}

export function rollReforgeCandidate(item: CraftedItem): SubStat[] {
  return rollSubStats(item.tier, item.rarity);
}

// === SPIRIT GEMS (Socket & 3->1 Fusion) ===
export const GEM_META: Record<
  GemKind,
  {
    name: string;
    icon: string;
    color: string;
    bg: string;
    statLabel: (tier: number) => string;
    stats: (tier: number) => Stats;
  }
> = {
  ruby: {
    name: 'Ruby',
    icon: '/assets/icons/gems/gem_ruby.png',
    color: '#fb7185',
    bg: 'rgba(244,63,94,0.18)',
    statLabel: (t) => `ATK +${t * 14}`,
    stats: (t) => ({ atk: t * 14 }),
  },
  sapphire: {
    name: 'Sapphire',
    icon: '/assets/icons/gems/gem_sapphire.png',
    color: '#38bdf8',
    bg: 'rgba(56,189,248,0.18)',
    statLabel: (t) => `DEF +${t * 9}, HP +${t * 55}`,
    stats: (t) => ({ def: t * 9, hp: t * 55 }),
  },
  jade: {
    name: 'Jade',
    icon: '/assets/icons/gems/gem_jade.png',
    color: '#34d399',
    bg: 'rgba(16,185,129,0.18)',
    statLabel: (t) => `CRIT +${t * 3}%`,
    stats: (t) => ({ crit: t * 3 }),
  },
  onyx: {
    name: 'Onyx',
    icon: '/assets/icons/gems/gem_onyx.png',
    color: '#c084fc',
    bg: 'rgba(192,132,252,0.18)',
    statLabel: (t) => `Lifesteal +${t * 2}%`,
    stats: (t) => ({ lifesteal: t * 2 }),
  },
};

export const GEM_KINDS: GemKind[] = ['ruby', 'sapphire', 'jade', 'onyx'];

export function createGem(kind: GemKind, tier = 1, stars = 0): SpiritGem {
  return {
    id: uid('gem'),
    kind,
    tier: Math.max(1, Math.min(5, tier)),
    stars: Math.max(0, Math.min(5, Math.floor(stars))),
  };
}

export function sanitizeGem(raw: Partial<SpiritGem> | null | undefined): SpiritGem | null {
  if (!raw || !raw.kind || !GEM_META[raw.kind]) return null;
  const tier = typeof raw.tier === 'number' && Number.isFinite(raw.tier) ? Math.max(1, Math.min(5, Math.floor(raw.tier))) : 1;
  const stars = typeof raw.stars === 'number' && Number.isFinite(raw.stars) ? Math.max(0, Math.min(5, Math.floor(raw.stars))) : 0;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid('gem'),
    kind: raw.kind,
    tier,
    stars,
  };
}

export function getGemStarMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return 1 + s * 0.35;
}

export function getGemEffectiveStats(kind: GemKind, tier: number, stars = 0): Stats {
  const base = GEM_META[kind]?.stats(tier) ?? {};
  const mult = getGemStarMultiplier(stars);
  const out: Stats = {};
  (Object.entries(base) as [keyof Stats, number][]).forEach(([k, v]) => {
    out[k] = Math.round(v * mult);
  });
  return out;
}

export function getGemStatLabel(kind: GemKind, tier: number, stars = 0): string {
  const s = getGemEffectiveStats(kind, tier, stars);
  const parts: string[] = [];
  if (s.atk) parts.push(`ATK +${s.atk}`);
  if (s.def) parts.push(`DEF +${s.def}`);
  if (s.hp) parts.push(`HP +${s.hp}`);
  if (s.crit) parts.push(`CRIT +${s.crit}%`);
  if (s.lifesteal) parts.push(`Lifesteal +${s.lifesteal}%`);
  return parts.join(', ');
}

export function getGemFuseSuccessRate(tier: number): number {
  const table: Record<number, number> = { 1: 100, 2: 85, 3: 65, 4: 45 };
  return table[tier] ?? 0;
}

export function getGemAscensionInfo(gem: SpiritGem): {
  currentStars: number;
  nextStars: number;
  maxed: boolean;
  sacrificesNeeded: number;
  requiredFodderStars: number;
  chance: number;
  goldCost: number;
} {
  const currentStars = Math.max(0, Math.min(5, Math.floor(gem.stars ?? 0)));
  if (gem.tier < 5 || currentStars >= 5) {
    return {
      currentStars,
      nextStars: currentStars,
      maxed: true,
      sacrificesNeeded: 0,
      requiredFodderStars: currentStars,
      chance: 0,
      goldCost: 0,
    };
  }
  // Pyramid same-star ascension: 1 fodder T5 gem with EXACT same star rating
  const table: Record<number, { chance: number; gold: number }> = {
    0: { chance: 70, gold: 600 },
    1: { chance: 55, gold: 1500 },
    2: { chance: 40, gold: 3500 },
    3: { chance: 25, gold: 7500 },
    4: { chance: 15, gold: 15000 },
  };
  const cfg = table[currentStars];
  return {
    currentStars,
    nextStars: currentStars + 1,
    maxed: false,
    sacrificesNeeded: 1,
    requiredFodderStars: currentStars,
    chance: cfg.chance,
    goldCost: cfg.gold,
  };
}

export function getEligibleGemAscensionSacrifices(gems: SpiritGem[], mainGem: SpiritGem): SpiritGem[] {
  const mainStars = Math.max(0, Math.min(5, Math.floor(mainGem.stars ?? 0)));
  return gems.filter(
    (g) =>
      g.id !== mainGem.id &&
      g.kind === mainGem.kind &&
      g.tier === 5 &&
      Math.max(0, Math.min(5, Math.floor(g.stars ?? 0))) === mainStars,
  );
}

export function getItemMaxSockets(rarity: RarityId): number {
  if (rarity === 'mythic' || rarity === 'legendary') return 2;
  if (rarity === 'epic') return 1;
  return 0;
}

/**
 * Risky 3->1 Gem Fuse:
 * T1->T2: 100% safe
 * T2->T3: 85% (fail destroys 3 gems)
 * T3->T4: 65% (fail destroys 3 gems)
 * T4->T5: 45% (fail destroys 3 gems)
 */
export function fuseThreeGems(
  gems: SpiritGem[],
  kind: GemKind,
  tier: number,
  roll = Math.random() * 100,
): { gems: SpiritGem[]; success: boolean; fused: SpiritGem | null } | null {
  if (tier >= 5 || tier < 1) return null;
  const matching = gems.filter((g) => g.kind === kind && g.tier === tier && (g.stars ?? 0) === 0);
  if (matching.length < 3) return null;
  const removeIds = new Set(matching.slice(0, 3).map((g) => g.id));
  const remaining = gems.filter((g) => !removeIds.has(g.id));
  const success = roll < getGemFuseSuccessRate(tier);
  if (!success) {
    return { gems: remaining, success: false, fused: null };
  }
  const fused = createGem(kind, tier + 1, 0);
  return { gems: [fused, ...remaining], success: true, fused };
}

/** Safe batch fuse: ONLY fuses T1 -> T2 (100% safe) so T2+ gems are never silently destroyed */
export function fuseAllGems(gems: SpiritGem[]): { gems: SpiritGem[]; fusedCount: number } {
  let current = [...gems];
  let fusedCount = 0;
  let progress = true;
  while (progress) {
    progress = false;
    for (const kind of GEM_KINDS) {
      const res = fuseThreeGems(current, kind, 1, 0);
      if (res && res.success) {
        current = res.gems;
        fusedCount += 1;
        progress = true;
      }
    }
  }
  return { gems: current, fusedCount };
}

// === HERO AWAKENING (★1–★5) ===
export function getHeroAwakeningCost(stars: number): number {
  const table: Record<number, number> = { 1: 10, 2: 20, 3: 35, 4: 60 };
  return table[stars] ?? 999;
}

export function getHeroAwakeningInfo(state: GameState, heroId: string): {
  stars: number;
  shards: number;
  costNext: number;
  statMult: number;
  passiveLabel: string;
  passiveActive: boolean;
  raidSpeedPct: number;
  rareDropPct: number;
  abyssCpPct: number;
  bossDmgPct: number;
} {
  const entry = state.heroAwakening?.[heroId] ?? { stars: 1, shards: 0 };
  const stars = Math.max(1, Math.min(5, entry.stars));
  const statMult = 1 + (stars - 1) * 0.18;
  const active = stars >= 2;
  const bonusScale = stars - 1; // 1..4 when active

  const passiveMap: Record<string, { label: string; raidSpeedPct?: number; rareDropPct?: number; abyssCpPct?: number; bossDmgPct?: number }> = {
    kael: { label: `Durasi Raid -${active ? 12 + bonusScale * 3 : 15}%`, raidSpeedPct: active ? 12 + bonusScale * 3 : 0 },
    vex: { label: `Drop Langka +${active ? 15 + bonusScale * 5 : 20}%`, rareDropPct: active ? 15 + bonusScale * 5 : 0 },
    lyra: { label: `CP Menara +${active ? 10 + bonusScale * 5 : 15}%`, abyssCpPct: active ? 10 + bonusScale * 5 : 0 },
    aurelia: { label: `DMG World Boss +${active ? 14 + bonusScale * 6 : 20}%`, bossDmgPct: active ? 14 + bonusScale * 6 : 0 },
    shen_lei: { label: `DMG World Boss +${active ? 16 + bonusScale * 6 : 22}%`, bossDmgPct: active ? 16 + bonusScale * 6 : 0 },
    yue_ying: { label: `Drop Langka +${active ? 18 + bonusScale * 6 : 24}%`, rareDropPct: active ? 18 + bonusScale * 6 : 0 },
    qing_yun: { label: `Durasi Raid -${active ? 14 + bonusScale * 3 : 17}%`, raidSpeedPct: active ? 14 + bonusScale * 3 : 0 },
    tie_shan: { label: `CP Menara +${active ? 14 + bonusScale * 5 : 19}%`, abyssCpPct: active ? 14 + bonusScale * 5 : 0 },
    xue_ling: { label: `DMG World Boss +${active ? 22 + bonusScale * 8 : 30}%`, bossDmgPct: active ? 22 + bonusScale * 8 : 0 },
    mo_yan: { label: `Durasi Raid -${active ? 18 + bonusScale * 4 : 22}%`, raidSpeedPct: active ? 18 + bonusScale * 4 : 0 },
    bing_xin: { label: `Drop Langka +${active ? 24 + bonusScale * 8 : 32}%`, rareDropPct: active ? 24 + bonusScale * 8 : 0 },
    long_di: { label: `CP Menara +${active ? 20 + bonusScale * 7 : 27}%`, abyssCpPct: active ? 20 + bonusScale * 7 : 0 },
  };
  const p = passiveMap[heroId] ?? { label: '—' };
  return {
    stars,
    shards: entry.shards,
    costNext: getHeroAwakeningCost(stars),
    statMult,
    passiveLabel: p.label,
    passiveActive: active,
    raidSpeedPct: p.raidSpeedPct ?? 0,
    rareDropPct: p.rareDropPct ?? 0,
    abyssCpPct: p.abyssCpPct ?? 0,
    bossDmgPct: p.bossDmgPct ?? 0,
  };
}

// === ACTIVE POTION BUFFS ===
export function getActiveBuffEffects(state: GameState, now = Date.now()): {
  dragonActive: boolean;
  luckActive: boolean;
  merchantActive: boolean;
  forgeQualityBonus: number;
  forgeRarityBonus: number;
  lootMult: number;
  shopPriceMult: number;
} {
  const dragonActive = (state.activeBuffs?.dragon_elixir ?? 0) > now;
  const luckActive = (state.activeBuffs?.luck_elixir ?? 0) > now;
  const merchantActive = (state.activeBuffs?.merchant_elixir ?? 0) > now;
  return {
    dragonActive,
    luckActive,
    merchantActive,
    forgeQualityBonus: dragonActive ? 20 : 0,
    forgeRarityBonus: dragonActive ? 15 : 0,
    lootMult: luckActive ? 1.4 : 1.0,
    shopPriceMult: merchantActive ? 1.3 : 1.0,
  };
}

// === RELIC CHEST GACHA ===
export function rollRelicChestPull(count: 1 | 10, startPity: number): {
  results: RelicPullResult[];
  newPity: number;
  goldBonus: number;
  mats: Partial<Record<MaterialId, number>>;
  potions: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>>;
  stabilizers: number;
  reforgeCrystals: number;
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
  let goldBonus = 0;
  let pity = startPity;

  for (let i = 0; i < count; i++) {
    pity += 1;
    const isPityJackpot = pity >= 10;
    const r = Math.random() * 100;
    if (isPityJackpot || r < 7) {
      pity = 0;
      if (Math.random() < 0.5) {
        const hid = HEROES[randInt(0, HEROES.length - 1)].id;
        shards.push({ heroId: hid, amount: 8 });
        results.push({ id: uid('rp'), label: `8× Shard ${HERO_MAP[hid].name}`, subLabel: 'Jackpot Pity!', rarity: 'legendary', kind: 'shard' });
      } else {
        const g = createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.random() < 0.3 ? 3 : 2);
        gems.push(g);
        results.push({ id: uid('rp'), label: `${GEM_META[g.kind].name} T${g.tier}`, subLabel: GEM_META[g.kind].statLabel(g.tier), rarity: g.tier >= 3 ? 'mythic' : 'legendary', kind: 'gem' });
      }
    } else if (r < 22) {
      stabilizers += 1;
      results.push({ id: uid('rp'), label: '1× Batu Stabilizer', subLabel: '+20% Enhance +10..+15', rarity: 'epic', kind: 'stabilizer' });
    } else if (r < 37) {
      reforgeCrystals += 1;
      results.push({ id: uid('rp'), label: '1× Reforge Essence', subLabel: 'Acak ulang sub-stat', rarity: 'epic', kind: 'reforge' });
    } else if (r < 57) {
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

  return { results, newPity: pity, goldBonus, mats, potions, stabilizers, reforgeCrystals, shards, gems };
}

// === REDEEM CODES (5 active, 1x per save) ===
export const REDEEM_CODES: Record<
  string,
  {
    label: string;
    gold: number;
    stones?: number;
    tickets?: number;
    stabilizer?: number;
    reforge?: number;
    mats?: Partial<Record<MaterialId, number>>;
    potions?: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>>;
  }
> = {
  MURIM2026: { label: '500g + 3 Tiket Relik + 2 Pil Qi', gold: 500, tickets: 3, potions: { qi_pill: 2 } },
  ASURA888: { label: '888g + 2 Inti Iblis + 1 Phoenix', gold: 888, mats: { demon_core: 2, phoenix_ingot: 1 } },
  FORGEVIP: { label: '600g + 2 Stabilizer + 2 Reforge', gold: 600, stabilizer: 2, reforge: 2 },
  JADEBLADE: { label: '450g + 5 Kristal Giok + 1 Api Naga', gold: 450, mats: { jade_crystal: 5 }, potions: { dragon_elixir: 1 } },
  BLACKSMITH: { label: '400g + 6 Batu+ + 2 Tiket Relik', gold: 400, stones: 6, tickets: 2 },
};

export function createWelcomeMail(): InboxMail {
  return {
    id: 'mail_welcome_v21',
    title: 'Salam Pembuka Murim Forge v2.1',
    sender: 'Dewan Murim',
    body: 'Nikmati Auto Hub, Ramuan Alkimia, Batu Roh, Hero Awakening & Peti Relik! Gunakan juga kode redeem MURIM2026.',
    createdAt: Date.now(),
    claimed: false,
    rewardGold: 300,
    rewardTickets: 2,
    rewardStones: 4,
    rewardPotions: { qi_pill: 2, luck_elixir: 1 },
  };
}

export function createDefaultAutomation(): AutomationSettings {
  return {
    autoClaim: false,
    autoForge: false,
    autoForgeBlueprintId: 'iw_weapon',
    autoShop: false,
    autoShopStrategy: 'safe_surcharge',
    autoShopMaxRarity: 'rare',
    autoRaid: false,
    autoRaidDungeonId: 'crypt_iron',
    autoRaidHeroIds: ['kael', 'vex'],
    autoClimbAbyss: false,
    raidSpeed: 1,
    autoPotionQi: true,
    autoPotionElixirs: {
      dragon_elixir: false,
      luck_elixir: false,
      merchant_elixir: false,
    },
    autoRestockPotions: false,
    autoSalvage: false,
  };
}

export function createDefaultAwakening(): Record<string, HeroAwakeningEntry> {
  const out: Record<string, HeroAwakeningEntry> = {};
  HEROES.forEach((h) => {
    out[h.id] = { stars: 1, shards: h.squadId === 1 ? 5 : 3 };
  });
  return out;
}

export const STAR_STAT_MULTIPLIERS = [1, 1.25, 1.6, 2.05, 2.65, 3.5] as const;

export function getItemMaxEnhance(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return (s + 1) * 15;
}

export function getStarStatMultiplier(stars = 0): number {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  return STAR_STAT_MULTIPLIERS[s];
}

export function getItemAscensionInfo(item: CraftedItem): {
  currentStars: number;
  nextStars: number;
  maxed: boolean;
  sacrificesNeeded: number;
  requiredFodderStars: number;
  chance: number;
  goldCost: number;
  stoneCost: number;
} {
  const currentStars = Math.max(0, Math.min(5, Math.floor(item.stars ?? 0)));
  if (currentStars >= 5) {
    return {
      currentStars,
      nextStars: 5,
      maxed: true,
      sacrificesNeeded: 0,
      requiredFodderStars: 5,
      chance: 0,
      goldCost: 0,
      stoneCost: 0,
    };
  }
  // Pyramid same-star ascension: 1 fodder item with EXACT same slot, rarity, AND star rating
  const table: Record<number, { chance: number; goldBase: number; goldTier: number; stones: number }> = {
    0: { chance: 75, goldBase: 350, goldTier: 280, stones: 4 },
    1: { chance: 60, goldBase: 900, goldTier: 650, stones: 10 },
    2: { chance: 45, goldBase: 2200, goldTier: 1400, stones: 18 },
    3: { chance: 30, goldBase: 4800, goldTier: 2800, stones: 30 },
    4: { chance: 18, goldBase: 9500, goldTier: 5000, stones: 45 },
  };
  const cfg = table[currentStars];
  return {
    currentStars,
    nextStars: currentStars + 1,
    maxed: false,
    sacrificesNeeded: 1,
    requiredFodderStars: currentStars,
    chance: cfg.chance,
    goldCost: cfg.goldBase + item.tier * cfg.goldTier,
    stoneCost: cfg.stones,
  };
}

export function getEligibleAscensionSacrifices(inventory: CraftedItem[], mainItem: CraftedItem): CraftedItem[] {
  const mainStars = Math.max(0, Math.min(5, Math.floor(mainItem.stars ?? 0)));
  return inventory
    .filter(
      (it) =>
        it.id !== mainItem.id &&
        !it.locked &&
        !it.equippedBy &&
        it.slot === mainItem.slot &&
        it.rarity === mainItem.rarity &&
        Math.max(0, Math.min(5, Math.floor(it.stars ?? 0))) === mainStars,
    )
    .sort((a, b) => a.enhanceLevel - b.enhanceLevel || getItemPowerScore(a) - getItemPowerScore(b));
}

export function getEnhanceMultiplier(level: number): number {
  let mult = 1 + level * 0.12;
  if (level >= 5) mult += 0.16;
  if (level >= 10) mult += 0.28;
  if (level >= 15) mult += 0.45;
  if (level > 15) mult += (level - 15) * 0.04;
  if (level >= 30) mult += 0.65;
  if (level >= 45) mult += 0.85;
  if (level >= 60) mult += 1.1;
  if (level >= 75) mult += 1.4;
  if (level >= 90) mult += 1.8;
  return mult;
}

export function getItemEffectiveStats(item: CraftedItem): Required<Stats> {
  const mult = getEnhanceMultiplier(item.enhanceLevel);
  const starMult = getStarStatMultiplier(item.stars ?? 0);
  const out: Required<Stats> = { atk: 0, def: 0, hp: 0, crit: 0, spd: 0, bossDmg: 0, lifesteal: 0 };
  (Object.entries(item.baseStats) as [keyof Stats, number][]).forEach(([k, v]) => {
    out[k] += Math.round(v * mult * starMult);
  });
  (item.subStats ?? []).forEach((s) => {
    out[s.key] += Math.round(s.value * (1 + item.enhanceLevel * 0.05) * starMult);
  });
  (item.gems ?? []).forEach((g) => {
    const gs = getGemEffectiveStats(g.kind, g.tier, g.stars ?? 0);
    (Object.entries(gs) as [keyof Stats, number][]).forEach(([k, v]) => {
      out[k] += v ?? 0;
    });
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
  maxLevel: number;
  goldCost: number;
  stoneCost: number;
  baseChance: number;
  effectiveChance: number;
  stabilizerAllowed: boolean;
  isMilestone: boolean;
} {
  const maxLevel = getItemMaxEnhance(item.stars ?? 0);
  const nextLevel = Math.min(maxLevel, item.enhanceLevel + 1);
  const base14 = (45 + item.tier * 35) * Math.pow(1.28, 14);
  const goldCost =
    item.enhanceLevel <= 14
      ? Math.round((45 + item.tier * 35) * Math.pow(1.28, item.enhanceLevel))
      : Math.round(base14 * Math.pow(1.075, item.enhanceLevel - 14));
  const stoneCost = Math.max(1, Math.floor(item.enhanceLevel / 3) + (item.tier >= 3 ? 2 : 1));
  let baseChance = 100;
  if (nextLevel > 5 && nextLevel <= 15) {
    const table: Record<number, number> = {
      6: 82, 7: 72, 8: 62, 9: 52, 10: 44,
      11: 38, 12: 32, 13: 27, 14: 22, 15: 18,
    };
    baseChance = table[nextLevel] ?? 18;
  } else if (nextLevel > 15) {
    baseChance = Math.max(6, Math.round(18 - (nextLevel - 15) * 0.18));
  }
  const stabilizerAllowed = nextLevel >= 10;
  const stabBonus = useStabilizer && stabilizerAllowed ? 20 : 0;
  const effectiveChance = Math.min(100, baseChance + (item.enhancePity ?? 0) + stabBonus);
  const isMilestone = nextLevel === 5 || nextLevel === 10 || nextLevel % 15 === 0;
  return { nextLevel, maxLevel, goldCost, stoneCost, baseChance, effectiveChance, stabilizerAllowed, isMilestone };
}

export type AscendItemResult =
  | { ok: false; error: string }
  | { ok: true; state: GameState; success: boolean; itemName: string; nextStars: number; destroyedCount: number };

/** Pure high-stakes Equipment Star Ascension: failure permanently destroys main item + sacrifices + unloads Hero slots */
export function ascendItemPure(
  state: GameState,
  itemId: string,
  sacrificeIds: string[],
  roll = Math.random() * 100,
): AscendItemResult {
  const mainItem = state.inventory.find((i) => i.id === itemId);
  if (!mainItem) return { ok: false, error: 'Item utama tidak ditemukan.' };
  const info = getItemAscensionInfo(mainItem);
  if (info.maxed) return { ok: false, error: 'Item sudah mencapai ★5 maksimum.' };

  const uniqueSacIds = Array.from(new Set(sacrificeIds)).filter((id) => id !== itemId);
  if (uniqueSacIds.length !== info.sacrificesNeeded) {
    return { ok: false, error: `Pilih tepat ${info.sacrificesNeeded} item tumbal yang memenuhi syarat.` };
  }
  const sacItems = uniqueSacIds
    .map((id) => state.inventory.find((it) => it.id === id))
    .filter((it): it is CraftedItem => !!it);
  if (sacItems.length !== info.sacrificesNeeded) {
    return { ok: false, error: 'Sebagian item tumbal tidak ditemukan.' };
  }
  const mainStars = Math.max(0, Math.min(5, Math.floor(mainItem.stars ?? 0)));
  for (const s of sacItems) {
    if (s.locked || s.equippedBy) return { ok: false, error: 'Tumbal tidak boleh terkunci atau sedang dipakai Hero.' };
    if (s.slot !== mainItem.slot || s.rarity !== mainItem.rarity) {
      return { ok: false, error: 'Tumbal harus memiliki slot dan rarity yang sama.' };
    }
    if (Math.max(0, Math.min(5, Math.floor(s.stars ?? 0))) !== mainStars) {
      return { ok: false, error: `Tumbal wajib berbintang sama (★${mainStars})!` };
    }
  }
  if (state.gold < info.goldCost) return { ok: false, error: 'Gold tidak cukup untuk Ascension.' };
  if ((state.materials.enhance_stone ?? 0) < info.stoneCost) {
    return { ok: false, error: 'Batu Penguatan tidak cukup untuk Ascension.' };
  }

  const sacIdSet = new Set(uniqueSacIds);
  const nextMaterials = {
    ...state.materials,
    enhance_stone: Math.max(0, (state.materials.enhance_stone ?? 0) - info.stoneCost),
  };
  const success = roll < info.chance;

  if (success) {
    const nextInventory = state.inventory
      .filter((it) => !sacIdSet.has(it.id))
      .map((it) => (it.id === itemId ? { ...it, stars: info.nextStars } : it));
    return {
      ok: true,
      success: true,
      itemName: mainItem.name,
      nextStars: info.nextStars,
      destroyedCount: sacItems.length,
      state: {
        ...state,
        gold: state.gold - info.goldCost,
        materials: nextMaterials,
        inventory: nextInventory,
      },
    };
  }

  // FAILURE: Permanently destroy main item + all sacrifices + clean heroLoadouts safely
  const destroyIds = new Set([itemId, ...uniqueSacIds]);
  const nextLoadouts: GameState['heroLoadouts'] = {};
  Object.entries(state.heroLoadouts).forEach(([heroId, slots]) => {
    const cleaned: Partial<Record<SlotId, string>> = {};
    (Object.entries(slots) as [SlotId, string | undefined][]).forEach(([slot, eqId]) => {
      if (eqId && !destroyIds.has(eqId)) cleaned[slot] = eqId;
    });
    nextLoadouts[heroId] = cleaned;
  });

  return {
    ok: true,
    success: false,
    itemName: mainItem.name,
    nextStars: info.nextStars,
    destroyedCount: destroyIds.size,
    state: {
      ...state,
      gold: state.gold - info.goldCost,
      materials: nextMaterials,
      inventory: state.inventory.filter((it) => !destroyIds.has(it.id)),
      heroLoadouts: nextLoadouts,
    },
  };
}

export type AscendGemResult =
  | { ok: false; error: string }
  | { ok: true; state: GameState; success: boolean; kind: GemKind; nextStars: number; destroyedCount: number };

/** Pure high-stakes T5 Spirit Gem Ascension: failure permanently destroys main T5 + all T5 sacrifices */
export function ascendGemPure(
  state: GameState,
  gemId: string,
  sacrificeIds: string[],
  roll = Math.random() * 100,
): AscendGemResult {
  const mainGem = state.gems.find((g) => g.id === gemId);
  if (!mainGem) return { ok: false, error: 'Batu Roh utama tidak ditemukan.' };
  if (mainGem.tier < 5) return { ok: false, error: 'Hanya Batu Roh T5 yang bisa di-Ascend.' };
  const info = getGemAscensionInfo(mainGem);
  if (info.maxed) return { ok: false, error: 'Batu Roh sudah mencapai ★5 maksimum.' };

  const uniqueSacIds = Array.from(new Set(sacrificeIds)).filter((id) => id !== gemId);
  if (uniqueSacIds.length !== info.sacrificesNeeded) {
    return { ok: false, error: `Butuh ${info.sacrificesNeeded} batu T5 ${GEM_META[mainGem.kind].name} sebagai tumbal.` };
  }
  const sacGems = uniqueSacIds
    .map((id) => state.gems.find((g) => g.id === id))
    .filter((g): g is SpiritGem => !!g);
  if (sacGems.length !== info.sacrificesNeeded) {
    return { ok: false, error: 'Sebagian batu tumbal tidak ditemukan.' };
  }
  const mainStars = Math.max(0, Math.min(5, Math.floor(mainGem.stars ?? 0)));
  for (const s of sacGems) {
    if (s.kind !== mainGem.kind || s.tier !== 5) {
      return { ok: false, error: 'Tumbal harus Batu Roh T5 dengan jenis yang sama.' };
    }
    if (Math.max(0, Math.min(5, Math.floor(s.stars ?? 0))) !== mainStars) {
      return { ok: false, error: `Tumbal harus Batu T5 jenis & bintang sama (★${mainStars})!` };
    }
  }
  if (state.gold < info.goldCost) return { ok: false, error: 'Gold tidak cukup untuk Ascend Batu T5.' };

  const sacIdSet = new Set(uniqueSacIds);
  const success = roll < info.chance;
  if (success) {
    return {
      ok: true,
      success: true,
      kind: mainGem.kind,
      nextStars: info.nextStars,
      destroyedCount: sacGems.length,
      state: {
        ...state,
        gold: state.gold - info.goldCost,
        gems: state.gems
          .filter((g) => !sacIdSet.has(g.id))
          .map((g) => (g.id === gemId ? { ...g, stars: info.nextStars } : g)),
      },
    };
  }

  const destroyIds = new Set([gemId, ...uniqueSacIds]);
  return {
    ok: true,
    success: false,
    kind: mainGem.kind,
    nextStars: info.nextStars,
    destroyedCount: destroyIds.size,
    state: {
      ...state,
      gold: state.gold - info.goldCost,
      gems: state.gems.filter((g) => !destroyIds.has(g.id)),
    },
  };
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
  const awk = getHeroAwakeningInfo(state, heroId);
  const loadout = state.heroLoadouts[heroId] ?? {};
  const itemById = new Map(state.inventory.map((it) => [it.id, it]));

  let atk = Math.round(hero.baseStats.atk * awk.statMult);
  let def = Math.round(hero.baseStats.def * awk.statMult);
  let hp = Math.round(hero.baseStats.hp * awk.statMult);
  let crit = hero.baseStats.crit;
  let spd = hero.baseStats.spd;
  let bossDmg = awk.bossDmgPct;
  let lifesteal = 0;

  const setCounts: Record<SetId, number> = {
    ironwolf: 0,
    jadesovereign: 0,
    crimsonasura: 0,
    celestialdragon: 0,
    voidphantom: 0,
    primordial: 0,
  };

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
    setCounts[item.setId] = (setCounts[item.setId] ?? 0) + 1;
  });

  let atkPct = 0;
  let defPct = 0;
  let hpPct = 0;
  let spdPct = 0;
  let critDmgPct = 0;
  let cpMultPct = 0;
  let expeditionSpeedPct = awk.raidSpeedPct;
  let rareDropPct = awk.rareDropPct;
  const activeSets: HeroComputedStats['activeSets'] = [];

  SETS.forEach((setDef) => {
    const count = setCounts[setDef.id] ?? 0;
    if (count <= 0) return;
    const unlockedBonuses = setDef.bonuses.filter((b) => count >= b.pieces);
    unlockedBonuses.forEach((b) => {
      if (b.allStatPct) {
        atkPct += b.allStatPct;
        defPct += b.allStatPct;
        hpPct += b.allStatPct;
        spdPct += b.allStatPct;
      }
      atkPct += b.atkPct ?? 0;
      defPct += b.defPct ?? 0;
      hpPct += b.hpPct ?? 0;
      hp += b.hpFlat ?? 0;
      crit += b.critPct ?? 0;
      critDmgPct += b.critDmgPct ?? 0;
      spd += b.spdPct ?? 0;
      bossDmg += b.bossDmgPct ?? 0;
      lifesteal += b.lifestealPct ?? 0;
      expeditionSpeedPct += b.expeditionSpeedPct ?? 0;
      rareDropPct += b.rareDropPct ?? 0;
      cpMultPct += b.cpMultPct ?? 0;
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
  hp = Math.round(hp * (1 + hpPct / 100));
  spd = Math.round(spd * (1 + spdPct / 100));
  const rawCp =
    atk * 3.1 + def * 2.4 + hp * 0.48 + crit * 6.5 + critDmgPct * 8 + spd * 2.6 + bossDmg * 5.2 + lifesteal * 7.5;
  const cp = Math.round(rawCp * (1 + (titleCpPct + cpMultPct) / 100));

  return { atk, def, hp, crit, spd, bossDmg, lifesteal, expeditionSpeedPct, rareDropPct, cp, activeSets };
}

export function getTotalRosterCp(state: GameState): number {
  return HEROES.reduce((sum, h) => sum + computeHeroStats(state, h.id).cp, 0);
}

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

export function buildExpedition(
  state: GameState,
  dungeonId: string,
  heroIds: string[],
  useQiPill = false,
  squadId: SquadId = 1,
): ActiveExpedition {
  const dungeon = DUNGEON_MAP[dungeonId];
  let teamCp = 0;
  let speedBonus = 0;
  heroIds.forEach((hid) => {
    const st = computeHeroStats(state, hid);
    teamCp += st.cp;
    speedBonus += st.expeditionSpeedPct;
  });
  const effectiveCp = Math.round(teamCp * (useQiPill ? 1.2 : 1));
  const ratio = effectiveCp / Math.max(1, dungeon.recommendedCp);
  const baseChance = ratio >= 1 ? 78 + (ratio - 1) * 32 : 25 + ratio * 53;
  const winChance = Math.max(20, Math.min(99, Math.round(baseChance + (useQiPill ? 25 : 0))));
  const speedMult = state.automation?.raidSpeed === 2 ? 0.5 : 1;
  const durationSec = Math.max(8, Math.round(dungeon.durationSec * (1 - Math.min(0.45, speedBonus / 100)) * speedMult));

  const logs: ExpeditionLogEntry[] = [
    {
      atProgress: 5,
      text: `Regu (${heroIds.map((h) => HERO_MAP[h].name).join(', ')}) memasuki ${dungeon.name}${useQiPill ? ' [Pil Qi +20% CP]' : ''}.`,
      kind: 'info',
    },
    { atProgress: 28, text: dungeon.waves[0], kind: 'info' },
    { atProgress: 56, text: dungeon.waves[1], kind: 'crit' },
    { atProgress: 84, text: dungeon.waves[2], kind: 'boss' },
  ];

  return {
    id: uid('exp'),
    dungeonId,
    squadId,
    heroIds,
    teamCp: effectiveCp,
    winChance,
    startedAt: Date.now(),
    durationMs: durationSec * 1000,
    completed: false,
    usedQiPill: useQiPill,
    logs,
  };
}

export function resolveExpedition(state: GameState, exp: ActiveExpedition): ActiveExpedition {
  if (exp.completed) return exp;
  const dungeon = DUNGEON_MAP[exp.dungeonId];
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const buffs = getActiveBuffEffects(state);
  let rareDropPct = (event.rareDropBonusPct ?? 0) + (buffs.luckActive ? 30 : 0);
  exp.heroIds.forEach((hid) => {
    rareDropPct += computeHeroStats(state, hid).rareDropPct;
  });

  // Qi Pill defeat shield turns borderline losses into victory
  let won = Math.random() * 100 <= exp.winChance;
  if (!won && exp.usedQiPill && exp.winChance >= 60) won = true;

  const rewardMult = (won ? 1 : 0.4) * buffs.lootMult;
  const rewardGold = Math.round(randInt(dungeon.goldMin, dungeon.goldMax) * rewardMult);
  const rewardMaterials: Partial<Record<MaterialId, number>> = {};

  dungeon.drops.forEach((d) => {
    const chance = Math.min(1, d.chance * (1 + rareDropPct / 100));
    if (won ? Math.random() <= chance : Math.random() <= chance * 0.45) {
      rewardMaterials[d.materialId] = Math.max(1, Math.round(randInt(d.min, d.max) * rewardMult));
    }
  });

  // Bonus Hero Shards, Spirit Gems & Relic Ticket from cleared raids
  const rewardShards: { heroId: string; amount: number }[] = [];
  const rewardGems: SpiritGem[] = [];
  let rewardTickets = 0;
  if (won) {
    const shardChance = Math.min(0.95, 0.35 + dungeon.tier * 0.14 + (buffs.luckActive ? 0.25 : 0));
    if (Math.random() <= shardChance) {
      const hid = exp.heroIds[randInt(0, exp.heroIds.length - 1)] ?? HEROES[0].id;
      rewardShards.push({ heroId: hid, amount: randInt(1, 1 + dungeon.tier) });
    }
    const gemChance = Math.min(0.9, 0.22 + dungeon.tier * 0.12 + (buffs.luckActive ? 0.25 : 0));
    if (Math.random() <= gemChance) {
      rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], dungeon.tier >= 3 ? 2 : 1));
    }
    if (Math.random() <= (buffs.luckActive ? 0.4 : 0.2)) {
      rewardTickets = 1;
    }
  }

  return {
    ...exp,
    completed: true,
    won,
    rewardGold,
    rewardMaterials,
    rewardShards,
    rewardGems,
    rewardTickets,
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
    rewardGold: Math.round((75 + floor * 34) * (1 + floor * 0.038) * (isBoss ? 2.6 : 1)),
    rewardStones: isBoss ? 3 + Math.floor(floor / 10) : 1 + Math.floor(floor / 18),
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
  useQiPill = false,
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
  rewardShards: { heroId: string; amount: number }[];
  rewardTicket: number;
} {
  const info = getAbyssFloorInfo(floor);
  let teamCp = 0;
  let teamBossDmg = 0;
  let teamLifesteal = 0;
  let abyssPassivePct = 0;
  heroIds.forEach((hid) => {
    const s = computeHeroStats(state, hid);
    const awk = getHeroAwakeningInfo(state, hid);
    teamCp += s.cp;
    teamBossDmg += s.bossDmg;
    teamLifesteal += s.lifesteal;
    abyssPassivePct += awk.abyssCpPct;
  });

  const effectiveTeamCp = Math.round(
    teamCp *
      (1 + abyssPassivePct / 100) *
      (useQiPill ? 1.2 : 1) *
      (info.isBoss ? 1 + Math.min(0.8, teamBossDmg / 100) : 1) *
      (1 + Math.min(0.35, teamLifesteal / 100)),
  );
  const ratio = effectiveTeamCp / Math.max(1, info.enemyCp);
  const baseChance = ratio >= 1.1 ? 99 : ratio >= 0.9 ? 78 : ratio >= 0.7 ? 45 : 15;
  const winChance = Math.min(99, baseChance + (useQiPill ? 25 : 0));
  let won = Math.random() * 100 <= winChance;
  if (!won && useQiPill && winChance >= 65) won = true;
  const isFirstClear = won && floor > state.abyssTower.highestFloor;

  const rewardShards: { heroId: string; amount: number }[] = [];
  if (won && (info.isBoss || isFirstClear)) {
    const hid = heroIds[randInt(0, heroIds.length - 1)] ?? HEROES[0].id;
    rewardShards.push({ heroId: hid, amount: info.isBoss ? 4 : 1 });
  }

  const names = heroIds.map((h) => HERO_MAP[h].name).join(', ');
  const logs = [
    `[${info.enemyName}] Regu (${names})${useQiPill ? ' [Pil Qi]' : ''} — CP Efektif ${effectiveTeamCp.toLocaleString('id-ID')} vs ${info.enemyCp.toLocaleString('id-ID')}.`,
    `Ronde 1: Gelombang qi bertabrakan! ${heroIds.map((h) => HERO_MAP[h].name)[0]} membuka serangan.`,
    info.isBoss
      ? `Ronde 2: ${info.enemyName} melepaskan aura merah (Boss DMG +${teamBossDmg}%, Lifesteal +${teamLifesteal}%).`
      : `Ronde 2: Regu menekan pertahanan lawan dengan kombo cepat.`,
    won
      ? `VICTORY! ${info.enemyName} tumbang.${isFirstClear ? ' [FIRST CLEAR BONUS!]' : ''}`
      : `DEFEAT! Regu dipaksa mundur dari Lantai ${floor}. Perkuat gear / naikkan Bintang ★ atau gunakan Pil Qi!`,
  ];

  const mult = (isFirstClear ? 1.6 : won ? 0.55 : 0) * getActiveBuffEffects(state).lootMult;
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
    rewardShards,
    rewardTicket: isFirstClear && info.isBoss ? 1 : 0,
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
      icon: ITEM_ICONS.relic_chest,
      kind: 'chest',
      qty: 1,
      price: Math.round(520 * scale),
      stock: 1,
      badge: 'HOT',
    },
  ];
}

export function createInitialWorldBoss(cycleId = 1, scaleCp = 0): WorldBossState {
  const names = [
    { name: 'Tian Mo — Iblis Langit', title: 'Penguasa Gerhana Merah' },
    { name: 'Chi Yan — Naga Bara', title: 'Penjaga Tungku Abadi' },
    { name: 'Xue Wang — Raja Abyss', title: 'Pemakan Pedang Pusaka' },
  ];
  const pick = names[(cycleId - 1) % names.length];
  const cycleScale = Math.pow(1.45, Math.max(0, cycleId - 1));
  const maxHp = Math.max(5_000_000, Math.round(5_000_000 * cycleScale), Math.round(scaleCp * 110));
  const rivalScale = maxHp / 5_000_000;
  return {
    cycleId,
    name: pick.name,
    title: pick.title,
    maxHp,
    currentHp: Math.round(maxHp * 0.92),
    endsAt: Date.now() + 30 * 60 * 1000, // 30-min cyclical boss window
    attacksLeft: 3,
    maxAttacks: 3,
    playerDamage: 0,
    claimedCycle: false,
    rivalDamages: [
      { name: 'Sekte Kunlun', sect: 'Gunung Suci', damage: Math.round(185000 * rivalScale) },
      { name: 'Bengkel Naga Hitam', sect: 'Utara', damage: Math.round(124000 * rivalScale) },
      { name: 'Paviliun Giok', sect: 'Timur', damage: Math.round(82000 * rivalScale) },
      { name: 'Lembah Besi', sect: 'Barat', damage: Math.round(29000 * rivalScale) },
    ],
  };
}

export function sanitizeItem(raw: Partial<CraftedItem>): CraftedItem {
  const bp = (raw.blueprintId && BLUEPRINT_MAP[raw.blueprintId]) || BLUEPRINTS[0];
  const stars = typeof raw.stars === 'number' && Number.isFinite(raw.stars)
    ? Math.max(0, Math.min(5, Math.floor(raw.stars)))
    : 0;
  const maxEnhance = getItemMaxEnhance(stars);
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
    enhanceLevel: typeof raw.enhanceLevel === 'number' ? Math.max(0, Math.min(maxEnhance, raw.enhanceLevel)) : 0,
    enhancePity: typeof raw.enhancePity === 'number' ? Math.max(0, Math.min(100, raw.enhancePity)) : 0,
    stars,
    qualityScore: typeof raw.qualityScore === 'number' ? raw.qualityScore : 70,
    baseStats: raw.baseStats && typeof raw.baseStats === 'object' ? raw.baseStats : bp.baseStats,
    subStats: Array.isArray(raw.subStats) ? raw.subStats : [],
    baseValue: typeof raw.baseValue === 'number' ? raw.baseValue : bp.basePrice,
    locked: Boolean(raw.locked),
    equippedBy: typeof raw.equippedBy === 'string' ? raw.equippedBy : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    gems: Array.isArray(raw.gems)
      ? raw.gems.map((g) => sanitizeGem(g)).filter((g): g is SpiritGem => g !== null)
      : [],
    pendingReforge: Array.isArray(raw.pendingReforge) ? raw.pendingReforge : null,
  };
}

export function createInitialState(): GameState {
  const starterSword = createCraftedItem(BLUEPRINT_MAP['iw_weapon'], 78, 1, 'rare');
  starterSword.locked = false;
  const today = getTodayKey();
  const now = Date.now();

  const baseState: GameState = {
    version: 6,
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
      dragon_scale: 0,
      celestial_essence: 0,
    },
    consumables: {
      stabilizer: 1,
      reforgeCrystal: 1,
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
