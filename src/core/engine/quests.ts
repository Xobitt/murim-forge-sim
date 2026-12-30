import seasonalEventsData from '../../data/seasonalEvents.json';
import type {
  ActivityMilestoneDef,
  DailyMission,
  GameState,
  GoldExchangeOfferDef,
  GoldExchangeScaleMeta,
  QuestEventType,
  QuestScope,
  SeasonalEventThemeDef,
} from '../types';
import { FORGE_PASS_MAX_LEVEL, getReputationLevel, getTodayKey, getWeekKey } from './constants';

// ============================================================================
// 1. TUKAR GIOK ABADI -> GOLD (REP + ABYSS SCALED, UNLIMITED STANDARD PACK)
// ============================================================================

export function getGoldExchangeBaseUnit(repLevel: number, abyssMaxFloor = 0): number {
  const lv = Math.max(1, Math.floor(repLevel));
  const floor = Math.max(0, Math.floor(abyssMaxFloor));
  const repBase = 12_000 * Math.pow(1.42, lv - 1);
  const abyssMult = 1 + floor * 0.015;
  return Math.round(repBase * abyssMult);
}

export function getGoldExchangeScaleMetaPure(repLevel: number, abyssMaxFloor = 0): GoldExchangeScaleMeta {
  const lv = Math.max(1, Math.floor(repLevel));
  const floor = Math.max(0, Math.floor(abyssMaxFloor));
  const repBaseUnit = Math.round(12_000 * Math.pow(1.42, lv - 1));
  const abyssBonusMult = 1 + floor * 0.015;
  const abyssBonusPct = Math.round(floor * 1.5);
  const effectiveBaseUnit = Math.round(repBaseUnit * abyssBonusMult);

  const nextRepUnit = getGoldExchangeBaseUnit(lv + 1, floor);
  const nextRepDeltaPct = Math.round(((nextRepUnit - effectiveBaseUnit) / Math.max(1, effectiveBaseUnit)) * 100);
  const nextRepStandardGain = (nextRepUnit - effectiveBaseUnit) * 3;

  const nextAbyss10Unit = getGoldExchangeBaseUnit(lv, floor + 10);
  const nextAbyss10DeltaPct = Math.round(((nextAbyss10Unit - effectiveBaseUnit) / Math.max(1, effectiveBaseUnit)) * 100);
  const nextAbyss10StandardGain = (nextAbyss10Unit - effectiveBaseUnit) * 3;

  return {
    repLevel: lv,
    abyssMaxFloor: floor,
    repBaseUnit,
    abyssBonusPct,
    abyssBonusMult,
    effectiveBaseUnit,
    nextRepDeltaPct,
    nextRepStandardGain,
    nextAbyss10DeltaPct,
    nextAbyss10StandardGain,
  };
}

export function getGoldExchangeOffersPure(repLevel: number, abyssMaxFloor = 0): GoldExchangeOfferDef[] {
  const baseUnit = getGoldExchangeBaseUnit(repLevel, abyssMaxFloor);
  return [
    {
      id: 'ge_free',
      title: 'Subsidi Bengkel Harian',
      subtitle: 'Bantuan modal harian Dewan Murim',
      jadeCost: 0,
      goldMult: 1,
      goldAmount: baseUnit,
      dailyLimit: 1,
      bonusLabel: 'GRATIS',
      isFree: true,
    },
    {
      id: 'ge_small',
      title: 'Tukar Standar',
      subtitle: 'Tanpa batas harian — ketik jumlah atau pakai +10 / MAX',
      jadeCost: 20,
      goldMult: 3,
      goldAmount: baseUnit * 3,
      dailyLimit: 0,
      isUnlimited: true,
      bonusLabel: 'Tanpa Batas',
    },
    {
      id: 'ge_sect',
      title: 'Peti Emas Sekte',
      subtitle: 'Pasokan besar untuk transmutasi & lelang',
      jadeCost: 80,
      goldMult: 14,
      goldAmount: baseUnit * 14,
      dailyLimit: 5,
      bonusLabel: 'Bonus +16%',
    },
    {
      id: 'ge_imperial',
      title: 'Brankas Kaisar',
      subtitle: 'Cadangan emas maksimal bengkel papan atas',
      jadeCost: 240,
      goldMult: 48,
      goldAmount: baseUnit * 48,
      dailyLimit: 5,
      bonusLabel: 'Bonus +33%',
    },
  ];
}

export function getGoldExchangeClaimsForDate(state: GameState, dailyKey: string): Record<string, number> {
  if (state.goldExchange && state.goldExchange.dateKey === dailyKey && state.goldExchange.claims) {
    return state.goldExchange.claims;
  }
  return {};
}

export function hasFreeGoldExchangeAvailable(state: GameState, dailyKey = getTodayKey()): boolean {
  const claims = getGoldExchangeClaimsForDate(state, dailyKey);
  return (claims.ge_free ?? 0) < 1;
}

export function claimGoldExchangePure(
  state: GameState,
  offerId: string,
  dailyKey = getTodayKey(),
  quantity = 1,
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; offer: GoldExchangeOfferDef; quantity: number; goldGained: number; jadeSpent: number } {
  const repLv = getReputationLevel(state.reputation);
  const abyssFloor = Math.max(0, state.abyssTower?.highestFloor ?? 0);
  const offer = getGoldExchangeOffersPure(repLv, abyssFloor).find((o) => o.id === offerId);
  if (!offer) return { ok: false, error: 'Paket tukar Gold tidak ditemukan.' };

  const qty = Math.max(1, Math.min(99_999, Math.floor(quantity)));
  const claims = { ...getGoldExchangeClaimsForDate(state, dailyKey) };
  const used = claims[offer.id] ?? 0;

  if (!offer.isUnlimited) {
    if (used >= offer.dailyLimit) {
      return { ok: false, error: `Batas tukar harian ${offer.title} tercapai (${used}/${offer.dailyLimit}).` };
    }
    if (used + qty > offer.dailyLimit) {
      const remaining = Math.max(0, offer.dailyLimit - used);
      return { ok: false, error: `Sisa kuota harian ${offer.title} hanya ${remaining}/${offer.dailyLimit}.` };
    }
  }

  const totalJade = offer.jadeCost * qty;
  const totalGold = offer.goldAmount * qty;
  const jade = state.jadeCurrency ?? 0;
  if (jade < totalJade) {
    return { ok: false, error: `Giok Abadi tidak cukup (butuh ${totalJade.toLocaleString('id-ID')}, milik ${jade.toLocaleString('id-ID')}).` };
  }

  claims[offer.id] = used + qty;
  const nextState: GameState = {
    ...state,
    gold: state.gold + totalGold,
    jadeCurrency: jade - totalJade,
    goldExchange: {
      dateKey: dailyKey,
      claims,
    },
  };
  return {
    ok: true,
    state: nextState,
    offer,
    quantity: qty,
    goldGained: totalGold,
    jadeSpent: totalJade,
  };
}

// ============================================================================
// 2. MISI HARIAN (8 MISI) & MINGGUAN (6 MISI) + BAR POIN AKTIVITAS 20-100
// ============================================================================

export const DAILY_ACTIVITY_MILESTONES: ActivityMilestoneDef[] = [
  { threshold: 20, label: 'Gold (Rep) + 10 Batu+', goldScaleMult: 0.5, stones: 10 },
  { threshold: 40, label: '25 Giok + 1 Tiket Suplai', jade: 25, tickets: 1 },
  { threshold: 60, label: '35 Giok + 2 Kitab Jurus', jade: 35, skillBooks: 2 },
  { threshold: 80, label: '50 Giok + 2 Reforge Essence', jade: 50, reforge: 2 },
  { threshold: 100, label: '90 Giok + 1 Segel Pendekar + 3 Tiket + 1 Gulungan', jade: 90, heroSeals: 1, tickets: 3, transferScrolls: 1 },
];

export const WEEKLY_ACTIVITY_MILESTONES: ActivityMilestoneDef[] = [
  { threshold: 25, label: '100 Giok + 1 Segel Pendekar + 3 Tiket Suplai', jade: 100, heroSeals: 1, tickets: 3 },
  { threshold: 50, label: '150 Giok + 1 Gulungan Seni Dalam + 5 Kitab Jurus', jade: 150, innerArtScrolls: 1, skillBooks: 5 },
  { threshold: 75, label: '200 Giok + 1 Kunci Relik + 5 Reforge Essence', jade: 200, relicKeys: 1, reforge: 5 },
  {
    threshold: 100,
    label: '350 Giok + 2 Segel · 1 Gulungan · 1 Kunci + 10 Tiket + 2 Segel ★',
    jade: 350,
    heroSeals: 2,
    innerArtScrolls: 1,
    relicKeys: 1,
    tickets: 10,
    starSeal: 2,
  },
];

export function getMilestoneGoldAmount(milestone: ActivityMilestoneDef, repLevel: number): number {
  if (!milestone.goldScaleMult) return 0;
  return Math.max(2000, Math.round(getGoldExchangeBaseUnit(repLevel) * milestone.goldScaleMult));
}

export function createDailyQuests(dailyKey: string): DailyMission[] {
  const defs: Omit<DailyMission, 'id'>[] = [
    {
      kind: 'forge',
      questEvent: 'forge',
      activityPoints: 20,
      title: 'Tempa 5 Equipment di Bengkel',
      target: 5,
      progress: 0,
      claimed: false,
      rewardGold: 240,
      rewardStones: 3,
      rewardPassXp: 50,
    },
    {
      kind: 'enhance',
      questEvent: 'enhance',
      activityPoints: 20,
      title: 'Perkuat (Enhance) Gear 5×',
      target: 5,
      progress: 0,
      claimed: false,
      rewardGold: 220,
      rewardStones: 3,
      rewardPassXp: 50,
    },
    {
      kind: 'expedition',
      questEvent: 'dungeon',
      activityPoints: 20,
      title: 'Selesaikan 3 Dungeon',
      target: 3,
      progress: 0,
      claimed: false,
      rewardGold: 280,
      rewardStones: 4,
      rewardPassXp: 60,
    },
    {
      kind: 'expedition',
      questEvent: 'abyss',
      activityPoints: 20,
      title: 'Tantang / Sapu Menara Abyss 1×',
      target: 1,
      progress: 0,
      claimed: false,
      rewardGold: 260,
      rewardStones: 3,
      rewardPassXp: 55,
    },
    {
      kind: 'expedition',
      questEvent: 'world_boss',
      activityPoints: 20,
      title: 'Serang World Boss Tian Mo 1×',
      target: 1,
      progress: 0,
      claimed: false,
      rewardGold: 300,
      rewardStones: 4,
      rewardPassXp: 65,
    },
    {
      kind: 'sell',
      questEvent: 'shop',
      activityPoints: 20,
      title: 'Jual / Selesaikan Pesanan Toko 3×',
      target: 3,
      progress: 0,
      claimed: false,
      rewardGold: 220,
      rewardStones: 3,
      rewardPassXp: 50,
    },
    {
      kind: 'forge',
      questEvent: 'alchemy',
      activityPoints: 20,
      title: 'Racik / Transmutasi Alkimia 2×',
      target: 2,
      progress: 0,
      claimed: false,
      rewardGold: 240,
      rewardStones: 3,
      rewardPassXp: 50,
    },
    {
      kind: 'expedition',
      questEvent: 'arena_or_raid',
      activityPoints: 20,
      title: 'Menang Arena / Raid Harian 2×',
      target: 2,
      progress: 0,
      claimed: false,
      rewardGold: 260,
      rewardStones: 3,
      rewardPassXp: 55,
    },
  ];
  return defs.map((m, idx) => ({ ...m, id: `dq_${m.questEvent}_${idx}_${dailyKey}` }));
}

export function createWeeklyQuests(weeklyKey: string): DailyMission[] {
  const defs: Omit<DailyMission, 'id'>[] = [
    {
      kind: 'forge',
      questEvent: 'forge',
      activityPoints: 25,
      title: 'Tempa 40 Equipment Mingguan',
      target: 40,
      progress: 0,
      claimed: false,
      rewardGold: 1500,
      rewardStones: 15,
      rewardPassXp: 120,
    },
    {
      kind: 'enhance',
      questEvent: 'enhance',
      activityPoints: 25,
      title: 'Lakukan 30× Penguatan Gear',
      target: 30,
      progress: 0,
      claimed: false,
      rewardGold: 1500,
      rewardStones: 15,
      rewardPassXp: 120,
    },
    {
      kind: 'enhance',
      questEvent: 'ascension',
      activityPoints: 25,
      title: 'Lakukan 5× Ascension Bintang',
      target: 5,
      progress: 0,
      claimed: false,
      rewardGold: 2000,
      rewardStones: 20,
      rewardPassXp: 150,
    },
    {
      kind: 'expedition',
      questEvent: 'dungeon',
      activityPoints: 25,
      title: 'Menang 20× Dungeon',
      target: 20,
      progress: 0,
      claimed: false,
      rewardGold: 2000,
      rewardStones: 20,
      rewardPassXp: 150,
    },
    {
      kind: 'expedition',
      questEvent: 'world_boss',
      activityPoints: 25,
      title: 'Serang World Boss 5×',
      target: 5,
      progress: 0,
      claimed: false,
      rewardGold: 2200,
      rewardStones: 20,
      rewardPassXp: 160,
    },
    {
      kind: 'expedition',
      questEvent: 'daily_100',
      activityPoints: 25,
      title: 'Klaim Aktivitas Harian 100 Poin (3×)',
      target: 3,
      progress: 0,
      claimed: false,
      rewardGold: 2500,
      rewardStones: 25,
      rewardPassXp: 200,
    },
  ];
  return defs.map((m, idx) => ({ ...m, id: `wq_${m.questEvent}_${idx}_${weeklyKey}` }));
}

function addPassXpInline(state: GameState, xpAmount: number): GameState {
  if (xpAmount <= 0) return state;
  const totalXp = state.forgePass.xp + xpAmount;
  const newLevel = Math.min(FORGE_PASS_MAX_LEVEL, 1 + Math.floor(totalXp / 100));
  return { ...state, forgePass: { ...state.forgePass, xp: totalXp, level: newLevel } };
}

/** Ensures daily & weekly quest tables, activity points, and gold exchange cleanly reset on new key */
export function ensureQuestsResetPure(
  state: GameState,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
): GameState {
  const needsDailyReset =
    !state.dailyMissions ||
    state.dailyMissions.resetKey !== dailyKey ||
    !Array.isArray(state.dailyMissions.missions) ||
    state.dailyMissions.missions.length === 0;

  const needsWeeklyReset =
    !state.weeklyQuests ||
    state.weeklyQuests.weekKey !== weeklyKey ||
    !Array.isArray(state.weeklyQuests.quests) ||
    state.weeklyQuests.quests.length === 0;

  const needsExchangeReset = !state.goldExchange || state.goldExchange.dateKey !== dailyKey;

  if (!needsDailyReset && !needsWeeklyReset && !needsExchangeReset) {
    return state;
  }

  return {
    ...state,
    dailyMissions: needsDailyReset
      ? { resetKey: dailyKey, missions: createDailyQuests(dailyKey) }
      : state.dailyMissions,
    dailyActivityPoints: needsDailyReset ? 0 : (state.dailyActivityPoints ?? 0),
    claimedDailyMilestones: needsDailyReset ? [] : (state.claimedDailyMilestones ?? []),
    weeklyQuests: needsWeeklyReset
      ? { weekKey: weeklyKey, quests: createWeeklyQuests(weeklyKey) }
      : state.weeklyQuests,
    weeklyActivityPoints: needsWeeklyReset ? 0 : (state.weeklyActivityPoints ?? 0),
    claimedWeeklyMilestones: needsWeeklyReset ? [] : (state.claimedWeeklyMilestones ?? []),
    goldExchange: needsExchangeReset ? { dateKey: dailyKey, claims: {} } : state.goldExchange,
  };
}

/** Increments matching daily & weekly quests for a real gameplay event */
export function incrementQuestProgressPure(
  state: GameState,
  event: QuestEventType,
  amount = 1,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
): GameState {
  const delta = Math.max(0, Math.floor(amount));
  if (delta <= 0) return state;

  const synced = ensureQuestsResetPure(state, dailyKey, weeklyKey);
  let dailyChanged = false;
  const nextDaily = synced.dailyMissions.missions.map((m) => {
    if (m.questEvent === event && m.progress < m.target) {
      dailyChanged = true;
      return { ...m, progress: Math.min(m.target, m.progress + delta) };
    }
    return m;
  });

  let weeklyChanged = false;
  const nextWeekly = synced.weeklyQuests.quests.map((m) => {
    if (m.questEvent === event && m.progress < m.target) {
      weeklyChanged = true;
      return { ...m, progress: Math.min(m.target, m.progress + delta) };
    }
    return m;
  });

  if (!dailyChanged && !weeklyChanged && synced === state) {
    // Still advance active Seasonal Event missions even when no daily/weekly quest matches (e.g. 'gacha', 'sect')
    const evCfg = seasonalEventsData as { cycleDays: number; themes: SeasonalEventThemeDef[] };
    const mKey = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dailyKey);
    const epochDay = mKey ? Math.floor(Date.UTC(Number(mKey[1]), Number(mKey[2]) - 1, Number(mKey[3])) / 86_400_000) : 20_000;
    const cNum = Math.floor(epochDay / evCfg.cycleDays);
    const theme = evCfg.themes[((cNum % evCfg.themes.length) + evCfg.themes.length) % evCfg.themes.length];
    const cycleKey = `se_c${cNum}_${theme.id}`;
    const curEv =
      state.seasonalEvent && state.seasonalEvent.cycleKey === cycleKey
        ? state.seasonalEvent
        : {
            cycleKey,
            themeId: theme.id,
            missionProgress: {},
            claimedMissionIds: [],
            clearedStageIds: [],
            dailyStageRunsKey: dailyKey,
            dailyStageRunsUsed: 0,
            shopClaims: {},
            lastReport: null,
          };
    let evChanged = false;
    const nextEvProg = { ...(curEv.missionProgress ?? {}) };
    for (const ms of theme.missions) {
      if (ms.eventType === event) {
        const prev = nextEvProg[ms.id] ?? 0;
        if (prev < ms.target) {
          nextEvProg[ms.id] = Math.min(ms.target, prev + delta);
          evChanged = true;
        }
      }
    }
    if (!evChanged) return state;
    return { ...state, seasonalEvent: { ...curEv, missionProgress: nextEvProg } };
  }

  // Also advance matching Seasonal Event missions alongside Daily & Weekly quests!
  const evCfg = seasonalEventsData as { cycleDays: number; themes: SeasonalEventThemeDef[] };
  const mKey = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dailyKey);
  const epochDay = mKey ? Math.floor(Date.UTC(Number(mKey[1]), Number(mKey[2]) - 1, Number(mKey[3])) / 86_400_000) : 20_000;
  const cNum = Math.floor(epochDay / evCfg.cycleDays);
  const theme = evCfg.themes[((cNum % evCfg.themes.length) + evCfg.themes.length) % evCfg.themes.length];
  const cycleKey = `se_c${cNum}_${theme.id}`;
  const curEv =
    synced.seasonalEvent && synced.seasonalEvent.cycleKey === cycleKey
      ? synced.seasonalEvent
      : {
          cycleKey,
          themeId: theme.id,
          missionProgress: {},
          claimedMissionIds: [],
          clearedStageIds: [],
          dailyStageRunsKey: dailyKey,
          dailyStageRunsUsed: 0,
          shopClaims: {},
          lastReport: null,
        };
  let evChanged = false;
  const nextEvProg = { ...(curEv.missionProgress ?? {}) };
  for (const ms of theme.missions) {
    if (ms.eventType === event) {
      const prev = nextEvProg[ms.id] ?? 0;
      if (prev < ms.target) {
        nextEvProg[ms.id] = Math.min(ms.target, prev + delta);
        evChanged = true;
      }
    }
  }

  return {
    ...synced,
    dailyMissions: dailyChanged ? { ...synced.dailyMissions, missions: nextDaily } : synced.dailyMissions,
    weeklyQuests: weeklyChanged ? { ...synced.weeklyQuests, quests: nextWeekly } : synced.weeklyQuests,
    seasonalEvent: evChanged ? { ...curEv, missionProgress: nextEvProg } : synced.seasonalEvent,
  };
}

export function claimQuestRewardPure(
  state: GameState,
  scope: QuestScope,
  questId: string,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; quest: DailyMission; pointsGained: number } {
  const synced = ensureQuestsResetPure(state, dailyKey, weeklyKey);
  const list = scope === 'daily' ? synced.dailyMissions.missions : synced.weeklyQuests.quests;
  const target = list.find((m) => m.id === questId);
  if (!target) return { ok: false, error: 'Misi tidak ditemukan.' };
  if (target.claimed) return { ok: false, error: 'Hadiah misi ini sudah diklaim.' };
  if (target.progress < target.target) return { ok: false, error: 'Misi belum selesai.' };

  const pts = target.activityPoints ?? (scope === 'daily' ? 20 : 25);
  const updatedList = list.map((m) => (m.id === questId ? { ...m, claimed: true } : m));

  let next: GameState = {
    ...synced,
    gold: synced.gold + target.rewardGold,
    materials: {
      ...synced.materials,
      enhance_stone: (synced.materials.enhance_stone ?? 0) + target.rewardStones,
    },
    ...(scope === 'daily'
      ? {
          dailyMissions: { ...synced.dailyMissions, missions: updatedList },
          dailyActivityPoints: Math.min(100, (synced.dailyActivityPoints ?? 0) + pts),
        }
      : {
          weeklyQuests: { ...synced.weeklyQuests, quests: updatedList },
          weeklyActivityPoints: Math.min(100, (synced.weeklyActivityPoints ?? 0) + pts),
        }),
  };
  next = addPassXpInline(next, target.rewardPassXp);

  return { ok: true, state: next, quest: target, pointsGained: pts };
}

export function claimActivityMilestonePure(
  state: GameState,
  scope: QuestScope,
  threshold: number,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; milestone: ActivityMilestoneDef; goldGained: number; jadeGained: number } {
  const synced = ensureQuestsResetPure(state, dailyKey, weeklyKey);
  const defs = scope === 'daily' ? DAILY_ACTIVITY_MILESTONES : WEEKLY_ACTIVITY_MILESTONES;
  const milestone = defs.find((m) => m.threshold === threshold);
  if (!milestone) return { ok: false, error: 'Peti aktivitas tidak ditemukan.' };

  const curPts = scope === 'daily' ? (synced.dailyActivityPoints ?? 0) : (synced.weeklyActivityPoints ?? 0);
  const claimedList = scope === 'daily' ? (synced.claimedDailyMilestones ?? []) : (synced.claimedWeeklyMilestones ?? []);

  if (claimedList.includes(threshold)) {
    return { ok: false, error: `Peti aktivitas ${threshold} poin sudah diklaim.` };
  }
  if (curPts < threshold) {
    return { ok: false, error: `Butuh ${threshold} poin aktivitas (saat ini ${curPts}).` };
  }

  const repLv = getReputationLevel(synced.reputation);
  const goldGained = getMilestoneGoldAmount(milestone, repLv);
  const jadeGained = milestone.jade ?? 0;

  let next: GameState = {
    ...synced,
    gold: synced.gold + goldGained,
    jadeCurrency: (synced.jadeCurrency ?? 0) + jadeGained,
    heroSeals: (synced.heroSeals ?? 0) + (milestone.heroSeals ?? 0),
    innerArtScrolls: (synced.innerArtScrolls ?? 0) + (milestone.innerArtScrolls ?? 0),
    relicKeys: (synced.relicKeys ?? 0) + (milestone.relicKeys ?? 0),
    skillBooks: (synced.skillBooks ?? 0) + (milestone.skillBooks ?? 0),
    transferScrolls: (synced.transferScrolls ?? 0) + (milestone.transferScrolls ?? 0),
    materials: {
      ...synced.materials,
      enhance_stone: (synced.materials.enhance_stone ?? 0) + (milestone.stones ?? 0),
    },
    consumables: {
      ...synced.consumables,
      reforgeCrystal: (synced.consumables.reforgeCrystal ?? 0) + (milestone.reforge ?? 0),
      starSeal: (synced.consumables.starSeal ?? 0) + (milestone.starSeal ?? 0),
    },
    relicChest: {
      ...synced.relicChest,
      tickets: synced.relicChest.tickets + (milestone.tickets ?? 0),
    },
    ...(scope === 'daily'
      ? { claimedDailyMilestones: [...claimedList, threshold] }
      : { claimedWeeklyMilestones: [...claimedList, threshold] }),
  };

  // Claiming Daily 100-point chest automatically advances Weekly 'daily_100' quest!
  if (scope === 'daily' && threshold === 100) {
    next = incrementQuestProgressPure(next, 'daily_100', 1, dailyKey, weeklyKey);
  }

  return { ok: true, state: next, milestone, goldGained, jadeGained };
}

export interface ClaimAllQuestsResult {
  state: GameState;
  claimedQuests: number;
  claimedMilestones: number;
  goldGained: number;
  jadeGained: number;
  ticketsGained: number;
}

/** Claims all ready daily/weekly quests first, then all unlocked daily/weekly activity chests */
export function claimAllQuestsPure(
  state: GameState,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
): ClaimAllQuestsResult {
  let next = ensureQuestsResetPure(state, dailyKey, weeklyKey);
  let claimedQuests = 0;
  let claimedMilestones = 0;
  let goldGained = 0;
  let jadeGained = 0;
  let ticketsGained = 0;

  // 1. Daily quests
  for (const m of next.dailyMissions.missions) {
    if (!m.claimed && m.progress >= m.target) {
      const res = claimQuestRewardPure(next, 'daily', m.id, dailyKey, weeklyKey);
      if (res.ok) {
        next = res.state;
        claimedQuests += 1;
        goldGained += res.quest.rewardGold;
      }
    }
  }

  // 2. Daily activity milestones (can trigger weekly 'daily_100'!)
  for (const ms of DAILY_ACTIVITY_MILESTONES) {
    if ((next.dailyActivityPoints ?? 0) >= ms.threshold && !(next.claimedDailyMilestones ?? []).includes(ms.threshold)) {
      const res = claimActivityMilestonePure(next, 'daily', ms.threshold, dailyKey, weeklyKey);
      if (res.ok) {
        next = res.state;
        claimedMilestones += 1;
        goldGained += res.goldGained;
        jadeGained += res.jadeGained;
        ticketsGained += ms.tickets ?? 0;
      }
    }
  }

  // 3. Weekly quests (including 'daily_100' if it just finished!)
  for (const m of next.weeklyQuests.quests) {
    if (!m.claimed && m.progress >= m.target) {
      const res = claimQuestRewardPure(next, 'weekly', m.id, dailyKey, weeklyKey);
      if (res.ok) {
        next = res.state;
        claimedQuests += 1;
        goldGained += res.quest.rewardGold;
      }
    }
  }

  // 4. Weekly activity milestones
  for (const ms of WEEKLY_ACTIVITY_MILESTONES) {
    if ((next.weeklyActivityPoints ?? 0) >= ms.threshold && !(next.claimedWeeklyMilestones ?? []).includes(ms.threshold)) {
      const res = claimActivityMilestonePure(next, 'weekly', ms.threshold, dailyKey, weeklyKey);
      if (res.ok) {
        next = res.state;
        claimedMilestones += 1;
        goldGained += res.goldGained;
        jadeGained += res.jadeGained;
        ticketsGained += ms.tickets ?? 0;
      }
    }
  }

  return { state: next, claimedQuests, claimedMilestones, goldGained, jadeGained, ticketsGained };
}

export function getQuestClaimableCountsPure(
  state: GameState,
  dailyKey = getTodayKey(),
  weeklyKey = getWeekKey(),
): { daily: number; weekly: number; total: number } {
  const synced = ensureQuestsResetPure(state, dailyKey, weeklyKey);
  const dailyReadyQuests = synced.dailyMissions.missions.filter((m) => !m.claimed && m.progress >= m.target).length;
  const dailyReadyChests = DAILY_ACTIVITY_MILESTONES.filter(
    (ms) => (synced.dailyActivityPoints ?? 0) >= ms.threshold && !(synced.claimedDailyMilestones ?? []).includes(ms.threshold),
  ).length;
  const weeklyReadyQuests = synced.weeklyQuests.quests.filter((m) => !m.claimed && m.progress >= m.target).length;
  const weeklyReadyChests = WEEKLY_ACTIVITY_MILESTONES.filter(
    (ms) => (synced.weeklyActivityPoints ?? 0) >= ms.threshold && !(synced.claimedWeeklyMilestones ?? []).includes(ms.threshold),
  ).length;
  const daily = dailyReadyQuests + dailyReadyChests;
  const weekly = weeklyReadyQuests + weeklyReadyChests;
  return { daily, weekly, total: daily + weekly };
}
