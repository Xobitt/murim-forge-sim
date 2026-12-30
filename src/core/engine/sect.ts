import type {
  BattleSimReport,
  GameState,
  GemKind,
  HeroComputedStats,
  HeroFactionId,
  PresetSectDef,
  SectBossMilestoneDef,
  SectBossState,
  SectEmblemDef,
  SectEmblemId,
  SectMemberEntry,
  SectShopItemDef,
  SectState,
  SectTechDef,
  SectTechKey,
} from '../types';
import {
  HEROES,
  HERO_MAP,
  ITEM_ICONS,
  SECT_TECH_CAPS,
  getSectTechBonusesPure,
  getTodayKey,
  getWeekKey,
} from './constants';
import { createSeededRng, runBattleSimulation } from './battleSim';
import { computeHeroStats, evaluateRoleMatchup, evaluateSquadFormation, getEnemyResistances, getTotalRosterCp } from './combat';
import { GEM_KINDS, GEM_META, createGem } from './enhance';
import { INNER_ARTS, INNER_ART_MAP, createInnerArtInstance } from './innerArts';
import { incrementQuestProgressPure } from './quests';
import { getSquadFrontHeroIds } from './squads';

export { SECT_TECH_CAPS, getSectTechBonusesPure };

export const SECT_CREATE_GOLD_COST = 1500;
export const SECT_DONATE_GOLD_COST = 2000;
export const SECT_DONATE_GOLD_LIMIT = 3;
export const SECT_DONATE_ESSENCE_COST = 1;
export const SECT_DONATE_ESSENCE_LIMIT = 2;
export const SECT_BOSS_MAX_ATTEMPTS = 2;
export const MAX_SECT_LEVEL = 10;

export const SECT_EMBLEMS: SectEmblemDef[] = [
  { id: 'dragon', name: 'Naga Kaisar', color: '#fbbf24', icon: '/assets/icons/sets/celestialdragon_helm.webp' },
  { id: 'lotus', name: 'Teratai Giok', color: '#34d399', icon: '/assets/icons/mat_jade_crystal.webp' },
  { id: 'eclipse', name: 'Gerhana Merah', color: '#fb7185', icon: '/assets/icons/mat_demon_core.webp' },
  { id: 'sword', name: 'Pedang Langit', color: '#38bdf8', icon: '/assets/weapons/wpn_shieldblade_t4.webp' },
  { id: 'phoenix', name: 'Bara Phoenix', color: '#f97316', icon: '/assets/icons/mat_phoenix_ingot.webp' },
  { id: 'shield', name: 'Benteng Besi', color: '#a78bfa', icon: '/assets/icons/sets/primordial_armor.webp' },
];

export const PRESET_SECTS: PresetSectDef[] = [
  {
    id: 'preset_naga_emas',
    name: 'Sekte Naga Emas',
    emblem: 'dragon',
    factionId: 'naga_kaisar',
    level: 2,
    motto: 'Disiplin Baja · Perisai Tak Tertembus · Kejayaan Kekaisaran',
    memberCount: 7,
  },
  {
    id: 'preset_teratai_giok',
    name: 'Paviliun Teratai Giok',
    emblem: 'lotus',
    factionId: 'giok_abadi',
    level: 2,
    motto: 'Aliran Qi Murni · Pemulihan Abadi · Harmoni Langit',
    memberCount: 7,
  },
  {
    id: 'preset_gerhana_utara',
    name: 'Ordo Gerhana Utara',
    emblem: 'eclipse',
    factionId: 'gerhana_murim',
    level: 2,
    motto: 'Pedang Bayangan · Pemburu Boss · Hancurkan Pertahanan Lawan',
    memberCount: 7,
  },
];

export const SECT_TECH_DEFS: SectTechDef[] = [
  {
    key: 'atk',
    name: 'Formasi Pedang Sekte',
    desc: 'Menambah +1% ATK Universal per level (Cap aman +8% — tidak merusak kalibrasi Endgame).',
    maxLevel: 8,
    perLevelPct: 1,
    maxBonusPct: SECT_TECH_CAPS.atk,
    baseCostCoins: 100,
    stepCostCoins: 55,
    color: '#fb7185',
  },
  {
    key: 'def',
    name: 'Benteng Zirah Sekte',
    desc: 'Menambah +1% DEF Universal per level (Cap aman +8% untuk seluruh 18 Pendekar).',
    maxLevel: 8,
    perLevelPct: 1,
    maxBonusPct: SECT_TECH_CAPS.def,
    baseCostCoins: 100,
    stepCostCoins: 55,
    color: '#38bdf8',
  },
  {
    key: 'hp',
    name: 'Kultivasi Darah Naga',
    desc: 'Menambah +1% Max HP per level (Cap aman +10% untuk daya tahan Boss & Arena).',
    maxLevel: 10,
    perLevelPct: 1,
    maxBonusPct: SECT_TECH_CAPS.hp,
    baseCostCoins: 90,
    stepCostCoins: 50,
    color: '#34d399',
  },
  {
    key: 'loot',
    name: 'Jalur Dagang Sekte',
    desc: 'Menambah +1,5% bonus Gold & Drop Ekspedisi per level (Cap aman +15%).',
    maxLevel: 10,
    perLevelPct: 1.5,
    maxBonusPct: SECT_TECH_CAPS.loot,
    baseCostCoins: 85,
    stepCostCoins: 45,
    color: '#fbbf24',
  },
];

export const SECT_BOSS_MILESTONES: SectBossMilestoneDef[] = [
  { id: 'sb_20', pctThreshold: 20, label: '20% HP Boss · 80 Koin + 30 Giok', sectCoins: 80, jade: 30, innerArtDust: 25 },
  { id: 'sb_40', pctThreshold: 40, label: '40% HP Boss · 100 Koin + 40 Giok + 1 Kunci Relik', sectCoins: 100, jade: 40, relicKeys: 1 },
  { id: 'sb_60', pctThreshold: 60, label: '60% HP Boss · 120 Koin + 50 Giok + 1 Gulungan', sectCoins: 120, jade: 50, innerArtScrolls: 1 },
  { id: 'sb_80', pctThreshold: 80, label: '80% HP Boss · 150 Koin + 60 Giok + 1 Segel', sectCoins: 150, jade: 60, heroSeals: 1 },
  {
    id: 'sb_100',
    pctThreshold: 100,
    label: '100% TUMBANG · 220 Koin + 100 Giok + 1 Segel & 1 Gulungan',
    sectCoins: 220,
    jade: 100,
    heroSeals: 1,
    innerArtScrolls: 1,
    innerArtDust: 60,
  },
];

export const SECT_SHOP_ITEMS: SectShopItemDef[] = [
  {
    id: 'ss_hero_seal',
    label: '1× Segel Pendekar',
    desc: 'Tiket panggilan Banner Pendekar (F2P mingguan Sekte).',
    icon: ITEM_ICONS.stabilizer,
    costSectCoins: 180,
    weeklyLimit: 2,
    kind: 'hero_seal',
    qty: 1,
    badge: 'TIKET GACHA',
  },
  {
    id: 'ss_inner_scroll',
    label: '1× Gulungan Seni Dalam',
    desc: 'Tiket panggilan Banner Pustaka Seni Dalam (T3–T5).',
    icon: '/assets/icons/mat_blueprint_scroll.webp',
    costSectCoins: 180,
    weeklyLimit: 2,
    kind: 'inner_art_scroll',
    qty: 1,
    badge: 'TIKET GACHA',
  },
  {
    id: 'ss_relic_key',
    label: '1× Kunci Relik',
    desc: 'Tiket panggilan Banner Batu Roh & Inti Pusaka.',
    icon: ITEM_ICONS.relic_chest,
    costSectCoins: 180,
    weeklyLimit: 2,
    kind: 'relic_key',
    qty: 1,
    badge: 'TIKET GACHA',
  },
  {
    id: 'ss_hero_shard',
    label: '10× Pecahan Jiwa Pilihan',
    desc: 'Pilih 1 dari 18 Pendekar untuk rekrut atau Awakening ★1–★10.',
    icon: '/assets/heroes/hero_kael.webp',
    costSectCoins: 220,
    weeklyLimit: 3,
    kind: 'hero_shard_10',
    qty: 10,
    badge: 'PILIH HERO',
    choiceType: 'hero',
  },
  {
    id: 'ss_inner_t4',
    label: '1× Kitab Seni Dalam T4 Pilihan',
    desc: 'Pilih 1 dari 18 Kitab Seni Dalam T4 Legendary untuk Slot #7.',
    icon: ITEM_ICONS.skill_book,
    costSectCoins: 420,
    weeklyLimit: 1,
    kind: 'inner_art_t4',
    qty: 1,
    badge: 'KITAB T4',
    choiceType: 'inner_art',
  },
  {
    id: 'ss_gem_t4',
    label: '1× Batu Roh T4 Pilihan Warna',
    desc: 'Pilih 1 dari 6 warna Batu Roh T4 untuk Segel Batu 3-Socket.',
    icon: '/assets/icons/gems/gem_ruby.webp',
    costSectCoins: 300,
    weeklyLimit: 2,
    kind: 'gem_t4',
    qty: 1,
    badge: 'BATU T4',
    choiceType: 'gem',
  },
  {
    id: 'ss_star_seal',
    label: '1× Segel Pelindung Bintang',
    desc: 'Melindungi Equipment / Batu T5 100% saat Ascension gagal.',
    icon: ITEM_ICONS.star_seal,
    costSectCoins: 260,
    weeklyLimit: 2,
    kind: 'star_seal',
    qty: 1,
    badge: 'ASCENSION',
  },
];

const NPC_CLANMATE_NAMES = [
  'Tetua Bai Feng',
  'Saudara Xiao Chen',
  'Nona Lin Yue',
  'Pendekar Gu Yan',
  'Tabib Su Mei',
  'Jenderal Han Wu',
  'Murid Tang Hao',
];

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getSectXpForNextLevel(level: number): number {
  return Math.max(100, Math.floor(level) * 240);
}

export function getSectTechUpgradeCost(key: SectTechKey, currentLv: number): { maxed: boolean; costCoins: number } {
  const def = SECT_TECH_DEFS.find((t) => t.key === key)!;
  if (currentLv >= def.maxLevel) return { maxed: true, costCoins: 0 };
  return { maxed: false, costCoins: def.baseCostCoins + currentLv * def.stepCostCoins };
}

function createDailySectBoss(dateKey: string, refCp: number): SectBossState {
  const bossPool = [
    { name: 'Raja Iblis Sekte — Mo Zun', enemyId: 'boss_tian_mo' },
    { name: 'Naga Langit Pemusnah — Cang Long', enemyId: 'boss_dragon_sanctum' },
    { name: 'Penguasa Void Abyss — Xu Wu', enemyId: 'boss_sovereign_void' },
  ];
  const h = hashString(`sect_boss_${dateKey}`);
  const pick = bossPool[h % bossPool.length];
  const baseCp = Math.max(4000, refCp);
  // Collective Sect Boss HP sized so Player (2 runs) + 7 NPC clanmates steadily clear 60-100%!
  const maxHp = Math.max(450_000, Math.round(baseCp * 260));
  return {
    dateKey,
    bossName: pick.name,
    bossEnemyId: pick.enemyId,
    maxHp,
    playerDamage: 0,
    npcDamage: 0,
    attemptsUsed: 0,
    maxAttempts: SECT_BOSS_MAX_ATTEMPTS,
    claimedMilestones: [],
    lastReport: null,
  };
}

export function generateDeterministicSectMembersPure(
  sectId: string,
  playerName: string,
  playerCp: number,
  dailyKey: string,
  playerDailyActivity = 0,
  playerBossDamage = 0,
): { members: SectMemberEntry[]; totalNpcDamage: number } {
  const seed = hashString(`${sectId}|${dailyKey}`);
  const rng = createSeededRng(seed);
  const safePlayerCp = Math.max(3000, Math.round(playerCp));
  const members: SectMemberEntry[] = [
    {
      id: 'player_self',
      name: playerName || 'Bengkel Bara Murim',
      roleTitle: 'Ketua Sekte',
      isPlayer: true,
      cp: safePlayerCp,
      dailyActivity: playerDailyActivity,
      dailyBossDamage: playerBossDamage,
      avatarHeroId: 'kael',
    },
  ];

  let totalNpcDamage = 0;
  for (let i = 0; i < NPC_CLANMATE_NAMES.length; i++) {
    const mult = 0.72 + rng() * 0.56;
    const npcCp = Math.max(2500, Math.round(safePlayerCp * mult));
    const activity = 60 + Math.floor(rng() * 140);
    // Each NPC clanmate contributes realistic deterministic daily boss damage (~4-9% of collective HP)
    const dmg = Math.max(22_000, Math.round(npcCp * (12 + rng() * 14)));
    totalNpcDamage += dmg;
    const heroAvatar = HEROES[(seed + i * 3) % HEROES.length]?.id ?? 'kael';
    members.push({
      id: `npc_${sectId}_${i + 1}`,
      name: NPC_CLANMATE_NAMES[i],
      roleTitle: i < 2 ? 'Tetua' : i < 5 ? 'Murid Inti' : 'Pendekar',
      cp: npcCp,
      dailyActivity: activity,
      dailyBossDamage: dmg,
      avatarHeroId: heroAvatar,
    });
  }

  return { members, totalNpcDamage };
}

export function createDefaultSectState(todayKey = getTodayKey(), weekKey = getWeekKey()): SectState {
  return {
    joined: false,
    sectId: null,
    name: '',
    emblem: 'dragon',
    factionId: 'naga_kaisar',
    level: 1,
    xp: 0,
    dailyDonateKey: todayKey,
    dailyDonateGoldCount: 0,
    dailyDonateEssenceCount: 0,
    tech: { atk: 0, def: 0, hp: 0, loot: 0 },
    members: [],
    boss: createDailySectBoss(todayKey, 5000),
    weeklyShopKey: weekKey,
    weeklyShopClaims: {},
  };
}

/** Keeps daily donations, collective NPC boss damage, and weekly shop cleanly synced to calendar keys */
export function syncSectDailyProgressPure(
  state: GameState,
  playerCpOverride?: number,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
): GameState {
  const sect = state.sect ?? createDefaultSectState(dailyKey, weeklyKey);
  if (!sect.joined || !sect.sectId) return state;

  const refCp = playerCpOverride ?? Math.max(4000, getTotalRosterCp(state));
  const sameDonateDay = sect.dailyDonateKey === dailyKey;
  const sameBossDay = sect.boss?.dateKey === dailyKey;
  const sameShopWeek = sect.weeklyShopKey === weeklyKey;

  const baseBoss = sameBossDay ? sect.boss : createDailySectBoss(dailyKey, refCp);
  const playerAct =
    (sameDonateDay ? sect.dailyDonateGoldCount * 40 + sect.dailyDonateEssenceCount * 80 : 0) +
    (baseBoss.attemptsUsed > 0 ? 60 : 0);

  const { members, totalNpcDamage } = generateDeterministicSectMembersPure(
    sect.sectId,
    state.workshopName,
    refCp,
    dailyKey,
    playerAct,
    baseBoss.playerDamage,
  );

  // Cap NPC damage at 62% of collective HP so the player's own 6-Slot Squad hits unlock the top 80%/100% chests!
  const cappedNpcDamage = Math.min(Math.round(baseBoss.maxHp * 0.62), totalNpcDamage);

  return {
    ...state,
    sect: {
      ...sect,
      dailyDonateKey: dailyKey,
      dailyDonateGoldCount: sameDonateDay ? sect.dailyDonateGoldCount : 0,
      dailyDonateEssenceCount: sameDonateDay ? sect.dailyDonateEssenceCount : 0,
      members,
      boss: {
        ...baseBoss,
        npcDamage: cappedNpcDamage,
      },
      weeklyShopKey: weeklyKey,
      weeklyShopClaims: sameShopWeek ? { ...(sect.weeklyShopClaims ?? {}) } : {},
    },
  };
}

export function createOrJoinSectPure(
  state: GameState,
  opts: {
    mode: 'create' | 'join';
    name?: string;
    emblem?: SectEmblemId;
    factionId?: HeroFactionId;
    presetId?: string;
    playerCp?: number;
    dailyKey?: string;
    weeklyKey?: string;
  },
): { ok: false; error: string } | { ok: true; state: GameState; sectName: string } {
  const dailyKey = opts.dailyKey ?? getTodayKey();
  const weeklyKey = opts.weeklyKey ?? getWeekKey();
  const curSect = state.sect ?? createDefaultSectState(dailyKey, weeklyKey);
  if (curSect.joined) {
    return { ok: false, error: `Anda sudah tergabung di ${curSect.name}. Keluar dulu jika ingin pindah.` };
  }

  let sectId: string;
  let sectName: string;
  let emblem: SectEmblemId;
  let factionId: HeroFactionId;
  let startLevel = 1;
  let goldCost = 0;

  if (opts.mode === 'join') {
    const preset = PRESET_SECTS.find((p) => p.id === opts.presetId) ?? PRESET_SECTS[0];
    sectId = preset.id;
    sectName = preset.name;
    emblem = preset.emblem;
    factionId = preset.factionId;
    startLevel = preset.level;
  } else {
    const trimmed = (opts.name ?? '').trim();
    if (trimmed.length < 3 || trimmed.length > 28) {
      return { ok: false, error: 'Nama Sekte wajib 3–28 karakter.' };
    }
    if (state.gold < SECT_CREATE_GOLD_COST) {
      return {
        ok: false,
        error: `Gold tidak cukup untuk mendirikan Sekte (butuh ${SECT_CREATE_GOLD_COST.toLocaleString('id-ID')}g).`,
      };
    }
    goldCost = SECT_CREATE_GOLD_COST;
    sectId = `sect_${hashString(trimmed + dailyKey).toString(36)}`;
    sectName = trimmed;
    emblem = opts.emblem ?? 'dragon';
    factionId = opts.factionId ?? 'naga_kaisar';
  }

  const refCp = opts.playerCp ?? Math.max(4000, getTotalRosterCp(state));
  const joinedState: GameState = {
    ...state,
    gold: state.gold - goldCost,
    sectCoins: (state.sectCoins ?? 0) + 120, // Welcome joining bonus
    sect: {
      ...curSect,
      joined: true,
      sectId,
      name: sectName,
      emblem,
      factionId,
      level: Math.max(curSect.level || 1, startLevel),
      boss: createDailySectBoss(dailyKey, refCp),
      dailyDonateKey: dailyKey,
      weeklyShopKey: weeklyKey,
    },
  };

  return {
    ok: true,
    sectName,
    state: syncSectDailyProgressPure(joinedState, refCp, dailyKey, weeklyKey),
  };
}

export function leaveSectPure(state: GameState): { ok: false; error: string } | { ok: true; state: GameState } {
  if (!state.sect?.joined) return { ok: false, error: 'Anda belum bergabung dengan Sekte mana pun.' };
  return {
    ok: true,
    state: {
      ...state,
      sect: {
        ...state.sect,
        joined: false,
        sectId: null,
        name: '',
        members: [],
      },
    },
  };
}

export function donateSectPure(
  state: GameState,
  kind: 'gold' | 'essence',
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; coinsGained: number; xpGained: number; leveledUp: boolean } {
  const synced = syncSectDailyProgressPure(state, undefined, dailyKey, weeklyKey);
  if (!synced.sect.joined) return { ok: false, error: 'Bergabung atau dirikan Sekte terlebih dahulu.' };

  let nextGold = synced.gold;
  let nextEssence = synced.consumables.reforgeCrystal ?? 0;
  let goldCount = synced.sect.dailyDonateGoldCount;
  let essCount = synced.sect.dailyDonateEssenceCount;
  let coinsGained = 0;
  let xpGained = 0;

  if (kind === 'gold') {
    if (goldCount >= SECT_DONATE_GOLD_LIMIT) {
      return { ok: false, error: `Batas donasi Gold harian tercapai (${goldCount}/${SECT_DONATE_GOLD_LIMIT}).` };
    }
    if (nextGold < SECT_DONATE_GOLD_COST) {
      return { ok: false, error: `Gold tidak cukup (butuh ${SECT_DONATE_GOLD_COST.toLocaleString('id-ID')}g).` };
    }
    nextGold -= SECT_DONATE_GOLD_COST;
    goldCount += 1;
    coinsGained = 60;
    xpGained = 40;
  } else {
    if (essCount >= SECT_DONATE_ESSENCE_LIMIT) {
      return { ok: false, error: `Batas donasi Esensi harian tercapai (${essCount}/${SECT_DONATE_ESSENCE_LIMIT}).` };
    }
    if (nextEssence < SECT_DONATE_ESSENCE_COST) {
      return { ok: false, error: 'Reforge Essence tidak cukup (butuh 1×).' };
    }
    nextEssence -= SECT_DONATE_ESSENCE_COST;
    essCount += 1;
    coinsGained = 110;
    xpGained = 80;
  }

  let level = synced.sect.level;
  let xp = synced.sect.xp + xpGained;
  let leveledUp = false;
  while (level < MAX_SECT_LEVEL && xp >= getSectXpForNextLevel(level)) {
    xp -= getSectXpForNextLevel(level);
    level += 1;
    leveledUp = true;
  }

  let nextState: GameState = {
    ...synced,
    gold: nextGold,
    sectCoins: (synced.sectCoins ?? 0) + coinsGained,
    consumables: {
      ...synced.consumables,
      reforgeCrystal: nextEssence,
    },
    sect: {
      ...synced.sect,
      level,
      xp,
      dailyDonateKey: dailyKey,
      dailyDonateGoldCount: goldCount,
      dailyDonateEssenceCount: essCount,
    },
  };
  nextState = syncSectDailyProgressPure(nextState, undefined, dailyKey, weeklyKey);
  nextState = incrementQuestProgressPure(nextState, 'sect', 1, dailyKey, weeklyKey);

  return { ok: true, state: nextState, coinsGained, xpGained, leveledUp };
}

export function upgradeSectTechPure(
  state: GameState,
  techKey: SectTechKey,
): { ok: false; error: string } | { ok: true; state: GameState; newLevel: number; techDef: SectTechDef } {
  if (!state.sect?.joined) return { ok: false, error: 'Bergabung dengan Sekte terlebih dahulu.' };
  const techDef = SECT_TECH_DEFS.find((t) => t.key === techKey);
  if (!techDef) return { ok: false, error: 'Teknologi Sekte tidak ditemukan.' };
  const curLv = Math.max(0, Math.floor(state.sect.tech?.[techKey] ?? 0));
  const { maxed, costCoins } = getSectTechUpgradeCost(techKey, curLv);
  if (maxed) return { ok: false, error: `${techDef.name} sudah mencapai level maksimum (${techDef.maxLevel})!` };

  const haveCoins = Math.max(0, Math.floor(state.sectCoins ?? 0));
  if (haveCoins < costCoins) {
    return { ok: false, error: `Koin Sekte tidak cukup (butuh ${costCoins}, milik ${haveCoins}).` };
  }

  const newLevel = curLv + 1;
  return {
    ok: true,
    newLevel,
    techDef,
    state: {
      ...state,
      sectCoins: haveCoins - costCoins,
      sect: {
        ...state.sect,
        tech: {
          ...state.sect.tech,
          [techKey]: newLevel,
        },
      },
    },
  };
}

/**
 * Runs a 60-second 6-Slot Squad battle against the Collective Sect Boss via battleSim.ts
 * with active v3.5.12 Boss mechanics (Qi Bar Ult, Phase Shield, Self-Buff).
 */
export function attackSectBossPure(
  state: GameState,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
  seed?: number,
):
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      damage: number;
      coinsEarned: number;
      collectivePct: number;
      report: BattleSimReport;
    } {
  const synced = syncSectDailyProgressPure(state, undefined, dailyKey, weeklyKey);
  if (!synced.sect.joined) return { ok: false, error: 'Bergabung atau dirikan Sekte terlebih dahulu.' };
  const boss = synced.sect.boss;
  if (boss.attemptsUsed >= boss.maxAttempts) {
    return { ok: false, error: `Kesempatan Boss Sekte hari ini habis (${boss.attemptsUsed}/${boss.maxAttempts}).` };
  }

  const squad = synced.squads?.[0];
  const heroIds = (squad?.heroIds ?? []).filter((id) => Boolean(HERO_MAP[id]));
  if (heroIds.length === 0) return { ok: false, error: 'Regu Utama kosong — pasang Pendekar terlebih dahulu!' };

  const frontHeroIds = squad ? getSquadFrontHeroIds(squad) : heroIds.slice(0, 3);
  const heroStatsMap: Record<string, HeroComputedStats> = {};
  let teamCp = 0;
  for (const hid of heroIds) {
    const hs = computeHeroStats(synced, hid);
    heroStatsMap[hid] = hs;
    teamCp += hs.cp;
  }

  const formation = evaluateSquadFormation(heroIds, frontHeroIds);
  const matchup = evaluateRoleMatchup(heroIds, [boss.bossEnemyId]);
  const barHp = Math.max(80_000, Math.round(boss.maxHp * 0.25));
  const avgHeroCp = teamCp / Math.max(1, heroIds.length);
  const bossAtk = Math.max(140, Math.round(avgHeroCp * 0.095));

  const report = runBattleSimulation({
    mode: 'boss',
    title: `Boss Sekte: ${boss.bossName} (60d · Regu 6 Slot)`,
    state: synced,
    heroIds,
    frontHeroIds,
    heroStatsMap,
    formationName: formation.name,
    formationHpPct: formation.hpPct,
    formationAtkPct: formation.atkPct,
    formationCritDmgPct: formation.critDmgPct,
    formationDmgRedPct: formation.dmgRedPct,
    formationAntiHealResistPct: formation.antiHealResistPct,
    formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
    matchupMult: matchup.matchupMult,
    enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: Math.max(1, synced.sect.level) }),
    waves: [
      {
        label: 'Boss Sekte Kolektif',
        enemyName: boss.bossName,
        hp: barHp,
        atk: bossAtk,
        attackType: 'hybrid',
        combatBehavior: 'boss_standard',
        pDefBias: 1.15,
        mDefBias: 1.15,
        shield: Math.round(barHp * 0.16),
        isBoss: true,
      },
    ],
    unlimitedHp: true,
    barHp,
    seed: seed ?? (hashString(`${dailyKey}_${boss.attemptsUsed}`) ^ Math.round(teamCp)) >>> 0,
    maxDurationSec: 60,
  });

  const damage = Math.max(1, report.totalDamage);
  const nextPlayerDamage = boss.playerDamage + damage;
  const totalCollective = nextPlayerDamage + boss.npcDamage;
  const collectivePct = Math.min(100, Math.round((totalCollective / Math.max(1, boss.maxHp)) * 100));
  const coinsEarned = 75 + Math.min(125, Math.floor((damage / Math.max(1, boss.maxHp)) * 260));

  let nextState: GameState = {
    ...synced,
    sectCoins: (synced.sectCoins ?? 0) + coinsEarned,
    lastBattleReport: report,
    sect: {
      ...synced.sect,
      boss: {
        ...boss,
        playerDamage: nextPlayerDamage,
        attemptsUsed: boss.attemptsUsed + 1,
        lastReport: report,
      },
    },
  };
  nextState = syncSectDailyProgressPure(nextState, teamCp, dailyKey, weeklyKey);
  nextState = incrementQuestProgressPure(nextState, 'sect', 1, dailyKey, weeklyKey);

  return { ok: true, state: nextState, damage, coinsEarned, collectivePct, report };
}

export function claimSectBossMilestonePure(
  state: GameState,
  milestoneId: string,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
): { ok: false; error: string } | { ok: true; state: GameState; milestone: SectBossMilestoneDef } {
  const synced = syncSectDailyProgressPure(state, undefined, dailyKey, weeklyKey);
  if (!synced.sect.joined) return { ok: false, error: 'Bergabung dengan Sekte terlebih dahulu.' };
  const ms = SECT_BOSS_MILESTONES.find((m) => m.id === milestoneId);
  if (!ms) return { ok: false, error: 'Milestone Boss Sekte tidak ditemukan.' };
  const boss = synced.sect.boss;
  if (boss.claimedMilestones.includes(milestoneId)) {
    return { ok: false, error: 'Milestone Boss Sekte ini sudah diklaim hari ini.' };
  }
  const pct = Math.min(100, ((boss.playerDamage + boss.npcDamage) / Math.max(1, boss.maxHp)) * 100);
  if (pct < ms.pctThreshold) {
    return {
      ok: false,
      error: `Kerusakan kolektif Sekte baru ${Math.floor(pct)}% (butuh ${ms.pctThreshold}%).`,
    };
  }

  return {
    ok: true,
    milestone: ms,
    state: {
      ...synced,
      sectCoins: (synced.sectCoins ?? 0) + ms.sectCoins,
      jadeCurrency: (synced.jadeCurrency ?? 0) + ms.jade,
      heroSeals: (synced.heroSeals ?? 0) + (ms.heroSeals ?? 0),
      innerArtScrolls: (synced.innerArtScrolls ?? 0) + (ms.innerArtScrolls ?? 0),
      relicKeys: (synced.relicKeys ?? 0) + (ms.relicKeys ?? 0),
      innerArtDust: (synced.innerArtDust ?? 0) + (ms.innerArtDust ?? 0),
      sect: {
        ...synced.sect,
        boss: {
          ...boss,
          claimedMilestones: [...boss.claimedMilestones, milestoneId],
        },
      },
    },
  };
}

export function buySectShopItemPure(
  state: GameState,
  itemId: string,
  choiceId?: string,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
  count = 1,
):
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      item: SectShopItemDef;
      count: number;
      totalCost: number;
      rewardLabel: string;
    } {
  const synced = syncSectDailyProgressPure(state, undefined, dailyKey, weeklyKey);
  if (!synced.sect.joined) return { ok: false, error: 'Bergabung dengan Sekte untuk berbelanja di Toko Sekte.' };
  const item = SECT_SHOP_ITEMS.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Barang Toko Sekte tidak ditemukan.' };

  const claims = { ...(synced.sect.weeklyShopClaims ?? {}) };
  const used = claims[item.id] ?? 0;
  const remaining = Math.max(0, item.weeklyLimit - used);
  if (remaining <= 0) {
    return { ok: false, error: `Stok mingguan ${item.label} habis (${used}/${item.weeklyLimit}).` };
  }

  const qty = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
  if (qty > remaining) {
    return { ok: false, error: `Sisa stok mingguan ${item.label} hanya ${remaining}×.` };
  }

  const totalCost = item.costSectCoins * qty;
  const haveCoins = Math.max(0, Math.floor(synced.sectCoins ?? 0));
  if (haveCoins < totalCost) {
    return {
      ok: false,
      error: `Koin Sekte tidak cukup (butuh ${totalCost.toLocaleString('id-ID')}, milik ${haveCoins.toLocaleString('id-ID')}).`,
    };
  }

  claims[item.id] = used + qty;
  let nextState: GameState = {
    ...synced,
    sectCoins: haveCoins - totalCost,
    sect: {
      ...synced.sect,
      weeklyShopKey: weeklyKey,
      weeklyShopClaims: claims,
    },
  };
  let rewardLabel = qty > 1 ? `${qty}× ${item.label}` : item.label;

  switch (item.kind) {
    case 'hero_seal': {
      const total = item.qty * qty;
      nextState = { ...nextState, heroSeals: (nextState.heroSeals ?? 0) + total };
      rewardLabel = `${total}× Segel Pendekar`;
      break;
    }
    case 'inner_art_scroll': {
      const total = item.qty * qty;
      nextState = { ...nextState, innerArtScrolls: (nextState.innerArtScrolls ?? 0) + total };
      rewardLabel = `${total}× Gulungan Seni Dalam`;
      break;
    }
    case 'relic_key': {
      const total = item.qty * qty;
      nextState = { ...nextState, relicKeys: (nextState.relicKeys ?? 0) + total };
      rewardLabel = `${total}× Kunci Relik`;
      break;
    }
    case 'hero_shard_10': {
      const hid = choiceId && HERO_MAP[choiceId] ? choiceId : HEROES[0].id;
      const total = item.qty * qty;
      const cur = nextState.heroAwakening[hid] ?? { stars: 0, shards: 0 };
      nextState = {
        ...nextState,
        heroAwakening: { ...nextState.heroAwakening, [hid]: { ...cur, shards: cur.shards + total } },
      };
      rewardLabel = `${total}× Pecahan Jiwa ${HERO_MAP[hid].name}`;
      break;
    }
    case 'inner_art_t4': {
      const bid = choiceId && INNER_ART_MAP[choiceId] ? choiceId : INNER_ARTS[0].id;
      const added = Array.from({ length: qty }, () => createInnerArtInstance(bid, 4, 0, 1, null));
      nextState = { ...nextState, innerArts: [...added, ...(nextState.innerArts ?? [])] };
      rewardLabel = qty > 1 ? `${qty}× ${INNER_ART_MAP[bid].name} (T4)` : `${INNER_ART_MAP[bid].name} (T4)`;
      break;
    }
    case 'gem_t4': {
      const kind: GemKind = choiceId && GEM_KINDS.includes(choiceId as GemKind) ? (choiceId as GemKind) : 'ruby';
      const added = Array.from({ length: qty }, () => createGem(kind, 4));
      nextState = { ...nextState, gems: [...added, ...nextState.gems] };
      rewardLabel = qty > 1 ? `${qty}× ${GEM_META[kind].name} T4` : `${GEM_META[kind].name} T4`;
      break;
    }
    case 'star_seal': {
      const total = item.qty * qty;
      nextState = {
        ...nextState,
        consumables: { ...nextState.consumables, starSeal: (nextState.consumables.starSeal ?? 0) + total },
      };
      rewardLabel = `${total}× Segel Pelindung Bintang`;
      break;
    }
  }

  return { ok: true, state: nextState, item, count: qty, totalCost, rewardLabel };
}
