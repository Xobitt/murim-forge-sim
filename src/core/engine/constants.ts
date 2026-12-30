import blueprintsData from '../../data/blueprints.json';
import dungeonsData from '../../data/dungeons.json';
import enemiesData from '../../data/enemies.json';
import eventsData from '../../data/events.json';
import heroesData from '../../data/heroes.json';
import materialsData from '../../data/materials.json';
import potionsData from '../../data/potions.json';
import rolesData from '../../data/roles.json';
import setsData from '../../data/sets.json';
import type {
  AchievementDef,
  AutomationSettings,
  BlueprintDef,
  CustomerArchetype,
  DungeonDef,
  DungeonDifficulty,
  DungeonDifficultyDef,
  EnemyArchetypeDef,
  EnemyArchetypeId,
  EnemyCaste,
  EnemyDef,
  FactionDef,
  GameState,
  HeroAwakeningEntry,
  HeroDef,
  HeroFactionId,
  HeroRoleId,
  InboxMail,
  ItemInfoDef,
  MarketEventDef,
  MaterialDef,
  MaterialId,
  PotionDef,
  PotionId,
  RarityId,
  RoleDef,
  SetDef,
  SetId,
  SlotId,
  SquadId,
  SquadState,
  SubStat,
  SubStatGrade,
  TitleDef,
  VipTierInfo,
  WeaponClass,
  WorkshopKey,
} from '../types';

export const SAVE_KEY = 'murim_forge_save_v1';
export const SAVE_BACKUP_KEY = 'murim_forge_save_v1_backup';
export const SAVE_V2_BACKUP_KEY = 'murim_forge_save_v2_backup';
export const SAVE_V3_BACKUP_KEY = 'murim_forge_save_v3_backup';
export const SAVE_V4_BACKUP_KEY = 'murim_forge_save_v4_backup';
export const SAVE_V5_BACKUP_KEY = 'murim_forge_save_v5_backup';
export const SAVE_V6_BACKUP_KEY = 'murim_forge_save_v6_backup';
export const SAVE_V7_BACKUP_KEY = 'murim_forge_save_v7_backup';
export const SAVE_V8_BACKUP_KEY = 'murim_forge_save_v8_backup';
export const SAVE_V9_BACKUP_KEY = 'murim_forge_save_v9_backup';
export const SAVE_V10_BACKUP_KEY = 'murim_forge_save_v10_backup';
export const SAVE_V11_BACKUP_KEY = 'murim_forge_save_v11_backup';
export const SAVE_V12_BACKUP_KEY = 'murim_forge_save_v12_backup';
export const SAVE_V13_BACKUP_KEY = 'murim_forge_save_v13_backup';
export const SAVE_V14_BACKUP_KEY = 'murim_forge_save_v14_backup';
export const SAVE_V15_BACKUP_KEY = 'murim_forge_save_v15_backup';
export const SAVE_V16_BACKUP_KEY = 'murim_forge_save_v16_backup';
export const SAVE_V17_BACKUP_KEY = 'murim_forge_save_v17_backup';
export const CURRENT_SCHEMA_VERSION = 18;

/** Hard Anti-Inflation Caps for v3.6b Sect Technology (safe for v3.5.12 6-Hero Endgame calibration!) */
export const SECT_TECH_CAPS = {
  atk: 8,   // max +8% Universal ATK
  def: 8,   // max +8% Universal DEF
  hp: 10,   // max +10% HP
  loot: 15, // max +15% Gold / Loot bonus
} as const;

export function getSectTechBonusesPure(state: Pick<GameState, 'sect'>): {
  atkPct: number;
  defPct: number;
  hpPct: number;
  lootPct: number;
} {
  const sect = state.sect;
  if (!sect || !sect.joined || !sect.tech) {
    return { atkPct: 0, defPct: 0, hpPct: 0, lootPct: 0 };
  }
  return {
    atkPct: Math.min(SECT_TECH_CAPS.atk, Math.max(0, Math.floor(sect.tech.atk ?? 0))),
    defPct: Math.min(SECT_TECH_CAPS.def, Math.max(0, Math.floor(sect.tech.def ?? 0))),
    hpPct: Math.min(SECT_TECH_CAPS.hp, Math.max(0, Math.floor(sect.tech.hp ?? 0))),
    lootPct: Math.min(SECT_TECH_CAPS.loot, Math.round(Math.max(0, Math.floor(sect.tech.loot ?? 0)) * 1.5 * 10) / 10),
  };
}

/** 3 Great Murim Factions (v3.5.12a) — 6 Heroes per Faction (1 of each Role), 2/4/6 Synergy Tiers */
export const FACTIONS: FactionDef[] = [
  {
    id: 'naga_kaisar',
    name: 'Sekte Naga Kaisar',
    shortName: 'Naga Kaisar',
    color: '#fbbf24',
    badgeCls: 'border-amber-400/55 bg-amber-950/55 text-amber-200',
    tagline: 'Barisan Kekaisaran · Perisai Awal, HP & Daya Gempur Seimbang',
    bonuses: [
      { pieces: 2, label: 'ATK +6% · HP +6%', atkPct: 6, hpPct: 6 },
      { pieces: 4, label: 'ATK +12% · HP +12% · Perisai Awal +8% HP', atkPct: 12, hpPct: 12, startShieldPct: 8 },
      {
        pieces: 6,
        label: 'ATK +20% · HP +18% · Perisai Awal +14% HP · Final DMG +6%',
        atkPct: 20,
        hpPct: 18,
        startShieldPct: 14,
        finalDmgPct: 6,
      },
    ],
  },
  {
    id: 'giok_abadi',
    name: 'Paviliun Giok Abadi',
    shortName: 'Giok Abadi',
    color: '#34d399',
    badgeCls: 'border-emerald-400/55 bg-emerald-950/55 text-emerald-200',
    tagline: 'Aliran Spiritual · Isi Qi Cepat, Pemulihan & Reaksi Qi',
    bonuses: [
      { pieces: 2, label: 'Isi Qi +6% · Healing +8%', qiGainPct: 6, healingPowerPct: 8 },
      {
        pieces: 4,
        label: 'Isi Qi +12% · Healing +14% · Akurasi Efek +10%',
        qiGainPct: 12,
        healingPowerPct: 14,
        effectAccPct: 10,
      },
      {
        pieces: 6,
        label: 'Isi Qi +20% · Healing +22% · Akurasi Efek +18% · Reaksi Qi +8%',
        qiGainPct: 20,
        healingPowerPct: 22,
        effectAccPct: 18,
        reactionDmgPct: 8,
      },
    ],
  },
  {
    id: 'gerhana_murim',
    name: 'Ordo Gerhana Murim',
    shortName: 'Gerhana Murim',
    color: '#c084fc',
    badgeCls: 'border-purple-400/55 bg-purple-950/55 text-purple-200',
    tagline: 'Bayangan Pemburu · CRIT, Crit DMG, Penetrasi & Eksekusi',
    bonuses: [
      { pieces: 2, label: 'CRIT +6% · Penetrasi +8%', critPct: 6, armorPenPct: 8 },
      {
        pieces: 4,
        label: 'CRIT +10% · Crit DMG +18% · Penetrasi +14% · SPD +10',
        critPct: 10,
        critDmgPct: 18,
        armorPenPct: 14,
        spd: 10,
      },
      {
        pieces: 6,
        label: 'CRIT +15% · Crit DMG +30% · Penetrasi +22% · SPD +18 · Eksekusi +8%',
        critPct: 15,
        critDmgPct: 30,
        armorPenPct: 22,
        spd: 18,
        executeDmgPct: 8,
      },
    ],
  },
];

export const FACTION_MAP = Object.fromEntries(FACTIONS.map((f) => [f.id, f])) as Record<HeroFactionId, FactionDef>;

export const DUNGEON_DIFFICULTIES: DungeonDifficultyDef[] = [
  {
    id: 'normal',
    label: 'Normal',
    shortLabel: 'Normal',
    color: '#34d399',
    badgeCls: 'border-emerald-400/60 bg-emerald-950/60 text-emerald-200',
    cpMult: 1,
    counterAddPct: 0,
    matMult: 1.0,
    goldMult: 1.0,
    reqPrevClears: 0,
    prevDifficulty: null,
    minGemTierBoost: 0,
    abyssCoinsBonus: 0,
    bookChanceBonus: 0,
    desc: '1× CP standar, terbuka sejak awal.',
  },
  {
    id: 'hard',
    label: 'Sulit',
    shortLabel: 'Sulit',
    color: '#38bdf8',
    badgeCls: 'border-sky-400/60 bg-sky-950/60 text-sky-200',
    cpMult: 2.8,
    counterAddPct: 15,
    matMult: 1.5,
    goldMult: 1.6,
    reqPrevClears: 3,
    prevDifficulty: 'normal',
    minGemTierBoost: 1,
    abyssCoinsBonus: 2,
    bookChanceBonus: 0.2,
    desc: '2,8× CP, +15% Counter-Stat · +50% Bahan, Kitab Jurus↑, Batu +1 Tier.',
  },
  {
    id: 'nightmare',
    label: 'Mimpi Buruk',
    shortLabel: 'M.Buruk',
    color: '#c084fc',
    badgeCls: 'border-purple-400/65 bg-purple-950/65 text-purple-200',
    cpMult: 7.5,
    counterAddPct: 35,
    matMult: 2.2,
    goldMult: 2.6,
    reqPrevClears: 3,
    prevDifficulty: 'hard',
    minGemTierBoost: 2,
    abyssCoinsBonus: 6,
    bookChanceBonus: 0.35,
    desc: '7,5× CP, +35% Counter-Stat · +120% Bahan, Batu T3–T4 & Koin Abyss.',
  },
  {
    id: 'hell',
    label: 'Neraka',
    shortLabel: 'Neraka',
    color: '#fb7185',
    badgeCls: 'border-rose-400/70 bg-rose-950/70 text-rose-200',
    cpMult: 18,
    counterAddPct: 60,
    matMult: 3.2,
    goldMult: 4.0,
    reqPrevClears: 3,
    prevDifficulty: 'nightmare',
    minGemTierBoost: 3,
    abyssCoinsBonus: 14,
    bookChanceBonus: 0.5,
    desc: '18× CP, +60% Counter-Stat · +220% Bahan, Batu T4–T5, Reforge & Gulungan.',
  },
];

export const DUNGEON_DIFFICULTY_MAP = Object.fromEntries(
  DUNGEON_DIFFICULTIES.map((d) => [d.id, d]),
) as Record<DungeonDifficulty, DungeonDifficultyDef>;

const LEGACY_PORTRAIT_MAP: Record<string, string> = {
  '/assets/portraits/char_swordsman.webp': '/assets/heroes/hero_kael.webp',
  '/assets/portraits/char_assassin.webp': '/assets/heroes/hero_vex.webp',
  '/assets/portraits/char_cultivator.webp': '/assets/heroes/hero_lyra.webp',
  '/assets/portraits/char_general.webp': '/assets/heroes/hero_aurelia.webp',
  '/assets/portraits/char_spearmaster.webp': '/assets/heroes/hero_shen_lei.webp',
  '/assets/portraits/char_rogue.webp': '/assets/heroes/hero_yue_ying.webp',
  '/assets/portraits/char_taoist.webp': '/assets/heroes/hero_qing_yun.webp',
  '/assets/portraits/char_guardian.webp': '/assets/heroes/hero_tie_shan.webp',
  '/assets/portraits/char_empress.webp': '/assets/heroes/hero_xue_ling.webp',
  '/assets/portraits/char_archer.webp': '/assets/heroes/hero_mo_yan.webp',
  '/assets/portraits/char_grandmaster.webp': '/assets/heroes/hero_bing_xin.webp',
  '/assets/portraits/char_dragonking.webp': '/assets/heroes/hero_long_di.webp',
};

const LEGACY_WEAPON_ICON_MAP: Record<string, string> = {
  '/assets/icons/ironwolf_weapon.webp': '/assets/weapons/wpn_shieldblade_t1.webp',
  '/assets/icons/crimsonasura_weapon.webp': '/assets/weapons/wpn_shieldblade_t3.webp',
  '/assets/icons/sets/celestialdragon_weapon.webp': '/assets/weapons/wpn_shieldblade_t4.webp',
  '/assets/icons/sets/voidphantom_weapon.webp': '/assets/weapons/wpn_twin_daggers_t4.webp',
  '/assets/icons/sets/primordial_weapon.webp': '/assets/weapons/wpn_dragon_glaive_t5.webp',
};

/** Normalize legacy persisted .png / pre-v3.5.5p3 asset paths to active .webp paths (0 HTTP 404) */
export function toWebpPath(path: string): string {
  const webp = path.replace(/\.png$/i, '.webp');
  if (LEGACY_PORTRAIT_MAP[webp]) return LEGACY_PORTRAIT_MAP[webp];
  if (LEGACY_WEAPON_ICON_MAP[webp]) return LEGACY_WEAPON_ICON_MAP[webp];
  if (webp.startsWith('/assets/enemies/')) {
    return webp.replace('/assets/enemies/mob_', '/assets/bosses/boss_').replace('/assets/enemies/', '/assets/bosses/');
  }
  return webp;
}

export const ITEM_ICONS = {
  qi_pill: '/assets/icons/items/item_qi_pill.webp',
  dragon_elixir: '/assets/icons/items/item_dragon_elixir.webp',
  luck_elixir: '/assets/icons/items/item_luck_elixir.webp',
  merchant_elixir: '/assets/icons/items/item_merchant_elixir.webp',
  stabilizer: '/assets/icons/items/item_stabilizer.webp',
  star_seal: '/assets/icons/items/item_stabilizer.webp',
  relic_chest: '/assets/icons/items/item_relic_chest.webp',
  skill_book: '/assets/icons/skill_book.webp',
  transfer_scroll: '/assets/icons/mat_blueprint_scroll.webp',
} as const;

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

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
export const ROLES = rolesData as RoleDef[];
export const DUNGEONS = dungeonsData as DungeonDef[];
export const MARKET_EVENTS = eventsData as MarketEventDef[];

const rawEnemyCatalog = enemiesData as { archetypes: EnemyArchetypeDef[]; enemies: EnemyDef[] };
export const ENEMY_ARCHETYPES = rawEnemyCatalog.archetypes;
export const ENEMIES = rawEnemyCatalog.enemies;

export const ROLE_MAP = Object.fromEntries(ROLES.map((r) => [r.id, r])) as Record<HeroRoleId, RoleDef>;
export const ENEMY_ARCHETYPE_MAP = Object.fromEntries(
  ENEMY_ARCHETYPES.map((a) => [a.id, a]),
) as Record<EnemyArchetypeId, EnemyArchetypeDef>;
export const ENEMY_MAP = Object.fromEntries(ENEMIES.map((e) => [e.id, e])) as Record<string, EnemyDef>;

export const ENEMY_CASTE_META: Record<EnemyCaste, { label: string; color: string; badgeCls: string }> = {
  minion: { label: 'Kroco', color: '#94a3b8', badgeCls: 'border-slate-500/60 bg-slate-900/80 text-slate-200' },
  elite: { label: 'Elit', color: '#c084fc', badgeCls: 'border-purple-400/70 bg-purple-950/80 text-purple-200' },
  miniboss: { label: 'Mini-Boss', color: '#fb923c', badgeCls: 'border-orange-400/80 bg-orange-950/85 text-orange-200' },
  boss: { label: 'BOSS', color: '#fb7185', badgeCls: 'border-rose-400 bg-rose-950/90 text-rose-100' },
};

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
    color: '#94a3b8',
    border: 'border-slate-500/75',
    bg: 'bg-slate-800/40',
    statMult: 1.0,
    priceMult: 1.0,
  },
  rare: {
    label: 'Rare',
    color: '#38bdf8',
    border: 'border-sky-400/85',
    bg: 'bg-sky-950/40',
    statMult: 1.22,
    priceMult: 1.38,
  },
  epic: {
    label: 'Epic',
    color: '#c084fc',
    border: 'border-purple-500/90',
    bg: 'bg-purple-950/45',
    statMult: 1.48,
    priceMult: 1.9,
  },
  legendary: {
    label: 'Legendary',
    color: '#fbbf24',
    border: 'border-amber-400',
    bg: 'bg-amber-950/45',
    statMult: 1.82,
    priceMult: 2.8,
  },
  mythic: {
    label: 'Mythic',
    color: '#f43f5e',
    border: 'border-rose-500',
    bg: 'bg-rose-950/60',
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

// 24 unique Murim customer personas using the unified v3.5.5p3 Hero portraits (prevents duplicate names/portraits in queue)
export const CUSTOMER_POOL = [
  { name: 'Wei Long', title: 'Pengawal Menara Barat', portrait: '/assets/heroes/hero_kael.webp' },
  { name: 'Jin Feng', title: 'Pendekar Bebas', portrait: '/assets/heroes/hero_kael.webp' },
  { name: 'Zhao Wu', title: 'Tetua Pedang Besi', portrait: '/assets/heroes/hero_kael.webp' },
  { name: 'Bai Han', title: 'Ksatria Kabut Utara', portrait: '/assets/heroes/hero_kael.webp' },
  { name: 'Gu Chen', title: 'Pengembara Bilah Hitam', portrait: '/assets/heroes/hero_kael.webp' },
  { name: 'Li Xuan', title: 'Kapten Sekte Langit', portrait: '/assets/heroes/hero_kael.webp' },
  { name: 'Shen Yue', title: 'Bayangan Paviliun', portrait: '/assets/heroes/hero_vex.webp' },
  { name: 'Xiao Hei', title: 'Mata-Mata Sekte', portrait: '/assets/heroes/hero_vex.webp' },
  { name: 'Mo Ying', title: 'Pembunuh Bulan Sabit', portrait: '/assets/heroes/hero_vex.webp' },
  { name: 'Ye Feng', title: 'Kurir Malam Giok', portrait: '/assets/heroes/hero_vex.webp' },
  { name: 'Rui Xie', title: 'Pemburu Buronan', portrait: '/assets/heroes/hero_vex.webp' },
  { name: 'Tang Jiu', title: 'Ahli Jarum Beracun', portrait: '/assets/heroes/hero_vex.webp' },
  { name: 'Mei Lin', title: 'Utusan Gunung Giok', portrait: '/assets/heroes/hero_lyra.webp' },
  { name: 'Qiu Lan', title: 'Tabib Rohani', portrait: '/assets/heroes/hero_lyra.webp' },
  { name: 'Su Wan', title: 'Pendeta Alkimia', portrait: '/assets/heroes/hero_lyra.webp' },
  { name: 'Hua Yao', title: 'Penjaga Formasi', portrait: '/assets/heroes/hero_lyra.webp' },
  { name: 'Ning Xue', title: 'Sarjana Qi Zamrud', portrait: '/assets/heroes/hero_lyra.webp' },
  { name: 'Yu Zhen', title: 'Sastrawati Pedang', portrait: '/assets/heroes/hero_lyra.webp' },
  { name: 'Jenderal Hua', title: 'Panglima Perbatasan', portrait: '/assets/heroes/hero_aurelia.webp' },
  { name: 'Kapten Lian', title: 'Komandan Istana', portrait: '/assets/heroes/hero_aurelia.webp' },
  { name: 'Nyonya Feng', title: 'Bangsawan Selatan', portrait: '/assets/heroes/hero_aurelia.webp' },
  { name: 'Surya Wei', title: 'Inspektur Kekaisaran', portrait: '/assets/heroes/hero_aurelia.webp' },
  { name: 'Panglima Qin', title: 'Penjaga Gerbang Emas', portrait: '/assets/heroes/hero_aurelia.webp' },
  { name: 'Laksamana Mei', title: 'Penguasa Sungai Merah', portrait: '/assets/heroes/hero_aurelia.webp' },
];

export const ARCHETYPES: { type: CustomerArchetype; mult: number; patience: number; weight: number }[] = [
  { type: 'Bangsawan Royal', mult: 1.28, patience: 110, weight: 20 },
  { type: 'Murid Sekte', mult: 1.04, patience: 95, weight: 35 },
  { type: 'Pedagang Pelit', mult: 0.88, patience: 78, weight: 25 },
  { type: 'Kolektor', mult: 1.38, patience: 88, weight: 20 },
];

export const SUBSTAT_GRADE_META: Record<
  SubStatGrade,
  { label: string; color: string; badgeCls: string; mult: number; rank: number; weight: number }
> = {
  B: {
    label: 'B',
    color: '#94a3b8',
    badgeCls: 'border-slate-500/60 bg-slate-800/85 text-slate-200',
    mult: 0.65,
    rank: 1,
    weight: 42,
  },
  A: {
    label: 'A',
    color: '#38bdf8',
    badgeCls: 'border-sky-400/75 bg-sky-950/85 text-sky-200',
    mult: 0.9,
    rank: 2,
    weight: 30,
  },
  S: {
    label: 'S',
    color: '#c084fc',
    badgeCls: 'border-purple-400/85 bg-purple-950/90 text-purple-200',
    mult: 1.25,
    rank: 3,
    weight: 17,
  },
  SS: {
    label: 'SS',
    color: '#fbbf24',
    badgeCls: 'border-amber-400 bg-amber-950/95 text-amber-200 shadow-[0_0_8px_rgba(251,191,36,0.45)]',
    mult: 1.75,
    rank: 4,
    weight: 8.5,
  },
  SSS: {
    label: 'SSS',
    color: '#fb7185',
    badgeCls: 'border-rose-300 bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500 text-black font-black shadow-[0_0_12px_rgba(251,113,133,0.75)]',
    mult: 2.4,
    rank: 5,
    weight: 2.5,
  },
};

export interface SubStatPoolEntry {
  key: SubStat['key'];
  label: string;
  min: number;
  max: number;
  suffix: string;
  tierScale: 'attr' | 'rate' | 'burst';
}

/**
 * Universal v3.5.12a Sub-Stat Gacha Pool:
 * - Zero dead path-locked P.ATK%/M.ATK%/P.DEF%/M.DEF% sub-stats!
 * - Uses universal `atkPct` (boosts both P.ATK & M.ATK) and `defPct` (boosts both P.DEF & M.DEF)
 *   so armor and adaptive weapons stay 100% transferable across Physical & Qi Heroes!
 */
export const SUBSTAT_POOL: SubStatPoolEntry[] = [
  { key: 'vitPct', label: 'VIT', min: 2.9, max: 4.5, suffix: '%', tierScale: 'attr' },
  { key: 'strPct', label: 'STR', min: 2.9, max: 4.5, suffix: '%', tierScale: 'attr' },
  { key: 'agiPct', label: 'AGI', min: 2.9, max: 4.5, suffix: '%', tierScale: 'attr' },
  { key: 'intPct', label: 'INT', min: 2.9, max: 4.5, suffix: '%', tierScale: 'attr' },
  { key: 'spiPct', label: 'SPI', min: 2.9, max: 4.5, suffix: '%', tierScale: 'attr' },
  { key: 'atkPct', label: 'ATK', min: 3.1, max: 4.8, suffix: '%', tierScale: 'attr' },
  { key: 'hpPct', label: 'HP', min: 2.9, max: 4.5, suffix: '%', tierScale: 'attr' },
  { key: 'defPct', label: 'DEF', min: 3.1, max: 4.8, suffix: '%', tierScale: 'attr' },
  { key: 'critDmg', label: 'Crit DMG', min: 3.4, max: 5.4, suffix: '%', tierScale: 'burst' },
  { key: 'skillDmgPct', label: 'Skill DMG', min: 3.0, max: 4.8, suffix: '%', tierScale: 'burst' },
  { key: 'healingPowerPct', label: 'Healing Power', min: 5.1, max: 7.9, suffix: '%', tierScale: 'burst' },
  { key: 'bossDmg', label: 'Boss DMG', min: 4.2, max: 6.8, suffix: '%', tierScale: 'burst' },
  { key: 'crit', label: 'CRIT', min: 2.3, max: 3.9, suffix: '%', tierScale: 'rate' },
  { key: 'armorPen', label: 'Penetrasi', min: 2.3, max: 3.9, suffix: '%', tierScale: 'rate' },
  { key: 'dmgRed', label: 'Reduksi DMG', min: 2.3, max: 3.9, suffix: '%', tierScale: 'rate' },
  { key: 'blockPct', label: 'Blokir', min: 2.3, max: 3.9, suffix: '%', tierScale: 'rate' },
  { key: 'eva', label: 'Hindaran', min: 2.3, max: 3.9, suffix: '%', tierScale: 'rate' },
  { key: 'acc', label: 'Akurasi', min: 2.3, max: 3.9, suffix: '%', tierScale: 'rate' },
  { key: 'effectAccPct', label: 'Akurasi Efek', min: 2.3, max: 3.9, suffix: '%', tierScale: 'rate' },
  { key: 'qiGainPct', label: 'Isi Qi', min: 2.3, max: 3.9, suffix: '%', tierScale: 'rate' },
  { key: 'healingReceivedPct', label: 'Pemulihan Diterima', min: 2.8, max: 5.0, suffix: '%', tierScale: 'rate' },
  { key: 'hpRegenPct', label: 'Regen HP/d', min: 0.42, max: 0.84, suffix: '%', tierScale: 'rate' },
  { key: 'lifesteal', label: 'Lifesteal', min: 0.9, max: 1.7, suffix: '%', tierScale: 'rate' },
  { key: 'spd', label: 'SPD', min: 2.5, max: 4.5, suffix: '', tierScale: 'rate' },
];

export const SUBSTAT_POOL_MAP = Object.fromEntries(
  SUBSTAT_POOL.map((e) => [e.key, e]),
) as Record<SubStat['key'], SubStatPoolEntry>;

const SUBSTAT_GRADE_ORDER_ASC: SubStatGrade[] = ['B', 'A', 'S', 'SS', 'SSS'];
const SUBSTAT_GRADE_UPPER_RATIOS = [0.37, 0.53, 0.7, 0.87, 1.0] as const;

export function getSubStatTierMultiplier(tier: number): number {
  return 1 + (Math.max(1, Math.min(5, Math.floor(tier))) - 1) * 0.12;
}

/**
 * Strictly disjoint, zero-overlap value band for any Sub-Stat × Tier × Grade (B < A < S < SS < SSS).
 * Preserves the exact T1–T5 combat ceiling (`def.max * tierMult * SSS.mult`) so endgame balance & CP stay intact.
 */
export function getSubStatGradeRange(
  key: SubStat['key'],
  tier: number,
  grade: SubStatGrade,
): { min: number; max: number; tierMax: number; step: number } {
  const def = SUBSTAT_POOL_MAP[key];
  if (!def) return { min: 1, max: 1, tierMax: 1, step: 1 };
  const tierMult = getSubStatTierMultiplier(tier);
  const sssMult = SUBSTAT_GRADE_META.SSS.mult;
  const targetIdx = Math.max(0, SUBSTAT_GRADE_ORDER_ASC.indexOf(grade));

  if (key === 'hpRegenPct') {
    const ceilTenths = Math.max(10, Math.round(def.max * tierMult * sssMult * 10));
    let prevMax = 0;
    let lo = 2;
    let hi = ceilTenths;
    for (let i = 0; i <= targetIdx; i++) {
      const rem = 4 - i;
      lo = i === 0 ? Math.max(2, Math.round(ceilTenths * 0.22)) : prevMax + 1;
      const rawHi = i === 4 ? ceilTenths : Math.round(ceilTenths * SUBSTAT_GRADE_UPPER_RATIOS[i]);
      hi = Math.max(lo, Math.min(ceilTenths - rem, rawHi));
      prevMax = hi;
    }
    return { min: lo / 10, max: hi / 10, tierMax: ceilTenths / 10, step: 0.1 };
  }

  const ceil = Math.max(5, Math.round(def.max * tierMult * sssMult));
  let prevMax = 0;
  let lo = 1;
  let hi = ceil;
  for (let i = 0; i <= targetIdx; i++) {
    const rem = 4 - i;
    lo = i === 0 ? Math.max(1, Math.round(ceil * 0.22)) : prevMax + 1;
    const rawHi = i === 4 ? ceil : Math.round(ceil * SUBSTAT_GRADE_UPPER_RATIOS[i]);
    hi = Math.max(lo, Math.min(ceil - rem, rawHi));
    prevMax = hi;
  }
  return { min: lo, max: hi, tierMax: ceil, step: 1 };
}

export function inferSubStatGradeByValue(key: SubStat['key'], value: number, tier: number): SubStatGrade {
  if (!SUBSTAT_POOL_MAP[key]) {
    return value >= 120 ? 'S' : value >= 40 ? 'A' : 'B';
  }
  for (let i = SUBSTAT_GRADE_ORDER_ASC.length - 1; i >= 0; i--) {
    const g = SUBSTAT_GRADE_ORDER_ASC[i];
    if (value >= getSubStatGradeRange(key, tier, g).min) return g;
  }
  return 'B';
}

/** Adaptive-path Role Weapon Sub-Stat pools (v3.5.12a: uses universal ATK% & DEF% so 1 weapon fits Physical & Qi Heroes of its Role!) */
export const WEAPON_CLASS_SUBSTAT_KEYS: Record<WeaponClass, SubStat['key'][]> = {
  shieldblade: ['vitPct', 'defPct', 'hpPct', 'dmgRed', 'blockPct', 'healingReceivedPct', 'hpRegenPct', 'qiGainPct'],
  twin_daggers: ['agiPct', 'atkPct', 'crit', 'critDmg', 'armorPen', 'spd', 'eva', 'bossDmg'],
  spirit_staff: ['intPct', 'atkPct', 'skillDmgPct', 'critDmg', 'crit', 'qiGainPct', 'armorPen', 'bossDmg'],
  jade_fan: ['spiPct', 'defPct', 'hpPct', 'healingPowerPct', 'qiGainPct', 'dmgRed', 'spd', 'healingReceivedPct'],
  dragon_glaive: ['strPct', 'atkPct', 'hpPct', 'lifesteal', 'crit', 'armorPen', 'hpRegenPct', 'bossDmg'],
  seal_flute: ['intPct', 'atkPct', 'effectAccPct', 'spd', 'acc', 'qiGainPct', 'skillDmgPct', 'armorPen'],
};

/**
 * Slot-Identity Universal Sub-Stat pools (v3.6.2b):
 * - armor (8):  100% Pure DEF & Sustain (no ATK/CRIT/STR/SPI/HealingPower).
 * - helm (11):  DEF & Focus/Spirit (0 ATK/CRIT; adds Accuracy, EffectAcc, Isi Qi & SPI for symmetric 3-slot primary attrs).
 * - boots (10): Mobility, Tempo & Light Offense (SPD, ATK%, AGI/STR/INT%, CRIT, Evasion, Isi Qi, HP/DEF).
 * - ring (12):  Focused Offense, Burst & Tempo (trimmed from 19 -> 12; Tank/Support target SPD/Isi Qi/EffectAcc).
 * - amulet (12): Skill, Spirit Buffs & Sustain (flexible accessory for all 6 Roles).
 */
export const SLOT_SUBSTAT_KEYS: Record<SlotId, SubStat['key'][]> = {
  weapon: ['vitPct', 'strPct', 'agiPct', 'intPct', 'spiPct', 'atkPct', 'defPct', 'critDmg', 'crit', 'armorPen', 'blockPct', 'skillDmgPct', 'healingPowerPct', 'healingReceivedPct', 'hpRegenPct', 'effectAccPct', 'qiGainPct', 'lifesteal'],
  helm: ['vitPct', 'hpPct', 'defPct', 'dmgRed', 'blockPct', 'healingReceivedPct', 'hpRegenPct', 'spiPct', 'acc', 'effectAccPct', 'qiGainPct'],
  armor: ['vitPct', 'hpPct', 'defPct', 'dmgRed', 'blockPct', 'healingReceivedPct', 'hpRegenPct', 'eva'],
  boots: ['spd', 'atkPct', 'agiPct', 'strPct', 'intPct', 'crit', 'eva', 'qiGainPct', 'hpPct', 'defPct'],
  ring: ['atkPct', 'crit', 'critDmg', 'armorPen', 'bossDmg', 'lifesteal', 'strPct', 'agiPct', 'intPct', 'effectAccPct', 'spd', 'qiGainPct'],
  amulet: ['skillDmgPct', 'healingPowerPct', 'healingReceivedPct', 'qiGainPct', 'bossDmg', 'critDmg', 'atkPct', 'spiPct', 'vitPct', 'hpPct', 'defPct', 'dmgRed'],
};

export function getSubStatKeysForItem(slot: SlotId, weaponClass?: WeaponClass): SubStat['key'][] {
  if (slot === 'weapon' && weaponClass && WEAPON_CLASS_SUBSTAT_KEYS[weaponClass]) {
    return WEAPON_CLASS_SUBSTAT_KEYS[weaponClass];
  }
  return SLOT_SUBSTAT_KEYS[slot] ?? SLOT_SUBSTAT_KEYS.weapon;
}

/** Centralized gameplay balance constants (kept in engine so actions remain thin glue) */
export const REFORGE_GOLD_COST = 120;
export const REFORGE_STONE_COST = 2;
export const RELIC_PULL_GOLD_COST: Record<1 | 10 | 100 | 1000, number> = {
  1: 150,
  10: 1350,
  100: 13500,
  1000: 135000,
};

export function getRelicPullGoldCost(count: number): number {
  const n = Math.max(1, Math.floor(count));
  if (n === 1) return 150;
  return n * 135; // 10% bulk discount: 10x=1,350g, 100x=13,500g, 1000x=135,000g
}
export const SHOP_DAILY_SALES_TARGET = 4;
export const AUTO_SALVAGE_INVENTORY_LIMIT = 18;
export const BLACK_MARKET_RESTOCK_MS = 3 * 60 * 1000;
export const AUCTION_MARKET_REFRESH_COST = 150;
export const PASS_XP_REWARDS = {
  forge: 18,
  enhanceSuccess: 15,
  enhanceFail: 8,
  sell: 20,
  autoSell: 16,
  expedition: 32,
  autoRaid: 28,
  abyss: 28,
  autoAbyss: 24,
  worldBoss: 35,
} as const;

export function getMaxShopQueue(rackLevel: number): number {
  return Math.min(5, 2 + Math.max(1, rackLevel));
}

/** Recalibrated v3.5.5 Part 2 10-Star Awakening (★1–★5 Gold Mechanical + ★6–★10 Red Transcendence) */
export const MAX_HERO_STARS = 10;
export const AWAKENING_STAT_MULTIPLIERS = [
  1.0,  // ★0 (locked placeholder)
  1.0,  // ★1
  1.15, // ★2 (+Pasif S4)
  1.32, // ★3 (+Evolusi S2)
  1.52, // ★4 (+Aura Regu)
  1.75, // ★5 (+Evolusi S3 & +15% Atribut Utama)
  1.9,  // ★6 (Merah 1)
  2.06, // ★7 (Merah 2)
  2.23, // ★8 (Merah 3)
  2.41, // ★9 (Merah 4)
  2.6,  // ★10 (Merah 5 Maks)
] as const;

/** Shard cost to advance FROM `stars` -> `stars + 1` (0->1 = Recruit 30 shards, 9->10 = 800 shards) */
export const HERO_AWAKENING_SHARD_COSTS: Record<number, number> = {
  0: 30,
  1: 30,
  2: 60,
  3: 100,
  4: 150,
  5: 200,
  6: 300,
  7: 450,
  8: 600,
  9: 800,
};

export const STARTER_UNLOCKED_NEW_HEROES = ['zhen_wu', 'su_yan', 'hua_ling'] as const;
export const STARTER_LOCKED_NEW_HEROES = ['lin_ying', 'lei_gang', 'mei_zhu'] as const;

export function getAwakeningStatMultiplier(stars: number): number {
  const s = Math.max(0, Math.min(MAX_HERO_STARS, Math.floor(stars)));
  return AWAKENING_STAT_MULTIPLIERS[s];
}

export const VIP_TIERS: {
  level: number;
  name: string;
  threshold: number;
  forgeSpeedBonusPct: number;
  extraAuctionSlots: number;
  auctionTaxRate: number;
  offlineGoldBonusPct: number;
  perkLabel: string;
}[] = [
  { level: 0, name: 'Pendekar', threshold: 0, forgeSpeedBonusPct: 0, extraAuctionSlots: 0, auctionTaxRate: 0.05, offlineGoldBonusPct: 0, perkLabel: 'Standar bengkel (Pajak Lelang 5%)' },
  { level: 1, name: 'Patron I', threshold: 50, forgeSpeedBonusPct: 10, extraAuctionSlots: 1, auctionTaxRate: 0.05, offlineGoldBonusPct: 10, perkLabel: '+10% Auto-Forge, +1 Slot Lelang, +10% Offline' },
  { level: 2, name: 'Patron II', threshold: 150, forgeSpeedBonusPct: 15, extraAuctionSlots: 1, auctionTaxRate: 0.04, offlineGoldBonusPct: 15, perkLabel: '+15% Auto-Forge, +1 Slot Lelang, Pajak 4%' },
  { level: 3, name: 'Patron III', threshold: 350, forgeSpeedBonusPct: 20, extraAuctionSlots: 2, auctionTaxRate: 0.04, offlineGoldBonusPct: 20, perkLabel: '+20% Auto-Forge, +2 Slot Lelang, Pajak 4%' },
  { level: 4, name: 'Patron IV', threshold: 650, forgeSpeedBonusPct: 25, extraAuctionSlots: 2, auctionTaxRate: 0.03, offlineGoldBonusPct: 30, perkLabel: '+25% Auto-Forge, +2 Slot Lelang, Pajak 3%' },
  { level: 5, name: 'Patron Kaisar', threshold: 1100, forgeSpeedBonusPct: 35, extraAuctionSlots: 3, auctionTaxRate: 0.02, offlineGoldBonusPct: 45, perkLabel: '+35% Auto-Forge, +3 Slot Lelang, Pajak 2%' },
];

export function getVipTierInfo(vipPoints = 0): VipTierInfo {
  const pts = Math.max(0, Math.floor(vipPoints));
  let current = VIP_TIERS[0];
  let nextThreshold: number | null = VIP_TIERS[1].threshold;
  for (let i = 0; i < VIP_TIERS.length; i++) {
    if (pts >= VIP_TIERS[i].threshold) {
      current = VIP_TIERS[i];
      nextThreshold = VIP_TIERS[i + 1]?.threshold ?? null;
    }
  }
  return {
    level: current.level,
    name: current.name,
    points: pts,
    nextThreshold,
    forgeSpeedBonusPct: current.forgeSpeedBonusPct,
    extraAuctionSlots: current.extraAuctionSlots,
    auctionTaxRate: current.auctionTaxRate,
    offlineGoldBonusPct: current.offlineGoldBonusPct,
    perkLabel: current.perkLabel,
  };
}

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

export function getTodayKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** ISO-8601 week key (YYYY-Www), resetting Monday 00:00 local time */
export function getWeekKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayNum = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNum + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const firstDayNum = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - firstDayNum + 3);
  const weekNo = 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000));
  return `${target.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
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

export const MAIN_SQUAD_DEFAULT_SLOTS: string[] = [
  'kael',
  'shen_lei',
  'qing_yun',
  'vex',
  'aurelia',
  'lyra',
];

export const SQUAD_UNLOCK_CONFIG: Record<
  SquadId,
  { name: string; reqRepLv: number; reqFloor: number; goldCost: number; defaultHeroIds: string[] }
> = {
  1: {
    name: 'Regu Utama',
    reqRepLv: 1,
    reqFloor: 0,
    goldCost: 0,
    defaultHeroIds: [...MAIN_SQUAD_DEFAULT_SLOTS],
  },
  2: { name: 'Regu 2 (Legacy)', reqRepLv: 5, reqFloor: 20, goldCost: 25000, defaultHeroIds: ['shen_lei', 'yue_ying', 'qing_yun', 'tie_shan'] },
  3: { name: 'Regu 3 (Legacy)', reqRepLv: 10, reqFloor: 50, goldCost: 150000, defaultHeroIds: ['xue_ling', 'mo_yan', 'bing_xin', 'long_di'] },
};

/** v3.5.12a: Single Main Squad with 6 Free Tactical Slots (3 Depan + 3 Belakang) */
export function createDefaultSquads(seedAutoRaid = false, seedDungeonId = 'crypt_iron'): SquadState[] {
  return [
    {
      id: 1,
      name: 'Regu Utama',
      unlocked: true,
      heroIds: [...MAIN_SQUAD_DEFAULT_SLOTS],
      slots: [...MAIN_SQUAD_DEFAULT_SLOTS],
      companionId: null,
      autoRaid: seedAutoRaid,
      autoRaidDungeonId: seedDungeonId,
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

export function getActiveTitle(state: GameState): TitleDef | null {
  if (!state.activeTitleId) return null;
  return TITLE_MAP[state.activeTitleId] ?? null;
}

export function getUpgradeCost(key: WorkshopKey, currentLevel: number): number {
  const meta = WORKSHOP_META[key];
  return Math.round(meta.baseCost * Math.pow(1.65, currentLevel - 1));
}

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
  const sectLootMult = 1 + getSectTechBonusesPure(state).lootPct / 100;
  return {
    dragonActive,
    luckActive,
    merchantActive,
    forgeQualityBonus: dragonActive ? 20 : 0,
    forgeRarityBonus: dragonActive ? 15 : 0,
    lootMult: (luckActive ? 1.4 : 1.0) * sectLootMult,
    shopPriceMult: merchantActive ? 1.3 : 1.0,
  };
}

export const REDEEM_CODES: Record<
  string,
  {
    label: string;
    gold: number;
    jade?: number;
    stones?: number;
    tickets?: number;
    stabilizer?: number;
    reforge?: number;
    starSeal?: number;
    mats?: Partial<Record<MaterialId, number>>;
    potions?: Partial<Record<Exclude<PotionId, 'stabilizer'>, number>>;
  }
> = {
  MURIM2026: { label: '500g + 3 Tiket Suplai + 2 Pil Qi', gold: 500, tickets: 3, potions: { qi_pill: 2 } },
  ASURA888: { label: '888g + 2 Inti Iblis + 1 Phoenix', gold: 888, mats: { demon_core: 2, phoenix_ingot: 1 } },
  FORGEVIP: { label: '600g + 2 Stabilizer + 2 Reforge + 1 Segel Bintang', gold: 600, stabilizer: 2, reforge: 2, starSeal: 1 },
  JADEBLADE: { label: '450g + 5 Kristal Giok + 1 Api Naga', gold: 450, mats: { jade_crystal: 5 }, potions: { dragon_elixir: 1 } },
  BLACKSMITH: { label: '400g + 6 Batu+ + 2 Tiket Suplai', gold: 400, stones: 6, tickets: 2 },
  TESTGIOK10M: { label: '10.000.000 Giok Abadi (Uji Coba)', gold: 0, jade: 10_000_000 },
  TESTGIOK20M: { label: '20.000.000 Giok Abadi (Uji Coba)', gold: 0, jade: 20_000_000 },
};

export function createWelcomeMail(): InboxMail {
  return {
    id: 'mail_welcome_v21',
    title: 'Salam Pembuka Murim Forge v2.1',
    sender: 'Dewan Murim',
    body: 'Nikmati Auto Hub, Ramuan Alkimia, Batu Roh, Hero Awakening & Peti Suplai Bengkel! Gunakan juga kode redeem MURIM2026.',
    createdAt: Date.now(),
    claimed: false,
    rewardGold: 300,
    rewardTickets: 2,
    rewardStones: 4,
    rewardPotions: { qi_pill: 2, luck_elixir: 1 },
  };
}

export function createMigrationV15Mail(): InboxMail {
  return {
    id: 'mail_migration_v15',
    title: 'Kompensasi Kalibrasi Agung v3.5.5',
    sender: 'Dewan Agung Murim',
    body: 'Seluruh senjata yang terpasang di Hero telah disesuaikan ke 6 Kelas Senjata Role tanpa kehilangan level +, bintang ★, maupun Batu Roh. Gunakan +150 Reforge Essence & +5 Gulungan Pewarisan ini untuk meracik build Role baru!',
    createdAt: Date.now(),
    claimed: false,
    rewardReforge: 150,
    rewardTransferScrolls: 5,
  };
}

export function createMigrationV16Mail(
  rewardTickets: number,
  rewardSkillBooks: number,
  rewardAbyssCoins: number,
  compressedTotal: number,
): InboxMail {
  return {
    id: 'mail_migration_v16',
    title: 'Kompensasi Ekonomi Shard & 18 Hero (v3.5.5 Part 2)',
    sender: 'Dewan Agung Murim',
    body: `Selamat datang di era 18 Hero (6 Role × 3 Hero), Formasi Regu 4 Slot Bebas, dan Awakening ★1–★10! Sebanyak ${compressedTotal.toLocaleString('id-ID')} kelebihan Shard lama telah dikalibrasi adil ke sistem Shard Langka dan dikompensasi dengan hadiah progresi berikut. 3 Pendekar baru (Zhen Wu, Su Yan, Hua Ling) langsung bergabung di ★1!`,
    createdAt: Date.now(),
    claimed: false,
    rewardTickets,
    rewardSkillBooks,
    rewardAbyssCoins,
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
    autoRaidHeroIds: [...MAIN_SQUAD_DEFAULT_SLOTS],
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
  const lockedSet = new Set<string>(STARTER_LOCKED_NEW_HEROES);
  const starterMainSet = new Set<string>(MAIN_SQUAD_DEFAULT_SLOTS);
  const out: Record<string, HeroAwakeningEntry> = {};
  HEROES.forEach((h) => {
    if (lockedSet.has(h.id)) {
      out[h.id] = { stars: 0, shards: 15 }; // 15/30 shards toward recruiting at ★1
    } else {
      out[h.id] = { stars: 1, shards: starterMainSet.has(h.id) ? 5 : 3 };
    }
  });
  return out;
}

export function createDefaultHeroSkillLevels(): Record<string, [number, number, number]> {
  const out: Record<string, [number, number, number]> = {};
  HEROES.forEach((h) => {
    out[h.id] = [1, 1, 1];
  });
  return out;
}

/** Complete Material & Progression Item Guide Catalog ("Untuk Apa & Dapat Di Mana") */
export const ITEM_INFO_CATALOG: Record<string, ItemInfoDef> = {
  ...Object.fromEntries(
    MATERIALS.map((m) => [
      m.id,
      {
        id: m.id,
        name: m.name,
        icon: m.icon,
        category: m.category ?? 'forge',
        rarity: m.rarity,
        description: m.description,
        uses: m.uses ?? ['Bahan utama Bengkel Tempa'],
        sources: m.sources ?? [{ label: MATERIAL_SOURCES[m.id].source, navTab: MATERIAL_SOURCES[m.id].targetTab }],
      } satisfies ItemInfoDef,
    ]),
  ),
  stabilizer: {
    id: 'stabilizer',
    name: 'Batu Stabilizer',
    icon: ITEM_ICONS.stabilizer,
    category: 'enhance',
    rarity: 'epic',
    description: 'Batu penyeimbang Qi yang menambah +20% peluang sukses penguatan tingkat tinggi (+10 s/d +90).',
    uses: ['Penguatan Equipment (+10..+90)', 'Daur Ulang Alkimia → Reforge Essence atau Batu+'],
    sources: [
      { label: 'Racik di Stasiun Alkimia (tidak dijual bebas Gold)', navTab: 'forge', forgeSubTab: 'alchemy' },
      { label: 'Kios Harian (-35%) & Black Market', navTab: 'shop' },
      { label: 'Peti Suplai Bengkel & Menara Abyss Lt.10+', navTab: 'expedition' },
    ],
  },
  reforge_essence: {
    id: 'reforge_essence',
    name: 'Reforge Essence',
    icon: '/assets/icons/mat_jade_crystal.webp',
    category: 'enhance',
    rarity: 'epic',
    description: 'Intisari kristal murni untuk Gacha baris Potensi B–SSS pada Equipment.',
    uses: ['Gacha Sub-Stat & Potensi (1× / 10× Auto-Stop SS/SSS)'],
    sources: [
      { label: 'Daur Ulang Alkimia (5× Stabilizer → 1× Essence)', navTab: 'forge', forgeSubTab: 'alchemy' },
      { label: 'Kios Harian (-40%) & Toko Tukar (Koin Abyss)', navTab: 'shop' },
      { label: 'Dungeon Neraka (45%), Boss Abyss (Lt.5/10) & Peti Suplai', navTab: 'expedition' },
    ],
  },
  star_seal: {
    id: 'star_seal',
    name: 'Segel Pelindung Bintang',
    icon: ITEM_ICONS.star_seal,
    tintStarSeal: true,
    category: 'enhance',
    rarity: 'mythic',
    description: 'Jimat keramat yang melindungi Equipment atau Batu T5 utama 100% dari kehancuran saat gagal Ascension.',
    uses: ['Ascension Equipment ★0–★5 tanpa risiko hancur', 'Ascension Batu Roh T5 ★0–★5'],
    sources: [
      { label: 'Aktivitas Mingguan 100 Poin (+2 Segel/minggu)', navTab: 'home' },
      { label: 'Toko Tukar (Lencana Boss / Koin Arena) & Toko Sekte', navTab: 'shop' },
      { label: 'Boss Menara Abyss (kelipatan 10) & World Boss', navTab: 'expedition' },
      { label: 'Toko Giok Abadi', navTab: 'home' },
    ],
  },
  transfer_scroll: {
    id: 'transfer_scroll',
    name: 'Gulungan Pewarisan',
    icon: ITEM_ICONS.transfer_scroll,
    category: 'enhance',
    rarity: 'legendary',
    description: 'Naskah pewarisan non-destruktif untuk memindahkan level +90 antar equipment slot sama tanpa biaya Gold/Batu+.',
    uses: ['Transfer / Tukar Level Equipment di Penguatan (+90)'],
    sources: [
      { label: 'Aktivitas Harian 100 Poin (+1/hari)', navTab: 'home' },
      { label: 'Kios Harian (-50%) & Toko Tukar (Koin Abyss)', navTab: 'shop' },
      { label: 'Hadiah Kontrak Sekte di Kasir Toko', navTab: 'shop' },
      { label: 'Dungeon Neraka (18%) & Milestone Lantai Abyss (Lt.25–200)', navTab: 'expedition' },
    ],
  },
  skill_book: {
    id: 'skill_book',
    name: 'Kitab Jurus Murim',
    icon: ITEM_ICONS.skill_book,
    category: 'hero',
    rarity: 'epic',
    description: 'Kitab rahasia sekte untuk menaikkan level Jurus S1–S3 Hero (Lv.1 → Lv.10) dan memangkas Cooldown.',
    uses: ['Upgrade Jurus S1–S3 di Tab Hero'],
    sources: [
      { label: 'Aktivitas Harian (60 Poin) & Mingguan (50 Poin)', navTab: 'home' },
      { label: 'Dungeon T2–T5, Menara Abyss & World Boss', navTab: 'expedition' },
      { label: 'Konversi Over-Shard ★5 di Alkimia', navTab: 'forge', forgeSubTab: 'alchemy' },
      { label: 'Kontrak Sekte, Kios Harian & Toko Tukar', navTab: 'shop' },
    ],
  },
  jade_currency: {
    id: 'jade_currency',
    name: 'Giok Abadi',
    icon: '/assets/icons/mat_jade_crystal.webp',
    category: 'currency',
    rarity: 'mythic',
    description: 'Mata uang premium Murim yang bisa didapat gratis tiap hari/minggu dari Aktivitas Misi, serta lewat Paviliun Top-Up.',
    uses: [
      'Tukar Giok → Gold Instan (klik tombol + di samping Gold)',
      'Belanja Toko Giok Abadi (Segel ★, Kitab Jurus, Tiket Suplai, Shard)',
    ],
    sources: [
      { label: 'Aktivitas Harian (hingga 200 Giok/hari) & Mingguan (800 Giok/minggu)', navTab: 'home' },
      { label: 'Paviliun Top-Up & Kartu Bulanan (1×/hari)', navTab: 'home' },
    ],
  },
  relic_ticket: {
    id: 'relic_ticket',
    name: 'Tiket Suplai Bengkel',
    icon: ITEM_ICONS.relic_chest,
    category: 'currency',
    rarity: 'epic',
    description: 'Tiket khusus membuka Peti Suplai Bengkel berisi Reforge Essence, Kitab Jurus, Debu Kitab, Stabilizer, Batu T1–T2, & Bahan.',
    uses: ['Buka 1× / 10× / 100× / 1000× di Peti Suplai Bengkel (100% khusus Tiket)'],
    sources: [
      { label: 'Aktivitas Harian (4 Tiket/hari) & Mingguan (13 Tiket/minggu)', navTab: 'home' },
      { label: 'Drop Dungeon, Menara Abyss & Kartu Bulanan', navTab: 'expedition' },
    ],
  },
  abyss_coin: {
    id: 'abyss_coin',
    name: 'Koin Abyss',
    icon: '/assets/icons/mat_enhance_stone.webp',
    category: 'currency',
    rarity: 'epic',
    description: 'Mata uang kehormatan penakluk Menara Abyss & penyelesai Kontrak Sekte.',
    uses: ['Toko Tukar (Hero Shard, Kitab Jurus, Gulungan, 50× Batu+)', 'Kultivasi Meridian & Upgrade Pusaka Regu'],
    sources: [
      { label: 'Menara Abyss (Lantai, Sapu Harian 1×/Hari & Milestone Lt.25–200)', navTab: 'expedition' },
      { label: 'Dungeon Kesulitan Sulit / Mimpi Buruk / Neraka', navTab: 'expedition' },
      { label: 'Kontrak Sekte di Kasir Toko', navTab: 'shop' },
    ],
  },
  boss_medal: {
    id: 'boss_medal',
    name: 'Lencana Boss',
    icon: '/assets/icons/mat_demon_core.webp',
    category: 'currency',
    rarity: 'mythic',
    description: 'Lencana perburuan Tian Mo yang hanya diperoleh dari pertempuran World Boss.',
    uses: ['Toko Tukar (Segel Bintang, Batu T3–T4, Sisik T4, Esensi T5)', 'Buka & Upgrade Pusaka Regu Endgame'],
    sources: [
      { label: 'Serang World Boss, 6 Milestone Damage & Peringkat Siklus', navTab: 'expedition' },
      { label: 'Milestone Skor Raid Mingguan (3 Fase · Regu Utama)', navTab: 'expedition' },
    ],
  },
  arena_coin: {
    id: 'arena_coin',
    name: 'Koin Arena Murim',
    icon: '/assets/icons/mat_phoenix_ingot.webp',
    category: 'currency',
    rarity: 'legendary',
    description: 'Koin kehormatan duel 6v6 Hero-vs-Hero di Arena Murim dan Gaji Harian Liga.',
    uses: [
      'Toko Tukar → Penukaran Koin Arena (Hero Shard, Segel ★, Gulungan, Kitab, Batu T3–T4)',
    ],
    sources: [
      { label: 'Ekspedisi → Arena Murim 6v6 (Menang/Kalah tetap dapat Koin)', navTab: 'expedition' },
      { label: 'Klaim Gaji Harian Liga Arena (40–180 Koin/hari)', navTab: 'expedition' },
    ],
  },
  blade_pill: {
    id: 'blade_pill',
    name: 'Pil Pedang Bara',
    icon: ITEM_ICONS.dragon_elixir,
    category: 'hero',
    rarity: 'epic',
    description: 'Pil abadi penempa tenaga dalam yang menambah +18 ATK & +4% CritDMG permanen (maks 30/Hero).',
    uses: ['Minumkan di Tab Hero → Kultivasi & Pil'],
    sources: [{ label: 'Tungku Pil Abadi di Stasiun Alkimia', navTab: 'forge', forgeSubTab: 'alchemy' }],
  },
  dragon_blood_pill: {
    id: 'dragon_blood_pill',
    name: 'Pil Darah Naga',
    icon: ITEM_ICONS.qi_pill,
    category: 'hero',
    rarity: 'epic',
    description: 'Pil abadi penguat raga yang menambah +160 HP & +1% Lifesteal permanen (maks 30/Hero).',
    uses: ['Minumkan di Tab Hero → Kultivasi & Pil'],
    sources: [{ label: 'Tungku Pil Abadi di Stasiun Alkimia', navTab: 'forge', forgeSubTab: 'alchemy' }],
  },
  jade_armor_pill: {
    id: 'jade_armor_pill',
    name: 'Pil Zirah Giok',
    icon: ITEM_ICONS.luck_elixir,
    category: 'hero',
    rarity: 'epic',
    description: 'Pil abadi pelindung meridian yang menambah +14 DEF & +1% Reduksi DMG permanen (maks 30/Hero).',
    uses: ['Minumkan di Tab Hero → Kultivasi & Pil'],
    sources: [{ label: 'Tungku Pil Abadi di Stasiun Alkimia', navTab: 'forge', forgeSubTab: 'alchemy' }],
  },
  qi_pill: {
    id: 'qi_pill',
    name: 'Pil Pemulih Qi',
    icon: ITEM_ICONS.qi_pill,
    category: 'hero',
    rarity: 'rare',
    description: 'Ramuan tempur yang memberi +20% CP efektif & +25% peluang menang selama Raid, Abyss, & World Boss.',
    uses: ['Otomatis dipakai saat Raid Dungeon, Menara Abyss, & World Boss 60d'],
    sources: [
      { label: 'Racik di Stasiun Alkimia', navTab: 'forge', forgeSubTab: 'alchemy' },
      { label: 'Kios Harian (Pasokan Ramuan)', navTab: 'shop' },
    ],
  },
  dragon_elixir: {
    id: 'dragon_elixir',
    name: 'Elixir Api Naga',
    icon: ITEM_ICONS.dragon_elixir,
    category: 'forge',
    rarity: 'epic',
    description: 'Buff Bengkel 5 menit: +20% Great Success & +15% peluang Epic/Legendary/Mythic saat menempa.',
    uses: ['Minum sebelum menempa massal 10× / 100×'],
    sources: [
      { label: 'Racik di Stasiun Alkimia', navTab: 'forge', forgeSubTab: 'alchemy' },
      { label: 'Kios Harian (Pasokan Ramuan)', navTab: 'shop' },
    ],
  },
  luck_elixir: {
    id: 'luck_elixir',
    name: 'Elixir Hoki Murim',
    icon: ITEM_ICONS.luck_elixir,
    category: 'hero',
    rarity: 'epic',
    description: 'Buff Ekspedisi 5 menit: +40% jumlah drop material & peluang ekstra Hero Shard / Batu Roh.',
    uses: ['Minum sebelum Auto-Raid Dungeon & Abyss'],
    sources: [
      { label: 'Racik di Stasiun Alkimia', navTab: 'forge', forgeSubTab: 'alchemy' },
      { label: 'Kios Harian (Pasokan Ramuan)', navTab: 'shop' },
    ],
  },
  merchant_elixir: {
    id: 'merchant_elixir',
    name: 'Elixir Saudagar Emas',
    icon: ITEM_ICONS.merchant_elixir,
    category: 'currency',
    rarity: 'epic',
    description: 'Buff Toko 5 menit: +30% harga jual Toko, Jual Massal, & Lelang.',
    uses: ['Minum sebelum Jual Massal di Rak Pajang Toko'],
    sources: [
      { label: 'Racik di Stasiun Alkimia', navTab: 'forge', forgeSubTab: 'alchemy' },
      { label: 'Kios Harian (Pasokan Ramuan)', navTab: 'shop' },
    ],
  },
};
