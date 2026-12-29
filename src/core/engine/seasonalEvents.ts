import seasonalEventsData from '../../data/seasonalEvents.json';
import type {
  BattleSimReport,
  GameState,
  GemKind,
  HeroComputedStats,
  QuestEventType,
  SeasonalEventMissionDef,
  SeasonalEventShopItemDef,
  SeasonalEventStageDef,
  SeasonalEventState,
  SeasonalEventThemeDef,
  SeasonalEventThemeId,
} from '../types';
import { ENEMY_MAP, HERO_MAP, getTodayKey } from './constants';
import { runBattleSimulation, type BattleWaveUnitSpec } from './battleSim';
import { computeHeroStats, evaluateRoleMatchup, evaluateSquadFormation, getEnemyResistances } from './combat';
import { GEM_KINDS, GEM_META, createGem } from './enhance';
import { INNER_ARTS, INNER_ART_MAP, createInnerArtInstance } from './innerArts';
import { getSquadFrontHeroIds } from './squads';

interface SeasonalEventsJsonShape {
  cycleDays: number;
  dailyStageRunsLimit: number;
  themes: SeasonalEventThemeDef[];
}

const SEASONAL_CFG = seasonalEventsData as SeasonalEventsJsonShape;

export const SEASONAL_EVENT_CYCLE_DAYS = SEASONAL_CFG.cycleDays;
export const SEASONAL_DAILY_STAGE_LIMIT = SEASONAL_CFG.dailyStageRunsLimit;
export const SEASONAL_EVENT_THEMES: SeasonalEventThemeDef[] = SEASONAL_CFG.themes;
export const SEASONAL_EVENT_MAP: Record<SeasonalEventThemeId, SeasonalEventThemeDef> = Object.fromEntries(
  SEASONAL_EVENT_THEMES.map((t) => [t.id, t]),
) as Record<SeasonalEventThemeId, SeasonalEventThemeDef>;

/** Parses YYYY-MM-DD deterministically into UTC day number since epoch (zero timezone drift!) */
function parseDailyKeyToEpochDay(dailyKey: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dailyKey);
  if (!m) return 20_000;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.floor(ms / 86_400_000);
}

/**
 * Deterministic 7-day Seasonal Event Rotation across the 3 Murim themes:
 * Festival Lentera Naga -> Turnamen Pedang Giok -> Gerhana Darah Murim -> ...
 * Also returns `nextTheme` and `daysRemaining` for UI cycle preview!
 */
export function getActiveSeasonalEventCycle(dailyKey = getTodayKey()): {
  cycleNumber: number;
  cycleKey: string;
  theme: SeasonalEventThemeDef;
  nextTheme: SeasonalEventThemeDef;
  daysRemaining: number;
} {
  const epochDay = parseDailyKeyToEpochDay(dailyKey);
  const cycleNumber = Math.floor(epochDay / SEASONAL_EVENT_CYCLE_DAYS);
  const dayInCycle = ((epochDay % SEASONAL_EVENT_CYCLE_DAYS) + SEASONAL_EVENT_CYCLE_DAYS) % SEASONAL_EVENT_CYCLE_DAYS;
  const daysRemaining = SEASONAL_EVENT_CYCLE_DAYS - dayInCycle;
  const themeIdx = ((cycleNumber % SEASONAL_EVENT_THEMES.length) + SEASONAL_EVENT_THEMES.length) % SEASONAL_EVENT_THEMES.length;
  const nextIdx = (themeIdx + 1) % SEASONAL_EVENT_THEMES.length;
  const theme = SEASONAL_EVENT_THEMES[themeIdx];
  const nextTheme = SEASONAL_EVENT_THEMES[nextIdx];
  return {
    cycleNumber,
    cycleKey: `se_c${cycleNumber}_${theme.id}`,
    theme,
    nextTheme,
    daysRemaining,
  };
}

export function createDefaultSeasonalEventState(dailyKey = getTodayKey()): SeasonalEventState {
  const cycle = getActiveSeasonalEventCycle(dailyKey);
  return {
    cycleKey: cycle.cycleKey,
    themeId: cycle.theme.id,
    missionProgress: {},
    claimedMissionIds: [],
    clearedStageIds: [],
    dailyStageRunsKey: dailyKey,
    dailyStageRunsUsed: 0,
    shopClaims: {},
    lastReport: null,
  };
}

export function ensureSeasonalEventCyclePure(state: GameState, dailyKey = getTodayKey()): GameState {
  const cycle = getActiveSeasonalEventCycle(dailyKey);
  const cur = state.seasonalEvent;
  if (!cur || cur.cycleKey !== cycle.cycleKey) {
    return {
      ...state,
      seasonalEvent: createDefaultSeasonalEventState(dailyKey),
    };
  }
  if (cur.dailyStageRunsKey !== dailyKey) {
    return {
      ...state,
      seasonalEvent: {
        ...cur,
        dailyStageRunsKey: dailyKey,
        dailyStageRunsUsed: 0,
      },
    };
  }
  return state;
}

/** Auto-tracks matching Seasonal Event Missions from normal play (forge, gacha, dungeon, abyss, sect, etc.) */
export function advanceSeasonalMissionPure(
  state: GameState,
  eventType: QuestEventType,
  amount = 1,
  dailyKey = getTodayKey(),
): GameState {
  const delta = Math.max(0, Math.floor(amount));
  if (delta <= 0) return state;
  const synced = ensureSeasonalEventCyclePure(state, dailyKey);
  const theme = SEASONAL_EVENT_MAP[synced.seasonalEvent.themeId];
  if (!theme) return synced;

  let changed = false;
  const nextProg = { ...(synced.seasonalEvent.missionProgress ?? {}) };
  for (const m of theme.missions) {
    if (m.eventType === eventType) {
      const prev = nextProg[m.id] ?? 0;
      if (prev < m.target) {
        nextProg[m.id] = Math.min(m.target, prev + delta);
        changed = true;
      }
    }
  }
  if (!changed) return synced;
  return {
    ...synced,
    seasonalEvent: {
      ...synced.seasonalEvent,
      missionProgress: nextProg,
    },
  };
}

export function claimSeasonalMissionPure(
  state: GameState,
  missionId: string,
  dailyKey = getTodayKey(),
): { ok: false; error: string } | { ok: true; state: GameState; mission: SeasonalEventMissionDef } {
  const synced = ensureSeasonalEventCyclePure(state, dailyKey);
  const theme = SEASONAL_EVENT_MAP[synced.seasonalEvent.themeId];
  const mission = theme?.missions.find((m) => m.id === missionId);
  if (!mission) return { ok: false, error: 'Misi Event tidak ditemukan.' };
  if (synced.seasonalEvent.claimedMissionIds.includes(missionId)) {
    return { ok: false, error: 'Misi Event ini sudah diklaim.' };
  }
  const prog = synced.seasonalEvent.missionProgress[missionId] ?? 0;
  if (prog < mission.target) {
    return { ok: false, error: `Misi belum selesai (${prog}/${mission.target}).` };
  }

  return {
    ok: true,
    mission,
    state: {
      ...synced,
      eventCoins: (synced.eventCoins ?? 0) + mission.rewardEventCoins,
      jadeCurrency: (synced.jadeCurrency ?? 0) + mission.rewardJade,
      seasonalEvent: {
        ...synced.seasonalEvent,
        claimedMissionIds: [...synced.seasonalEvent.claimedMissionIds, missionId],
      },
    },
  };
}

/**
 * Runs a Tactical 6-Slot Seasonal Event Stage via battleSim.ts showcasing the theme's v3.5.12 mechanics:
 * - Festival Lentera Naga: 4–5 multi-unit Kroco waves (healer/flanker/shield) -> AoE shines!
 * - Turnamen Pedang Giok: Heavy 28–42% Shielded Bosses -> Shield-Shatter & Shield Pierce shine!
 * - Gerhana Darah Murim: Aggressive Self-Buff Bosses -> Dispel & Qi Drain shine!
 */
export function challengeSeasonalStagePure(
  state: GameState,
  stageId: string,
  dailyKey = getTodayKey(),
  seed?: number,
):
  | { ok: false; error: string }
  | {
      ok: true;
      state: GameState;
      stage: SeasonalEventStageDef;
      won: boolean;
      isFirstClear: boolean;
      eventCoinsGained: number;
      jadeGained: number;
      report: BattleSimReport;
    } {
  const synced = ensureSeasonalEventCyclePure(state, dailyKey);
  const theme = SEASONAL_EVENT_MAP[synced.seasonalEvent.themeId];
  const stage = theme?.stages.find((s) => s.id === stageId);
  if (!stage) return { ok: false, error: 'Panggung Tantangan Event tidak ditemukan.' };
  if (synced.seasonalEvent.dailyStageRunsUsed >= SEASONAL_DAILY_STAGE_LIMIT) {
    return {
      ok: false,
      error: `Batas tantangan Event harian tercapai (${synced.seasonalEvent.dailyStageRunsUsed}/${SEASONAL_DAILY_STAGE_LIMIT}).`,
    };
  }

  const squad = synced.squads?.[0];
  const heroIds = (squad?.heroIds ?? []).filter((id) => Boolean(HERO_MAP[id]));
  if (heroIds.length === 0) return { ok: false, error: 'Regu Utama kosong!' };
  const frontHeroIds = squad ? getSquadFrontHeroIds(squad) : heroIds.slice(0, 3);

  const heroStatsMap: Record<string, HeroComputedStats> = {};
  let teamCp = 0;
  for (const hid of heroIds) {
    const hs = computeHeroStats(synced, hid);
    heroStatsMap[hid] = hs;
    teamCp += hs.cp;
  }

  const formation = evaluateSquadFormation(heroIds, frontHeroIds);
  const matchup = evaluateRoleMatchup(heroIds, [stage.bossEnemyId]);
  const bossDef = ENEMY_MAP[stage.bossEnemyId];
  const bossName = bossDef?.name ?? stage.title;

  const baseWaveHp = Math.max(8_000, Math.round(stage.recommendedCp * 4.5 * stage.hpMult));
  const baseBossHp = Math.max(16_000, Math.round(stage.recommendedCp * 8.5 * stage.hpMult));
  const baseAtk = Math.max(85, Math.round(Math.pow(stage.recommendedCp, 0.84) * 0.9 * stage.atkMult));

  const minionUnits: BattleWaveUnitSpec[] = stage.minionBehaviors.slice(0, stage.minionWaveCount).map((beh, idx) => ({
    name:
      beh === 'healer_minion'
        ? `Dukun Event #${idx + 1}`
        : beh === 'flanker_minion'
          ? `Penyergap Event #${idx + 1}`
          : beh === 'shield_minion'
            ? `Pengawal Perisai #${idx + 1}`
            : `Kroco Event #${idx + 1}`,
    hp: Math.max(1200, Math.round(baseWaveHp / Math.max(1, stage.minionWaveCount))),
    atk: Math.max(40, Math.round(baseAtk * 0.65 / Math.sqrt(Math.max(1, stage.minionWaveCount)))),
    attackType: stage.attackType,
    combatBehavior: beh,
    pDefBias: stage.pDefBias,
    mDefBias: stage.mDefBias,
    isBoss: false,
  }));

  const report = runBattleSimulation({
    mode: 'dungeon',
    title: `${theme.name} — ${stage.title}`,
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
    enemyResistances: getEnemyResistances({ kind: 'dungeon', tier: Math.min(5, stage.stageNum + 1) }),
    waves: [
      {
        label: 'Gelombang Pengawal Event',
        enemyName: `Pasukan ${theme.name} (×${minionUnits.length})`,
        hp: baseWaveHp,
        atk: Math.round(baseAtk * 0.78),
        units: minionUnits,
      },
      {
        label: `Boss Stage ${stage.stageNum}`,
        enemyName: bossName,
        hp: baseBossHp,
        atk: Math.round(baseAtk * 1.18),
        attackType: stage.attackType,
        combatBehavior: stage.bossBehavior,
        pDefBias: stage.pDefBias,
        mDefBias: stage.mDefBias,
        shield: Math.round((baseBossHp * stage.shieldPct) / 100),
        isBoss: true,
      },
    ],
    seed: seed ?? ((stage.stageNum * 2654435761) ^ Math.round(teamCp)) >>> 0,
    maxDurationSec: 60,
  });

  const won = report.victory;
  const alreadyCleared = synced.seasonalEvent.clearedStageIds.includes(stage.id);
  const isFirstClear = won && !alreadyCleared;
  const eventCoinsGained = won ? (isFirstClear ? stage.firstClearEventCoins : stage.repeatEventCoins) : 0;
  const jadeGained = isFirstClear ? stage.firstClearJade : 0;

  return {
    ok: true,
    stage,
    won,
    isFirstClear,
    eventCoinsGained,
    jadeGained,
    report,
    state: {
      ...synced,
      eventCoins: (synced.eventCoins ?? 0) + eventCoinsGained,
      jadeCurrency: (synced.jadeCurrency ?? 0) + jadeGained,
      lastBattleReport: report,
      seasonalEvent: {
        ...synced.seasonalEvent,
        dailyStageRunsKey: dailyKey,
        dailyStageRunsUsed: synced.seasonalEvent.dailyStageRunsUsed + (won ? 1 : 0),
        clearedStageIds: isFirstClear
          ? [...synced.seasonalEvent.clearedStageIds, stage.id]
          : synced.seasonalEvent.clearedStageIds,
        lastReport: report,
      },
    },
  };
}

export function buySeasonalShopItemPure(
  state: GameState,
  itemId: string,
  choiceId?: string,
  dailyKey = getTodayKey(),
): { ok: false; error: string } | { ok: true; state: GameState; item: SeasonalEventShopItemDef; rewardLabel: string } {
  const synced = ensureSeasonalEventCyclePure(state, dailyKey);
  const theme = SEASONAL_EVENT_MAP[synced.seasonalEvent.themeId];
  const item = theme?.shop.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Barang Toko Event tidak ditemukan.' };

  const claims = { ...(synced.seasonalEvent.shopClaims ?? {}) };
  const used = claims[item.id] ?? 0;
  if (used >= item.stockLimit) {
    return { ok: false, error: `Stok ${item.label} pada siklus ini sudah habis (${used}/${item.stockLimit}).` };
  }

  const haveCoins = Math.max(0, Math.floor(synced.eventCoins ?? 0));
  if (haveCoins < item.costEventCoins) {
    return { ok: false, error: `Koin Event tidak cukup (butuh ${item.costEventCoins}, milik ${haveCoins}).` };
  }

  claims[item.id] = used + 1;
  let nextState: GameState = {
    ...synced,
    eventCoins: haveCoins - item.costEventCoins,
    seasonalEvent: {
      ...synced.seasonalEvent,
      shopClaims: claims,
    },
  };
  let rewardLabel = item.label;

  switch (item.kind) {
    case 'hero_seal':
      nextState = { ...nextState, heroSeals: (nextState.heroSeals ?? 0) + item.qty };
      break;
    case 'inner_art_scroll':
      nextState = { ...nextState, innerArtScrolls: (nextState.innerArtScrolls ?? 0) + item.qty };
      break;
    case 'relic_key':
      nextState = { ...nextState, relicKeys: (nextState.relicKeys ?? 0) + item.qty };
      break;
    case 'inner_art_t4':
    case 'inner_art_t5': {
      const tier: 4 | 5 = item.kind === 'inner_art_t5' ? 5 : 4;
      const bid = choiceId && INNER_ART_MAP[choiceId] ? choiceId : INNER_ARTS[0].id;
      const inst = createInnerArtInstance(bid, tier, 0, 1, null);
      nextState = { ...nextState, innerArts: [inst, ...(nextState.innerArts ?? [])] };
      rewardLabel = `${INNER_ART_MAP[bid].name} (T${tier})`;
      break;
    }
    case 'gem_t5': {
      const kind: GemKind = choiceId && GEM_KINDS.includes(choiceId as GemKind) ? (choiceId as GemKind) : 'ruby';
      nextState = { ...nextState, gems: [createGem(kind, 5), ...nextState.gems] };
      rewardLabel = `${GEM_META[kind].name} T5`;
      break;
    }
    case 'reforge_5':
      nextState = {
        ...nextState,
        consumables: {
          ...nextState.consumables,
          reforgeCrystal: (nextState.consumables.reforgeCrystal ?? 0) + item.qty,
        },
      };
      break;
    case 'inner_art_dust_80':
      nextState = { ...nextState, innerArtDust: (nextState.innerArtDust ?? 0) + item.qty };
      break;
  }

  return { ok: true, state: nextState, item, rewardLabel };
}
