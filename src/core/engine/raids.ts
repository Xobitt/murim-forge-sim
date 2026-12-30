import type {
  BattleSimReport,
  DailyRaidRoomDef,
  DailyRaidRoomId,
  DailyRaidTierDef,
  GameState,
  HeroComputedStats,
  RaidsState,
  SpiritGem,
  SquadId,
  WeeklyRaidMilestoneDef,
  WeeklyRaidPhaseDef,
} from '../types';
import { ENEMY_MAP, HEROES, getTodayKey, getWeekKey } from './constants';
import { createSeededRng, runBattleSimulation } from './battleSim';
import { computeHeroStats, evaluateRoleMatchup, evaluateSquadFormation } from './combat';
import { getSquadFrontHeroIds } from './squads';
import { GEM_KINDS, createGem } from './enhance';
import { INNER_ARTS, createInnerArtInstance } from './innerArts';
import { incrementQuestProgressPure } from './quests';

// ============================================================================
// 1. RAID HARIAN (3 RUANG SPESIALIS × 2 TIKET/HARI × 5 TINGKAT + SAPU INSTAN)
// ============================================================================

export const DAILY_RAID_TICKETS_PER_ROOM = 2;

export const DAILY_RAID_ROOMS: DailyRaidRoomDef[] = [
  {
    id: 'gold_vault',
    name: 'Brankas Emas Sekte',
    subtitle: 'Penjaga Besi berzirah P.DEF tinggi — lemah terhadap serangan Qi/Magic!',
    bossEnemyId: 'boss_crypt_iron',
    attackType: 'physical',
    weakness: 'magic',
    pDefBias: 2.5,
    mDefBias: 0.4,
    accentColor: '#fbbf24',
    maxTicketsPerDay: DAILY_RAID_TICKETS_PER_ROOM,
    rewardFocus: 'Gold Besar (T1–T5)',
  },
  {
    id: 'skill_library',
    name: 'Perpustakaan Kitab Purba',
    subtitle: 'Pagoda Giok berperisai M.DEF tebal — lemah terhadap serangan Fisik!',
    bossEnemyId: 'boss_jade_pagoda',
    attackType: 'magic',
    weakness: 'physical',
    pDefBias: 0.4,
    mDefBias: 2.5,
    accentColor: '#34d399',
    maxTicketsPerDay: DAILY_RAID_TICKETS_PER_ROOM,
    rewardFocus: 'Kitab Jurus + Debu Kitab + Kitab T1–T2 + Koin Abyss',
  },
  {
    id: 'spirit_mine',
    name: 'Tambang Batu Surga',
    subtitle: 'Penjaga Asura seimbang — sumber Batu+, Reforge, & 6 jenis Batu Roh!',
    bossEnemyId: 'boss_asura_abyss',
    attackType: 'hybrid',
    weakness: 'balanced',
    pDefBias: 1.15,
    mDefBias: 1.15,
    accentColor: '#c084fc',
    maxTicketsPerDay: DAILY_RAID_TICKETS_PER_ROOM,
    rewardFocus: 'Batu+ + Reforge + Batu Roh',
  },
];

const TIER_BASE_CP: Record<1 | 2 | 3 | 4 | 5, { cp: number; hp: number; atk: number }> = {
  1: { cp: 1000, hp: 205_000, atk: 125 },
  2: { cp: 3200, hp: 1_600_000, atk: 400 },
  3: { cp: 12000, hp: 32_000_000, atk: 1_900 },
  4: { cp: 180000, hp: 750_000_000, atk: 38_000 },
  5: { cp: 1_500_000, hp: 15_200_000_000, atk: 610_000 },
};

export function getDailyRaidTiers(roomId: DailyRaidRoomId): DailyRaidTierDef[] {
  const tiers: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];
  return tiers.map((t) => {
    const base = TIER_BASE_CP[t];
    if (roomId === 'gold_vault') {
      const goldMap = [0, 6_000, 18_000, 52_000, 145_000, 360_000];
      return {
        tier: t,
        label: `T${t}`,
        recommendedCp: base.cp,
        bossHp: base.hp,
        bossAtk: base.atk,
        gold: goldMap[t],
      };
    }
    if (roomId === 'skill_library') {
      const booksMap = [0, 2, 4, 7, 11, 16];
      const coinsMap = [0, 12, 24, 42, 70, 110];
      const dustMap = [0, 20, 35, 55, 75, 100];
      return {
        tier: t,
        label: `T${t}`,
        recommendedCp: base.cp,
        bossHp: base.hp,
        bossAtk: base.atk,
        skillBooks: booksMap[t],
        abyssCoins: coinsMap[t],
        innerArtDust: dustMap[t],
        innerArtDropTier: t >= 3 ? 2 : 1,
        gold: t * 1200,
      };
    }
    // spirit_mine
    const stonesMap = [0, 10, 22, 40, 68, 105];
    const reforgeMap = [0, 1, 2, 3, 5, 8];
    const gemTierMap = [0, 1, 2, 2, 3, 4];
    return {
      tier: t,
      label: `T${t}`,
      recommendedCp: base.cp,
      bossHp: base.hp,
      bossAtk: base.atk,
      stones: stonesMap[t],
      reforge: reforgeMap[t],
      gemTier: gemTierMap[t],
      gold: t * 1000,
    };
  });
}

// ============================================================================
// 2. RAID MINGGUAN — ESTAFET 3 REGU (BOS KOLOSAL 3 FASE, RESET SENIN 00:00)
// ============================================================================

export const WEEKLY_RAID_MAX_ATTEMPTS = 3;

export const WEEKLY_RAID_MILESTONES: WeeklyRaidMilestoneDef[] = [
  {
    id: 'wr_m1',
    scoreThreshold: 200_000,
    label: '200k Skor · 50 Giok + 1 Segel Pendekar + 3 Kitab + 15 Lencana',
    jade: 50,
    heroSeals: 1,
    skillBooks: 3,
    bossMedals: 15,
  },
  {
    id: 'wr_m2',
    scoreThreshold: 3_000_000,
    label: '3M Skor · 70 Giok + 1 Gulungan Seni Dalam + 3 Reforge + 25 Lencana',
    jade: 70,
    innerArtScrolls: 1,
    reforge: 3,
    bossMedals: 25,
  },
  {
    id: 'wr_m3',
    scoreThreshold: 30_000_000,
    label: '30M Skor · 90 Giok + 1 Kunci Relik + 1 Segel ★ + 5 Kitab',
    jade: 90,
    relicKeys: 1,
    starSeal: 1,
    skillBooks: 5,
  },
  {
    id: 'wr_m4',
    scoreThreshold: 250_000_000,
    label: '250M Skor · 100 Giok + 1 Segel · 1 Gulungan + 5 Reforge + 40 Lencana',
    jade: 100,
    heroSeals: 1,
    innerArtScrolls: 1,
    reforge: 5,
    bossMedals: 40,
  },
  {
    id: 'wr_m5',
    scoreThreshold: 1_500_000_000,
    label: '1,5B Skor · 110 Giok + 1 Segel · 1 Gulungan · 1 Kunci + 2 Segel ★ + 8 Kitab',
    jade: 110,
    heroSeals: 1,
    innerArtScrolls: 1,
    relicKeys: 1,
    starSeal: 2,
    skillBooks: 8,
    bossMedals: 60,
  },
];

export function getWeeklyRaidPhases(rosterCp: number): WeeklyRaidPhaseDef[] {
  const refCp = Math.max(3000, rosterCp || 3000);
  const barUnit = Math.max(90_000, Math.round(refCp * 105));
  const atkUnit = Math.max(190, Math.round(refCp * 0.035));

  return [
    {
      phase: 1,
      squadId: 1,
      title: 'Fase 1 · Benteng Zirah Besi',
      subtitle: 'P.DEF sangat tebal & Serangan Fisik — gunakan Regu Utama (Preset Qi/Magic: Mo Yan / Aurelia / Yue Ying)!',
      archetype: 'brute',
      attackType: 'physical',
      weakness: 'magic',
      pDefBias: 3.4,
      mDefBias: 0.35,
      bossName: 'Kaisar Gerhana · Wujud Besi',
      bossEnemyId: 'boss_eclipse_emperor',
      barHp: barUnit,
      baseAtk: Math.round(atkUnit * 0.85),
      resistances: { critRes: 15, antiHeal: 8, dmgRed: 30, eva: 6, armorPen: 18, acc: 12 },
    },
    {
      phase: 2,
      squadId: 1,
      title: 'Fase 2 · Penghalang Qi Kutukan',
      subtitle: 'M.DEF sangat tebal & Serangan Qi — gunakan Regu Utama (Preset Fisik: Vex / Long Di / Shen Lei)!',
      archetype: 'hexer',
      attackType: 'magic',
      weakness: 'physical',
      pDefBias: 0.35,
      mDefBias: 3.4,
      bossName: 'Kaisar Gerhana · Penghalang Qi',
      bossEnemyId: 'boss_tian_mo',
      barHp: Math.round(barUnit * 1.15),
      baseAtk: Math.round(atkUnit * 0.98),
      resistances: { critRes: 20, antiHeal: 28, dmgRed: 20, eva: 12, armorPen: 24, acc: 18 },
    },
    {
      phase: 3,
      squadId: 1,
      title: 'Fase 3 · Penguasa Hampa Seimbang',
      subtitle: 'Serangan Campuran & P.DEF/M.DEF Seimbang — uji sinergi puncak 6 Slot Regu Utama!',
      archetype: 'overlord',
      attackType: 'hybrid',
      weakness: 'balanced',
      pDefBias: 1.2,
      mDefBias: 1.2,
      bossName: 'Kaisar Gerhana Hampa · Wujud Sejati',
      bossEnemyId: 'boss_eclipse_emperor',
      barHp: Math.round(barUnit * 1.35),
      baseAtk: Math.round(atkUnit * 1.12),
      resistances: { critRes: 32, antiHeal: 24, dmgRed: 32, eva: 18, armorPen: 35, acc: 25 },
    },
  ];
}

export function createDefaultRaidsState(dailyKey = getTodayKey(), weeklyKey = getWeekKey()): RaidsState {
  return {
    dailyKey,
    dailyTicketsUsed: { gold_vault: 0, skill_library: 0, spirit_mine: 0 },
    dailyClearedMaxTier: { gold_vault: 0, skill_library: 0, spirit_mine: 0 },
    weeklyKey,
    weeklyAttemptsUsed: 0,
    weeklyMaxAttempts: WEEKLY_RAID_MAX_ATTEMPTS,
    weeklyPhaseBestDamage: { 1: 0, 2: 0, 3: 0 },
    weeklyBestTotalDamage: 0,
    weeklyLastPhaseReports: {},
    claimedWeeklyMilestones: [],
  };
}

export function ensureRaidsResetPure(
  state: GameState,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
): GameState {
  const cur = state.raids ?? createDefaultRaidsState(dailyKey, weeklyKey);
  const dailyChanged = cur.dailyKey !== dailyKey;
  const weeklyChanged = cur.weeklyKey !== weeklyKey;
  if (!dailyChanged && !weeklyChanged) return state;

  return {
    ...state,
    raids: {
      ...cur,
      ...(dailyChanged
        ? {
            dailyKey,
            dailyTicketsUsed: { gold_vault: 0, skill_library: 0, spirit_mine: 0 },
          }
        : {}),
      ...(weeklyChanged
        ? {
            weeklyKey,
            weeklyAttemptsUsed: 0,
            weeklyPhaseBestDamage: { 1: 0, 2: 0, 3: 0 },
            weeklyBestTotalDamage: 0,
            weeklyLastPhaseReports: {},
            claimedWeeklyMilestones: [],
          }
        : {}),
    },
  };
}

export function getDailyRaidRemainingTickets(state: GameState, roomId: DailyRaidRoomId, dailyKey = getTodayKey()): number {
  const synced = ensureRaidsResetPure(state, dailyKey, state.raids?.weeklyKey ?? getWeekKey());
  const used = synced.raids.dailyTicketsUsed[roomId] ?? 0;
  return Math.max(0, DAILY_RAID_TICKETS_PER_ROOM - used);
}

export function getTotalDailyRaidRemainingTickets(state: GameState, dailyKey = getTodayKey()): number {
  return DAILY_RAID_ROOMS.reduce((sum, r) => sum + getDailyRaidRemainingTickets(state, r.id, dailyKey), 0);
}

export interface DailyRaidResult {
  ok: true;
  state: GameState;
  won: boolean;
  swept: boolean;
  goldGained: number;
  skillBooksGained: number;
  abyssCoinsGained: number;
  innerArtDustGained: number;
  innerArtDropped: import('../types').InnerArtInstance | null;
  stonesGained: number;
  reforgeGained: number;
  gemDropped: SpiritGem | null;
  report: BattleSimReport | null;
}

/** Runs or Sweeps a Daily Specialist Raid Room (T1-T5, 2 tickets/room/day) */
export function runDailyRaidPure(
  state: GameState,
  roomId: DailyRaidRoomId,
  tier: 1 | 2 | 3 | 4 | 5,
  squadId: SquadId,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
  opts?: { sweep?: boolean; seed?: number },
): { ok: false; error: string } | DailyRaidResult {
  const synced = ensureRaidsResetPure(state, dailyKey, weeklyKey);
  const room = DAILY_RAID_ROOMS.find((r) => r.id === roomId);
  if (!room) return { ok: false, error: 'Ruang Raid Harian tidak ditemukan.' };
  const tierDef = getDailyRaidTiers(roomId).find((t) => t.tier === tier);
  if (!tierDef) return { ok: false, error: 'Tingkat Raid tidak valid.' };

  const used = synced.raids.dailyTicketsUsed[roomId] ?? 0;
  if (used >= room.maxTicketsPerDay) {
    return { ok: false, error: `Tiket ${room.name} hari ini sudah habis (0/${room.maxTicketsPerDay}).` };
  }

  const maxCleared = synced.raids.dailyClearedMaxTier[roomId] ?? 0;
  const isSweep = Boolean(opts?.sweep);
  if (isSweep && maxCleared < tier) {
    return { ok: false, error: `Menangkan ${room.name} T${tier} 1× terlebih dahulu untuk membuka Sapu Instan!` };
  }

  let won = true;
  let report: BattleSimReport | null = null;
  const seed = opts?.seed ?? (tier * 4099 + used * 313 + roomId.length * 97);

  if (!isSweep) {
    const sq = synced.squads.find((s) => s.id === squadId && s.unlocked) ?? synced.squads[0];
    const heroIds = sq.heroIds.length > 0 ? sq.heroIds : ['kael', 'vex', 'lyra', 'aurelia'];
    const heroStatsMap: Record<string, HeroComputedStats> = {};
    heroIds.forEach((hid) => {
      heroStatsMap[hid] = computeHeroStats(synced, hid);
    });
    const formation = evaluateSquadFormation(heroIds, getSquadFrontHeroIds(sq));
    const bossDef = ENEMY_MAP[room.bossEnemyId] ?? ENEMY_MAP.boss_crypt_iron;
    const matchup = evaluateRoleMatchup(heroIds, [room.bossEnemyId]);

    report = runBattleSimulation({
      mode: 'raid',
      title: `Raid Harian: ${room.name} (${tierDef.label})`,
      state: synced,
      heroIds,
      heroStatsMap,
      formationName: formation.name,
      formationHpPct: formation.hpPct,
      formationAtkPct: formation.atkPct,
      formationCritDmgPct: formation.critDmgPct,
      formationDmgRedPct: formation.dmgRedPct,
      formationAntiHealResistPct: formation.antiHealResistPct,
      formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
      matchupMult: matchup.matchupMult,
      enemyResistances: {
        critRes: (tier - 1) * 8,
        antiHeal: (tier - 1) * 6,
        dmgRed: 8 + (tier - 1) * 9,
        eva: (tier - 1) * 5,
        armorPen: Math.max(0, (tier - 2) * 12),
        acc: Math.max(0, (tier - 2) * 10),
      },
      waves: [
        {
          label: `Penjaga ${tierDef.label}`,
          enemyName: bossDef.name,
          hp: tierDef.bossHp,
          atk: tierDef.bossAtk,
          attackType: room.attackType ?? bossDef.attackType ?? 'hybrid',
          combatBehavior: bossDef.combatBehavior ?? 'boss_standard',
          pDefBias: room.pDefBias ?? bossDef.pDefBias ?? 1.0,
          mDefBias: room.mDefBias ?? bossDef.mDefBias ?? 1.0,
          shield: Math.round(tierDef.bossHp * 0.12),
          isBoss: true,
        },
      ],
      seed,
    });
    won = report.victory;
  }

  if (!won) {
    // Do NOT waste daily ticket on defeat — save report so player can inspect why and adjust gear
    return {
      ok: true,
      won: false,
      swept: false,
      goldGained: 0,
      skillBooksGained: 0,
      abyssCoinsGained: 0,
      innerArtDustGained: 0,
      innerArtDropped: null,
      stonesGained: 0,
      reforgeGained: 0,
      gemDropped: null,
      report,
      state: {
        ...synced,
        lastBattleReport: report ?? synced.lastBattleReport,
      },
    };
  }

  const rng = createSeededRng(seed ^ 0x51a7);
  const goldGained = tierDef.gold ?? 0;
  const skillBooksGained = tierDef.skillBooks ?? 0;
  const abyssCoinsGained = tierDef.abyssCoins ?? 0;
  const innerArtDustGained = tierDef.innerArtDust ?? 0;
  const stonesGained = tierDef.stones ?? 0;
  const reforgeGained = tierDef.reforge ?? 0;
  let gemDropped: SpiritGem | null = null;
  if (tierDef.gemTier) {
    const kind = GEM_KINDS[Math.floor(rng() * GEM_KINDS.length) % GEM_KINDS.length];
    gemDropped = createGem(kind, tierDef.gemTier, 0);
  }
  let innerArtDropped = null;
  if (tierDef.innerArtDropTier && INNER_ARTS.length > 0) {
    const pick = INNER_ARTS[Math.floor(rng() * INNER_ARTS.length) % INNER_ARTS.length];
    innerArtDropped = createInnerArtInstance(pick.id, tierDef.innerArtDropTier, 0, 1, null);
  }

  let nextState: GameState = {
    ...synced,
    gold: synced.gold + goldGained,
    skillBooks: (synced.skillBooks ?? 0) + skillBooksGained,
    abyssCoins: (synced.abyssCoins ?? 0) + abyssCoinsGained,
    innerArtDust: (synced.innerArtDust ?? 0) + innerArtDustGained,
    innerArts: innerArtDropped ? [innerArtDropped, ...(synced.innerArts ?? [])] : (synced.innerArts ?? []),
    materials: {
      ...synced.materials,
      enhance_stone: (synced.materials.enhance_stone ?? 0) + stonesGained,
    },
    consumables: {
      ...synced.consumables,
      reforgeCrystal: (synced.consumables.reforgeCrystal ?? 0) + reforgeGained,
    },
    gems: gemDropped ? [gemDropped, ...synced.gems] : synced.gems,
    lastBattleReport: report ?? synced.lastBattleReport,
    raids: {
      ...synced.raids,
      dailyTicketsUsed: {
        ...synced.raids.dailyTicketsUsed,
        [roomId]: used + 1,
      },
      dailyClearedMaxTier: {
        ...synced.raids.dailyClearedMaxTier,
        [roomId]: Math.max(maxCleared, tier),
      },
    },
  };

  nextState = incrementQuestProgressPure(nextState, 'arena_or_raid', 1, dailyKey, weeklyKey);

  return {
    ok: true,
    state: nextState,
    won: true,
    swept: isSweep,
    goldGained,
    skillBooksGained,
    abyssCoinsGained,
    innerArtDustGained,
    innerArtDropped,
    stonesGained,
    reforgeGained,
    gemDropped,
    report,
  };
}

/** Runs the 3-Squad Weekly Relay Raid (Phase 1 Regu 1 -> Phase 2 Regu 2 -> Phase 3 Regu 3) */
export function runWeeklyRaidRelayPure(
  state: GameState,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
  seed = 9001,
):
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      phaseDamages: Record<1 | 2 | 3, number>;
      runTotalDamage: number;
      bestTotalDamage: number;
      isNewRecord: boolean;
      phaseReports: Partial<Record<1 | 2 | 3, BattleSimReport>>;
    } {
  const synced = ensureRaidsResetPure(state, dailyKey, weeklyKey);
  if (synced.raids.weeklyAttemptsUsed >= synced.raids.weeklyMaxAttempts) {
    return {
      ok: false,
      error: `Jatah Estafet Mingguan habis (${synced.raids.weeklyAttemptsUsed}/${synced.raids.weeklyMaxAttempts}). Reset Senin 00:00.`,
    };
  }

  // Compute reference roster CP across unlocked squads
  let rosterCp = 0;
  const allHeroStats: Record<string, HeroComputedStats> = {};
  HEROES.forEach((h) => {
    const st = computeHeroStats(synced, h.id);
    allHeroStats[h.id] = st;
    rosterCp += st.cp;
  });

  const phases = getWeeklyRaidPhases(rosterCp);
  const phaseDamages: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
  const phaseReports: Partial<Record<1 | 2 | 3, BattleSimReport>> = {};

  const mainSquad = synced.squads[0];
  for (const ph of phases) {
    const sq = synced.squads.find((s) => s.id === ph.squadId) ?? mainSquad;
    if (!sq || !sq.unlocked || sq.heroIds.length === 0) {
      phaseDamages[ph.phase] = 0;
      continue;
    }

    const frontHeroIds =
      sq.slots && sq.slots.length >= 6
        ? sq.slots.slice(0, 3).filter((id): id is string => Boolean(id))
        : undefined;
    const formation = evaluateSquadFormation(sq.heroIds, frontHeroIds);
    const matchup = evaluateRoleMatchup(sq.heroIds, [ph.bossEnemyId]);
    const report = runBattleSimulation({
      mode: 'raid',
      title: `Raid Mingguan · ${ph.title} (Regu Utama 6 Slot)`,
      state: synced,
      heroIds: sq.heroIds,
      frontHeroIds,
      heroStatsMap: allHeroStats,
      formationName: formation.name,
      formationHpPct: formation.hpPct,
      formationAtkPct: formation.atkPct,
      formationCritDmgPct: formation.critDmgPct,
      formationDmgRedPct: formation.dmgRedPct,
      formationAntiHealResistPct: formation.antiHealResistPct,
      formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
      matchupMult: matchup.matchupMult,
      enemyResistances: ph.resistances,
      waves: [
        {
          label: `Fase ${ph.phase}`,
          enemyName: ph.bossName,
          hp: ph.barHp,
          atk: ph.baseAtk,
          attackType: ph.attackType ?? 'hybrid',
          combatBehavior: 'boss_standard',
          pDefBias: ph.pDefBias ?? 1.15,
          mDefBias: ph.mDefBias ?? 1.15,
          shield: Math.round(ph.barHp * 0.12),
          isBoss: true,
        },
      ],
      unlimitedHp: true,
      barHp: ph.barHp,
      seed: (seed + ph.phase * 1301) >>> 0,
      maxDurationSec: 60,
    });

    phaseDamages[ph.phase] = report.totalDamage;
    phaseReports[ph.phase] = report;
  }

  const runTotalDamage = phaseDamages[1] + phaseDamages[2] + phaseDamages[3];
  const prevBestPhase = synced.raids.weeklyPhaseBestDamage;
  const nextBestPhase: Record<1 | 2 | 3, number> = {
    1: Math.max(prevBestPhase[1] ?? 0, phaseDamages[1]),
    2: Math.max(prevBestPhase[2] ?? 0, phaseDamages[2]),
    3: Math.max(prevBestPhase[3] ?? 0, phaseDamages[3]),
  };
  const combinedBest = nextBestPhase[1] + nextBestPhase[2] + nextBestPhase[3];
  const isNewRecord = combinedBest > synced.raids.weeklyBestTotalDamage;
  const bestTotalDamage = Math.max(synced.raids.weeklyBestTotalDamage, combinedBest);

  const lastReport = phaseReports[3] ?? phaseReports[2] ?? phaseReports[1] ?? synced.lastBattleReport;

  let nextState: GameState = {
    ...synced,
    lastBattleReport: lastReport,
    raids: {
      ...synced.raids,
      weeklyAttemptsUsed: synced.raids.weeklyAttemptsUsed + 1,
      weeklyPhaseBestDamage: nextBestPhase,
      weeklyBestTotalDamage: bestTotalDamage,
      weeklyLastPhaseReports: phaseReports,
    },
  };

  nextState = incrementQuestProgressPure(nextState, 'arena_or_raid', 1, dailyKey, weeklyKey);
  nextState = incrementQuestProgressPure(nextState, 'world_boss', 1, dailyKey, weeklyKey);

  return {
    ok: true,
    state: nextState,
    phaseDamages,
    runTotalDamage,
    bestTotalDamage,
    isNewRecord,
    phaseReports,
  };
}

export function claimWeeklyRaidMilestonePure(
  state: GameState,
  milestoneId: string,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; milestone: WeeklyRaidMilestoneDef } {
  const synced = ensureRaidsResetPure(state, dailyKey, weeklyKey);
  const ms = WEEKLY_RAID_MILESTONES.find((m) => m.id === milestoneId);
  if (!ms) return { ok: false, error: 'Milestone Raid Mingguan tidak ditemukan.' };
  if (synced.raids.claimedWeeklyMilestones.includes(milestoneId)) {
    return { ok: false, error: 'Milestone ini sudah diklaim minggu ini.' };
  }
  if (synced.raids.weeklyBestTotalDamage < ms.scoreThreshold) {
    return {
      ok: false,
      error: `Butuh total skor ${ms.scoreThreshold.toLocaleString('id-ID')} (saat ini ${synced.raids.weeklyBestTotalDamage.toLocaleString('id-ID')}).`,
    };
  }

  return {
    ok: true,
    milestone: ms,
    state: {
      ...synced,
      jadeCurrency: (synced.jadeCurrency ?? 0) + ms.jade,
      heroSeals: (synced.heroSeals ?? 0) + (ms.heroSeals ?? 0),
      innerArtScrolls: (synced.innerArtScrolls ?? 0) + (ms.innerArtScrolls ?? 0),
      relicKeys: (synced.relicKeys ?? 0) + (ms.relicKeys ?? 0),
      bossMedals: (synced.bossMedals ?? 0) + (ms.bossMedals ?? 0),
      skillBooks: (synced.skillBooks ?? 0) + (ms.skillBooks ?? 0),
      consumables: {
        ...synced.consumables,
        starSeal: (synced.consumables.starSeal ?? 0) + (ms.starSeal ?? 0),
        reforgeCrystal: (synced.consumables.reforgeCrystal ?? 0) + (ms.reforge ?? 0),
      },
      raids: {
        ...synced.raids,
        claimedWeeklyMilestones: [...synced.raids.claimedWeeklyMilestones, milestoneId],
      },
    },
  };
}

export function claimAllWeeklyRaidMilestonesPure(
  state: GameState,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
): { state: GameState; claimedCount: number; jadeGained: number; starSealGained: number; medalsGained: number } {
  let next = ensureRaidsResetPure(state, dailyKey, weeklyKey);
  let claimedCount = 0;
  let jadeGained = 0;
  let starSealGained = 0;
  let medalsGained = 0;

  for (const ms of WEEKLY_RAID_MILESTONES) {
    if (
      next.raids.weeklyBestTotalDamage >= ms.scoreThreshold &&
      !next.raids.claimedWeeklyMilestones.includes(ms.id)
    ) {
      const r = claimWeeklyRaidMilestonePure(next, ms.id, dailyKey, weeklyKey);
      if (r.ok) {
        next = r.state;
        claimedCount += 1;
        jadeGained += ms.jade;
        starSealGained += ms.starSeal ?? 0;
        medalsGained += ms.bossMedals ?? 0;
      }
    }
  }
  return { state: next, claimedCount, jadeGained, starSealGained, medalsGained };
}
