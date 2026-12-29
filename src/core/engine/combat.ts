import type {
  AbyssMilestoneDef,
  ActiveExpedition,
  BattleSimReport,
  CraftedItem,
  DungeonDef,
  DungeonDifficulty,
  EnemyCaste,
  EnemyDef,
  EnemyResistances,
  ExpeditionLogEntry,
  GameState,
  HeroComputedStats,
  HeroRoleId,
  MaterialId,
  SetId,
  SpiritGem,
  SquadFormationResult,
  SquadId,
  WorldBossMilestoneDef,
  WorldBossState,
} from '../types';
import {
  DUNGEON_DIFFICULTIES,
  DUNGEON_DIFFICULTY_MAP,
  DUNGEON_MAP,
  ENEMY_ARCHETYPE_MAP,
  ENEMY_CASTE_META,
  ENEMY_MAP,
  EVENT_MAP,
  HEROES,
  HERO_MAP,
  MARKET_EVENTS,
  PASS_XP_REWARDS,
  ROLE_MAP,
  SETS,
  SLOT_ORDER,
  getActiveBuffEffects,
  getActiveTitle,
  getAwakeningStatMultiplier,
  getTodayKey,
  randInt,
  uid,
} from './constants';
import { GEM_KINDS, createGem, getItemEffectiveStats } from './enhance';
import { getCodexGlobalBonus, getHeroMeridianInfo, getHeroPillBonus, getSquadArtifact } from './progression';
import { calcSectLegionBonus } from './skills';
import { runBattleSimulation } from './battleSim';

const HERO_ROLE_BONUSES: Record<
  string,
  { critDmg?: number; armorPen?: number; dmgRed?: number; acc?: number; eva?: number; bossDmg?: number }
> = {
  Vanguard: { dmgRed: 10, armorPen: 5 },
  Guardian: { dmgRed: 18, armorPen: 4 },
  Striker: { critDmg: 20, eva: 10, acc: 12 },
  Assassin: { critDmg: 28, eva: 14, acc: 16 },
  Phantom: { critDmg: 32, eva: 16, acc: 22 },
  Warlord: { armorPen: 12, bossDmg: 10, dmgRed: 6 },
  Sovereign: { armorPen: 18, bossDmg: 16, dmgRed: 10 },
  Lancer: { armorPen: 14, critDmg: 15, acc: 10 },
  Empress: { critDmg: 24, armorPen: 12, eva: 8 },
  Mystic: { acc: 18, dmgRed: 8, critDmg: 10 },
  Sage: { acc: 22, dmgRed: 10, armorPen: 8 },
  Archmage: { acc: 26, dmgRed: 12, critDmg: 16 },
};

/**
 * Rebalanced counter-stat resistance profiles aligned with v3.3.2 3-tier stat scaling:
 * - Dungeon T1-T2: 0% all (beginner-friendly)
 * - Dungeon T3: Anti-Crit 25%, Anti-Heal 15%, Zirah 15%, Hindaran 10%
 * - Dungeon T4: Anti-Crit 65%, Anti-Heal 40%, Zirah 30%, Hindaran 25%
 * - Dungeon T5: Anti-Crit 120%, Anti-Heal 75%, Zirah 50%, Hindaran 45%
 * - Abyss Floor 21+ & World Boss scale proportionally.
 */
export function getEnemyResistances(
  target:
    | { kind: 'dungeon'; tier: number }
    | { kind: 'abyss'; floor: number }
    | { kind: 'boss'; cycleId: number },
): EnemyResistances {
  if (target.kind === 'dungeon') {
    if (target.tier <= 2) return { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0 };
    if (target.tier === 3) return { critRes: 25, antiHeal: 15, dmgRed: 15, eva: 10 };
    if (target.tier === 4) return { critRes: 65, antiHeal: 40, dmgRed: 30, eva: 25 };
    return { critRes: 120, antiHeal: 75, dmgRed: 50, eva: 45 };
  }
  if (target.kind === 'abyss') {
    if (target.floor <= 20) return { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0 };
    const depth = target.floor - 20;
    const bossMult = target.floor % 10 === 0 ? 1.3 : target.floor % 5 === 0 ? 1.15 : 1.0;
    return {
      critRes: Math.round(Math.min(180, depth * 1.8 * bossMult)),
      antiHeal: Math.round(Math.min(120, depth * 1.15 * bossMult)),
      dmgRed: Math.round(Math.min(110, depth * 0.75 * bossMult)),
      eva: Math.round(Math.min(95, depth * 0.65 * bossMult)),
    };
  }
  const c = Math.max(1, target.cycleId);
  return {
    critRes: 20 + (c - 1) * 20,
    antiHeal: 12 + (c - 1) * 14,
    dmgRed: 10 + (c - 1) * 10,
    eva: 8 + (c - 1) * 8,
  };
}

export interface CounterStatCombatResult {
  netCrit: number;
  critChance: number;
  superCritBonusPct: number;
  effectiveEnemyDmgRed: number;
  armorShatterBonusPct: number;
  netHit: number;
  netLifesteal: number;
  combatMult: number;
  summaryLog: string;
}

/**
 * Evaluates 2+2 Squad Formation synergy / front-line exposure penalty for a party of Heroes:
 * - Exposed (0 front-line Tank/Fighter): +25% DMG taken penalty (0.85x effective CP).
 * - Blitz (3–4 DPS: Fighter/Assassin/Breaker & 0 Support/Controller): +25% CRIT DMG, -15% Raid Duration.
 * - Fortress (2+ Front-line & >=1 Support/Controller): +20% DMG Reduction, +25% Anti-Heal resistance.
 * - Balanced (>=1 Front + >=1 DPS + >=1 Support/Controller): +12% HP, +12% ATK, +10% DMG Reduction.
 */
export function evaluateSquadFormation(heroIds: string[]): SquadFormationResult {
  const heroes = heroIds.map((id) => HERO_MAP[id]).filter(Boolean);
  let frontCount = 0;
  let backCount = 0;
  let dpsCount = 0;
  let tacticalCount = 0;

  heroes.forEach((h) => {
    const role = ROLE_MAP[h.roleId];
    if (!role) return;
    if (role.position === 'front') frontCount += 1;
    else backCount += 1;
    if (h.roleId === 'fighter' || h.roleId === 'assassin' || h.roleId === 'breaker') dpsCount += 1;
    if (h.roleId === 'support' || h.roleId === 'controller') tacticalCount += 1;
  });

  if (heroes.length === 0) {
    return {
      id: 'standard',
      name: 'Regu Kosong',
      color: '#71717a',
      isPenalty: false,
      frontCount: 0,
      backCount: 0,
      dpsCount: 0,
      tacticalCount: 0,
      hpPct: 0,
      atkPct: 0,
      critDmgPct: 0,
      dmgRedPct: 0,
      antiHealResistPct: 0,
      raidSpeedPct: 0,
      dmgTakenPenaltyPct: 0,
      cpMult: 1,
      bonusLabel: 'Pilih Hero untuk mengaktifkan Formasi',
    };
  }

  if (frontCount === 0) {
    return {
      id: 'exposed',
      name: 'Baris Belakang Terekspos',
      color: '#fb7185',
      isPenalty: true,
      frontCount,
      backCount,
      dpsCount,
      tacticalCount,
      hpPct: 0,
      atkPct: 0,
      critDmgPct: 0,
      dmgRedPct: 0,
      antiHealResistPct: 0,
      raidSpeedPct: 0,
      dmgTakenPenaltyPct: 25,
      cpMult: 0.85,
      bonusLabel: 'Penalti: +25% DMG diterima (0 Garis Depan!)',
    };
  }

  if (dpsCount >= 3 && tacticalCount === 0) {
    return {
      id: 'blitz',
      name: 'Formasi Serbu Kilat',
      color: '#f97316',
      isPenalty: false,
      frontCount,
      backCount,
      dpsCount,
      tacticalCount,
      hpPct: 0,
      atkPct: 0,
      critDmgPct: 25,
      dmgRedPct: 0,
      antiHealResistPct: 0,
      raidSpeedPct: 15,
      dmgTakenPenaltyPct: 0,
      cpMult: 1.09,
      bonusLabel: '+25% CRIT DMG · -15% Durasi Raid',
    };
  }

  if (frontCount >= 2 && tacticalCount >= 1) {
    return {
      id: 'fortress',
      name: 'Formasi Benteng Besi',
      color: '#38bdf8',
      isPenalty: false,
      frontCount,
      backCount,
      dpsCount,
      tacticalCount,
      hpPct: 0,
      atkPct: 0,
      critDmgPct: 0,
      dmgRedPct: 20,
      antiHealResistPct: 25,
      raidSpeedPct: 0,
      dmgTakenPenaltyPct: 0,
      cpMult: 1.1,
      bonusLabel: '+20% Reduksi DMG · +25% Tahan Anti-Heal',
    };
  }

  if (frontCount >= 1 && dpsCount >= 1 && tacticalCount >= 1) {
    return {
      id: 'balanced',
      name: 'Formasi Seimbang',
      color: '#34d399',
      isPenalty: false,
      frontCount,
      backCount,
      dpsCount,
      tacticalCount,
      hpPct: 12,
      atkPct: 12,
      critDmgPct: 0,
      dmgRedPct: 10,
      antiHealResistPct: 0,
      raidSpeedPct: 0,
      dmgTakenPenaltyPct: 0,
      cpMult: 1.12,
      bonusLabel: '+12% HP · +12% ATK · +10% Reduksi DMG',
    };
  }

  return {
    id: 'standard',
    name: 'Formasi Standar',
    color: '#a1a1aa',
    isPenalty: false,
    frontCount,
    backCount,
    dpsCount,
    tacticalCount,
    hpPct: 0,
    atkPct: 0,
    critDmgPct: 0,
    dmgRedPct: 0,
    antiHealResistPct: 0,
    raidSpeedPct: 0,
    dmgTakenPenaltyPct: 0,
    cpMult: 1,
    bonusLabel: 'Susun Depan + DPS + Penopang untuk Formasi',
  };
}

/** Evaluates how well a squad's Roles counter the Archetypes present in an enemy wave/encounter */
export function evaluateRoleMatchup(
  heroIds: string[],
  enemyIds: string[],
): {
  matchupMult: number;
  recommendedRoles: HeroRoleId[];
  matchedRoles: HeroRoleId[];
  summary: string;
} {
  const squadRoles = new Set<HeroRoleId>(
    heroIds.map((id) => HERO_MAP[id]?.roleId).filter((r): r is HeroRoleId => Boolean(r)),
  );
  const roleScores = new Map<HeroRoleId, number>();
  enemyIds.forEach((eid) => {
    const enemy = ENEMY_MAP[eid];
    if (!enemy) return;
    const arch = ENEMY_ARCHETYPE_MAP[enemy.archetype];
    arch?.weakToRoles.forEach((r) => {
      roleScores.set(r, (roleScores.get(r) ?? 0) + 1);
    });
  });

  const recommendedRoles = Array.from(roleScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([r]) => r)
    .slice(0, 3);
  const matchedRoles = recommendedRoles.filter((r) => squadRoles.has(r));
  const bonusPct = Math.min(18, matchedRoles.length * 6);
  return {
    matchupMult: 1 + bonusPct / 100,
    recommendedRoles,
    matchedRoles,
    summary:
      matchedRoles.length > 0
        ? `Counter Role +${bonusPct}% (${matchedRoles.map((r) => ROLE_MAP[r].name).join(', ')})`
        : 'Tanpa Counter Role (+0%)',
  };
}

const ABYSS_BOSS_ROTATION = [
  'boss_crypt_iron',
  'boss_jade_pagoda',
  'boss_asura_abyss',
  'boss_dragon_sanctum',
  'boss_sovereign_void',
];

export interface AbyssFloorEncounter {
  floor: number;
  caste: EnemyCaste;
  casteLabel: string;
  leadEnemy: EnemyDef;
  escorts: { enemy: EnemyDef; count: number }[];
  recommendedRoles: HeroRoleId[];
  resistances: EnemyResistances;
}

/** Deterministic encounter generator for Infinite Abyss Tower (floor 1..∞) */
export function getAbyssFloorEncounter(floor: number): AbyssFloorEncounter {
  const f = Math.max(1, Math.floor(floor));
  const resistances = getEnemyResistances({ kind: 'abyss', floor: f });

  let caste: EnemyCaste;
  let leadEnemy: EnemyDef;
  const escorts: { enemy: EnemyDef; count: number }[] = [];

  if (f % 10 === 0) {
    caste = 'boss';
    const bossId = ABYSS_BOSS_ROTATION[Math.floor(f / 10 - 1) % ABYSS_BOSS_ROTATION.length];
    leadEnemy = ENEMY_MAP[bossId] ?? ENEMY_MAP.boss_asura_abyss;
    escorts.push(
      { enemy: ENEMY_MAP.mob_void_warden, count: 1 },
      { enemy: f % 20 === 0 ? ENEMY_MAP.mob_jade_golem : ENEMY_MAP.mob_blood_hexer, count: 2 },
    );
  } else if (f % 5 === 0) {
    caste = 'miniboss';
    leadEnemy = f >= 15 ? ENEMY_MAP.mob_void_warden : ENEMY_MAP.mob_jade_golem;
    escorts.push(
      { enemy: ENEMY_MAP.mob_blood_hexer, count: 1 },
      { enemy: ENEMY_MAP.mob_mist_assassin, count: 2 },
    );
  } else if (f % 2 === 0) {
    caste = 'elite';
    leadEnemy = f % 4 === 0 ? ENEMY_MAP.mob_jade_golem : ENEMY_MAP.mob_blood_hexer;
    escorts.push({ enemy: ENEMY_MAP.mob_iron_guard, count: 2 });
  } else {
    caste = 'minion';
    leadEnemy = f % 3 === 0 ? ENEMY_MAP.mob_mist_assassin : ENEMY_MAP.mob_iron_guard;
    escorts.push({
      enemy: leadEnemy.id === 'mob_iron_guard' ? ENEMY_MAP.mob_mist_assassin : ENEMY_MAP.mob_iron_guard,
      count: 2,
    });
  }

  const allEnemyIds = [leadEnemy.id, ...escorts.map((e) => e.enemy.id)];
  const { recommendedRoles } = evaluateRoleMatchup([], allEnemyIds);

  return {
    floor: f,
    caste,
    casteLabel: ENEMY_CASTE_META[caste].label,
    leadEnemy,
    escorts,
    recommendedRoles,
    resistances,
  };
}

/**
 * Evaluates all 4 RPG counter-stat pairs without capping raw hero stats at 100%:
 * 1) CRIT vs Anti-Crit (+ Crit DMG + Super Crit when netCrit > 100)
 * 2) Armor Pen vs Enemy DMG Reduction (+ Armor Shatter bonus when Pen > enemy dmgRed)
 * 3) Accuracy vs Enemy Evasion (clamped 25..100% hit rate)
 * 4) Lifesteal vs Anti-Heal (+ Squad DMG Reduction & Evasion sustain + Formation bonuses/penalties)
 */
export function evaluateSquadCounterStats(
  squadStats: HeroComputedStats[],
  enemy: EnemyResistances,
  formation?: SquadFormationResult,
): CounterStatCombatResult {
  const n = Math.max(1, squadStats.length);
  const avg = (pick: (s: HeroComputedStats) => number) =>
    squadStats.reduce((sum, s) => sum + pick(s), 0) / n;

  const avgCrit = avg((s) => s.crit);
  const avgCritDmg = avg((s) => s.critDmg) + (formation?.critDmgPct ?? 0);
  const avgArmorPen = avg((s) => s.armorPen);
  const avgDmgRed = avg((s) => s.dmgRed) + (formation?.dmgRedPct ?? 0);
  const avgAcc = avg((s) => s.acc);
  const avgEva = avg((s) => s.eva);
  const avgLifesteal = avg((s) => s.lifesteal);

  const netCrit = Math.max(0, Math.round(avgCrit - enemy.critRes));
  const critChance = Math.min(100, netCrit);
  const superCritBonusPct = netCrit > 100 ? Math.round((netCrit - 100) * 0.5) : 0;
  const critMult =
    1 + (critChance / 100) * (Math.max(0, avgCritDmg - 100) / 100) + superCritBonusPct / 100;

  const effectiveEnemyDmgRed = Math.max(0, Math.round(enemy.dmgRed - avgArmorPen));
  const armorShatterBonusPct =
    avgArmorPen > enemy.dmgRed ? Math.min(35, Math.round((avgArmorPen - enemy.dmgRed) * 0.35)) : 0;
  const penMult =
    Math.max(0.25, 1 - Math.min(75, effectiveEnemyDmgRed) / 100) * (1 + armorShatterBonusPct / 100);

  const netHit = Math.max(25, Math.min(100, Math.round(avgAcc - enemy.eva)));
  const hitMult = netHit / 100;

  const effectiveAntiHeal = Math.max(0, Math.round(enemy.antiHeal * (1 - (formation?.antiHealResistPct ?? 0) / 100)));
  const netLifesteal = Math.max(0, Math.round(avgLifesteal - effectiveAntiHeal));
  // Soft-cap effective combat dmgRed & eva at 75% so squads can never become 100% invincible
  const effectiveSquadDmgRed = Math.min(75, Math.max(0, avgDmgRed));
  const effectiveSquadEva = Math.min(75, Math.max(0, avgEva));
  const penaltyFactor = formation?.isPenalty ? 1 - formation.dmgTakenPenaltyPct / 100 : 1;
  const sustainMult =
    (1 +
      Math.min(0.65, netLifesteal / 110) +
      Math.min(0.55, effectiveSquadDmgRed / 135) +
      Math.min(0.42, effectiveSquadEva / 175)) *
    penaltyFactor;

  // Normalize slightly against early baseline (~1.08) so T1-T2 difficulty remains balanced
  const rawMult = critMult * penMult * hitMult * sustainMult;
  const hasResist = enemy.critRes > 0 || enemy.antiHeal > 0 || enemy.dmgRed > 0 || enemy.eva > 0;
  const combatMult = hasResist ? rawMult / 1.08 : Math.max(penaltyFactor * 0.85, rawMult / 1.08);

  const summaryLog = hasResist
    ? `Penembusan: Crit ${critChance}%${superCritBonusPct > 0 ? ` (+${superCritBonusPct}% Super)` : ''} · Hit ${netHit}% · Sisa Zirah ${effectiveEnemyDmgRed}% · Sustain +${netLifesteal}%`
    : `Serangan Bersih: Crit ${critChance}% (CritDMG ${Math.round(avgCritDmg)}%) · Hit ${netHit}%`;

  return {
    netCrit,
    critChance,
    superCritBonusPct,
    effectiveEnemyDmgRed,
    armorShatterBonusPct,
    netHit,
    netLifesteal,
    combatMult,
    summaryLog,
  };
}

export function getHeroAwakeningCost(stars: number): number {
  const table: Record<number, number> = { 1: 5, 2: 12, 3: 24, 4: 40 };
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
  const statMult = getAwakeningStatMultiplier(stars);
  const active = stars >= 2;
  const bonusScale = stars >= 5 ? 2.0 : stars >= 4 ? 1.5 : stars >= 3 ? 1.25 : 1.0;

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

export interface HeroStatsSharedContext {
  itemById: Map<string, CraftedItem>;
  codexBonus: ReturnType<typeof getCodexGlobalBonus>;
  legionBonus: ReturnType<typeof calcSectLegionBonus>;
  titleCpPct: number;
}

export function createHeroStatsSharedContext(state: GameState): HeroStatsSharedContext {
  return {
    itemById: new Map(state.inventory.map((it) => [it.id, it])),
    codexBonus: getCodexGlobalBonus(state),
    legionBonus: calcSectLegionBonus(state),
    titleCpPct: getActiveTitle(state)?.cpPct ?? 0,
  };
}

export function computeHeroStats(
  state: GameState,
  heroId: string,
  shared?: HeroStatsSharedContext,
): HeroComputedStats {
  const hero = HERO_MAP[heroId];
  const awk = getHeroAwakeningInfo(state, heroId);
  const roleBonus = HERO_ROLE_BONUSES[hero.role] ?? {};
  const loadout = state.heroLoadouts[heroId] ?? {};
  const itemById = shared ? shared.itemById : new Map(state.inventory.map((it) => [it.id, it]));

  const codexBonus = shared ? shared.codexBonus : getCodexGlobalBonus(state);
  const meridianInfo = getHeroMeridianInfo(state, heroId);
  const pillBonus = getHeroPillBonus(state, heroId);
  const legionBonus = shared ? shared.legionBonus : calcSectLegionBonus(state);
  const squadArt = getSquadArtifact(state, (hero.squadId ?? 1) as SquadId);
  const artStats = squadArt?.stats;

  // Raw (Base + Class Identity + Gear + Spirit Gems + Meridian + Permanent Pills + Sect Legion) before Parallel Awakening & Set Bonus
  let rawAtk = hero.baseStats.atk + meridianInfo.bonus.atk + pillBonus.atk;
  let rawDef = hero.baseStats.def + meridianInfo.bonus.def + pillBonus.def;
  let rawHp = hero.baseStats.hp + meridianInfo.bonus.hp + pillBonus.hp;
  let rawCrit = hero.baseStats.crit + legionBonus.critPct + (artStats?.crit ?? 0);
  let rawSpd = hero.baseStats.spd + (artStats?.spd ?? 0);
  let rawCritDmgBonus =
    (roleBonus.critDmg ?? 0) +
    codexBonus.critDmgPct +
    meridianInfo.bonus.critDmg +
    pillBonus.critDmg +
    legionBonus.critDmgPct +
    (artStats?.critDmg ?? 0);
  let rawArmorPen = (roleBonus.armorPen ?? 0) + codexBonus.armorPenPct + legionBonus.armorPenPct + (artStats?.armorPen ?? 0);
  let rawDmgRed = (roleBonus.dmgRed ?? 0) + pillBonus.dmgRed + legionBonus.dmgRedPct + (artStats?.dmgRed ?? 0);
  let rawAccBonus = (roleBonus.acc ?? 0) + legionBonus.accPct + (artStats?.acc ?? 0);
  let rawEva = 5 + (roleBonus.eva ?? 0);
  let rawBossDmg = awk.bossDmgPct + (roleBonus.bossDmg ?? 0) + (artStats?.bossDmg ?? 0);
  let rawLifesteal = pillBonus.lifesteal + legionBonus.lifestealPct + (artStats?.lifesteal ?? 0);

  const setCounts: Record<SetId, number> = {
    ironwolf: 0,
    jadesovereign: 0,
    crimsonasura: 0,
    celestialdragon: 0,
    voidphantom: 0,
    primordial: 0,
  };

  let gearAtkPct = 0;
  let gearDefPct = 0;
  let gearHpPct = 0;

  SLOT_ORDER.forEach((slot) => {
    const id = loadout[slot];
    if (!id) return;
    const item = itemById.get(id);
    if (!item) return;
    const s = getItemEffectiveStats(item);
    rawAtk += s.atk;
    rawDef += s.def;
    rawHp += s.hp;
    gearAtkPct += s.atkPct;
    gearDefPct += s.defPct;
    gearHpPct += s.hpPct;
    rawCrit += s.crit;
    rawSpd += s.spd;
    rawBossDmg += s.bossDmg;
    rawLifesteal += s.lifesteal;
    rawCritDmgBonus += s.critDmg;
    rawArmorPen += s.armorPen;
    rawDmgRed += s.dmgRed;
    rawAccBonus += s.acc;
    rawEva += s.eva;
    setCounts[item.setId] = (setCounts[item.setId] ?? 0) + 1;
  });

  let atkPct = gearAtkPct + codexBonus.atkPct + legionBonus.atkPct + (artStats?.atkPct ?? 0);
  let defPct = gearDefPct + codexBonus.defPct;
  let hpPct = gearHpPct + codexBonus.hpPct + legionBonus.hpPct + (artStats?.hpPct ?? 0);
  let spdPct = 0;
  let setCrit = 0;
  let setCritDmg = 0;
  let setBossDmg = 0;
  let setLifesteal = 0;
  let hpFlat = 0;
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
      hpFlat += b.hpFlat ?? 0;
      setCrit += b.critPct ?? 0;
      setCritDmg += b.critDmgPct ?? 0;
      spdPct += b.spdPct ?? 0;
      setBossDmg += b.bossDmgPct ?? 0;
      setLifesteal += b.lifestealPct ?? 0;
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

  // 3-Tier Parallel Awakening Scaling (v3.3.2):
  // - Tier 1 (ATK, DEF, HP): full Parallel Awakening Multiplier (1.00x .. 2.20x) alongside Set & Gear %
  // - Tier 2 (Crit DMG): Awakening adds significant burst Crit DMG (+50% per star above ★1 -> +200% at ★5)
  //   while Boss DMG is NOT multiplied by 2.20x!
  // - Tier 3 (Rate & Utility): small flat/gentle per-star Awakening bonuses (★5: +15% CRIT, +10% Pen, +15% Acc, +10% SPD)
  const awkMult = awk.statMult;
  const awkSteps = Math.max(0, awk.stars - 1); // 0..4
  const atk = Math.round(rawAtk * awkMult * (1 + atkPct / 100));
  const def = Math.round(rawDef * awkMult * (1 + defPct / 100));
  const hp = Math.round((rawHp * awkMult + hpFlat) * (1 + hpPct / 100));
  const spd = Math.round(rawSpd * (1 + (spdPct + awkSteps * 2.5) / 100));
  const crit = Math.round(rawCrit + setCrit + awkSteps * 3.75);
  const critDmg = Math.round(150 + rawCritDmgBonus + setCritDmg + awkSteps * 50);
  const armorPen = Math.round(rawArmorPen + awkSteps * 2.5);
  const dmgRed = Math.round(rawDmgRed);
  const acc = Math.round(100 + rawAccBonus + awkSteps * 3.75);
  const eva = Math.round(rawEva);
  const bossDmg = Math.round(rawBossDmg + setBossDmg);
  const lifesteal = Math.round(rawLifesteal + setLifesteal);
  const finalDmgPct = codexBonus.finalDmgPct + meridianInfo.bonus.finalDmgPct + legionBonus.finalDmgPct;

  const titleCpPct = shared ? shared.titleCpPct : (getActiveTitle(state)?.cpPct ?? 0);
  // Recalibrated balanced CP weights (Crit DMG, Pen, Acc, DmgRed, Eva, Final DMG contribute fairly alongside ATK/DEF/HP)
  const rawCp =
    atk * 3.1 +
    def * 2.4 +
    hp * 0.48 +
    Math.min(350, crit) * 16 +
    Math.max(0, critDmg - 150) * 9.5 +
    Math.min(200, armorPen) * 18 +
    Math.min(75, dmgRed) * 22 +
    Math.max(0, acc - 100) * 7 +
    Math.min(75, eva) * 18 +
    spd * 5.5 +
    Math.min(600, bossDmg) * 8 +
    Math.min(200, lifesteal) * 15;
  const cp = Math.round(rawCp * (1 + (titleCpPct + cpMultPct + finalDmgPct) / 100));

  const progressionTips = {
    codex: `Koleksi: +${codexBonus.atkPct}% ATK, +${codexBonus.hpPct}% HP, +${codexBonus.defPct}% DEF, +${codexBonus.critDmgPct}% CritDMG, +${codexBonus.armorPenPct}% Pen, +${codexBonus.finalDmgPct}% FinalDMG`,
    meridian: `Meridian (${meridianInfo.realmName}): +${meridianInfo.bonus.atk} ATK, +${meridianInfo.bonus.hp} HP, +${meridianInfo.bonus.def} DEF, +${meridianInfo.bonus.critDmg}% CritDMG, +${meridianInfo.bonus.finalDmgPct}% FinalDMG`,
    pills: `Pil Abadi: +${pillBonus.atk} ATK/+${pillBonus.critDmg}% CritDMG (${pillBonus.bladeCount}/30), +${pillBonus.hp} HP/+${pillBonus.lifesteal}% LS (${pillBonus.dragonCount}/30), +${pillBonus.def} DEF/+${pillBonus.dmgRed}% Red (${pillBonus.jadeCount}/30)`,
    artifact: squadArt
      ? `Pusaka Regu: ${squadArt.def.name} Lv.${squadArt.level} (${squadArt.def.battleEffectLabel})`
      : 'Pusaka Regu: Belum terpasang',
  };

  return {
    atk,
    def,
    hp,
    crit,
    critDmg,
    armorPen,
    dmgRed,
    acc,
    eva,
    spd,
    bossDmg,
    lifesteal,
    finalDmgPct,
    expeditionSpeedPct,
    rareDropPct,
    cp,
    progressionTips,
    activeSets,
  };
}

export function computeAllHeroStats(state: GameState): Record<string, HeroComputedStats> {
  const shared = createHeroStatsSharedContext(state);
  const out: Record<string, HeroComputedStats> = {};
  for (const h of HEROES) {
    out[h.id] = computeHeroStats(state, h.id, shared);
  }
  return out;
}

export function getTotalRosterCp(state: GameState): number {
  const shared = createHeroStatsSharedContext(state);
  return HEROES.reduce((sum, h) => sum + computeHeroStats(state, h.id, shared).cp, 0);
}

/** Checks if a given difficulty (Normal -> Hard -> Nightmare -> Hell) is unlocked on a dungeon */
export function getDungeonDifficultyUnlock(
  state: GameState,
  dungeonId: string,
  difficulty: DungeonDifficulty,
): { unlocked: boolean; prevClears: number; reqClears: number; prevDifficulty: DungeonDifficulty | null; prevLabel: string } {
  const def = DUNGEON_DIFFICULTY_MAP[difficulty] ?? DUNGEON_DIFFICULTY_MAP.normal;
  if (!def.prevDifficulty || def.reqPrevClears <= 0) {
    return { unlocked: true, prevClears: 0, reqClears: 0, prevDifficulty: null, prevLabel: '' };
  }
  const perDiff = state.dungeonClears?.[dungeonId] ?? {};
  const legacyNormal = state.clearedDungeons?.[dungeonId] ?? 0;
  const prevClears =
    def.prevDifficulty === 'normal'
      ? Math.max(perDiff.normal ?? 0, legacyNormal)
      : (perDiff[def.prevDifficulty] ?? 0);
  const prevDef = DUNGEON_DIFFICULTY_MAP[def.prevDifficulty];
  return {
    unlocked: prevClears >= def.reqPrevClears,
    prevClears,
    reqClears: def.reqPrevClears,
    prevDifficulty: def.prevDifficulty,
    prevLabel: prevDef.label,
  };
}

/** Computes scaled CP, 4 Counter-Stats, and gold ranges for a Dungeon at a chosen Difficulty */
export function getDungeonEffectiveStats(dungeon: DungeonDef, difficulty: DungeonDifficulty = 'normal') {
  const diffDef = DUNGEON_DIFFICULTY_MAP[difficulty] ?? DUNGEON_DIFFICULTY_MAP.normal;
  const baseRes = getEnemyResistances({ kind: 'dungeon', tier: dungeon.tier });
  const add = diffDef.counterAddPct;
  const resistances: EnemyResistances =
    add <= 0
      ? baseRes
      : {
          critRes: Math.round(baseRes.critRes + add),
          antiHeal: Math.round(baseRes.antiHeal + Math.round(add * 0.75)),
          dmgRed: Math.round(baseRes.dmgRed + Math.round(add * 0.45)),
          eva: Math.round(baseRes.eva + Math.round(add * 0.4)),
        };
  return {
    diffDef,
    recommendedCp: Math.round(dungeon.recommendedCp * diffDef.cpMult),
    resistances,
    goldMin: Math.round(dungeon.goldMin * diffDef.goldMult),
    goldMax: Math.round(dungeon.goldMax * diffDef.goldMult),
  };
}

export function buildExpedition(
  state: GameState,
  dungeonId: string,
  heroIds: string[],
  useQiPill = false,
  squadId: SquadId = 1,
  difficulty: DungeonDifficulty = 'normal',
): ActiveExpedition {
  const dungeon = DUNGEON_MAP[dungeonId];
  const unlock = getDungeonDifficultyUnlock(state, dungeonId, difficulty);
  const effDiff: DungeonDifficulty = unlock.unlocked ? difficulty : 'normal';
  const dStats = getDungeonEffectiveStats(dungeon, effDiff);

  const squadStats = heroIds.map((hid) => computeHeroStats(state, hid));
  const formation = evaluateSquadFormation(heroIds);
  const waveEnemyIds = (dungeon.encounterWaves ?? []).flatMap((w) => w.enemies.map((e) => e.enemyId));
  const matchup = evaluateRoleMatchup(heroIds, waveEnemyIds);
  const teamCp = squadStats.reduce((sum, st) => sum + st.cp, 0);
  const speedBonus = squadStats.reduce((sum, st) => sum + st.expeditionSpeedPct, 0) + formation.raidSpeedPct;
  const counter = evaluateSquadCounterStats(squadStats, dStats.resistances, formation);
  const effectiveCp = Math.round(
    teamCp * formation.cpMult * matchup.matchupMult * counter.combatMult * (useQiPill ? 1.2 : 1),
  );
  const ratio = effectiveCp / Math.max(1, dStats.recommendedCp);
  const baseChance = ratio >= 1 ? 78 + (ratio - 1) * 32 : 20 + ratio * 58;
  const winChance = Math.max(15, Math.min(99, Math.round(baseChance + (useQiPill ? 25 : 0))));
  const speedMult = state.automation?.raidSpeed === 2 ? 0.5 : 1;
  const durationSec = Math.max(8, Math.round(dungeon.durationSec * (1 - Math.min(0.5, speedBonus / 100)) * speedMult));

  const logs: ExpeditionLogEntry[] = [
    {
      atProgress: 5,
      text: `Regu [${formation.name}] memasuki ${dungeon.name} [${dStats.diffDef.label}]${useQiPill ? ' [Pil Qi +20% CP]' : ''} · ${matchup.summary}.`,
      kind: 'info',
    },
    { atProgress: 28, text: dungeon.waves[0], kind: 'info' },
    { atProgress: 56, text: `${dungeon.waves[1]} (${counter.summaryLog})`, kind: 'crit' },
    { atProgress: 84, text: dungeon.waves[2], kind: 'boss' },
  ];

  return {
    id: uid('exp'),
    dungeonId,
    difficulty: effDiff,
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
  const difficulty: DungeonDifficulty = exp.difficulty ?? 'normal';
  const dStats = getDungeonEffectiveStats(dungeon, difficulty);
  const diffDef = dStats.diffDef;
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const buffs = getActiveBuffEffects(state);
  let rareDropPct = (event.rareDropBonusPct ?? 0) + (buffs.luckActive ? 30 : 0);
  exp.heroIds.forEach((hid) => {
    rareDropPct += computeHeroStats(state, hid).rareDropPct;
  });

  // Real deterministic battleSim.ts determines Dungeon Victory (Skills, Qi Reactions, Pusaka & Qi Pill!)
  const heroStatsMap: Record<string, HeroComputedStats> = {};
  exp.heroIds.forEach((hid) => {
    heroStatsMap[hid] = computeHeroStats(state, hid);
  });
  const formation = evaluateSquadFormation(exp.heroIds);
  const waveEnemyIds = (dungeon.encounterWaves ?? []).flatMap((w) => w.enemies.map((e) => e.enemyId));
  const matchup = evaluateRoleMatchup(exp.heroIds, waveEnemyIds);
  const bossDef = ENEMY_MAP[dungeon.bossEnemyId] ?? ENEMY_MAP.boss_crypt_iron;
  const waveBaseHp = Math.max(1000, Math.round(dStats.recommendedCp * 3.8));
  const battleReport = runBattleSimulation({
    mode: 'dungeon',
    title: `${dungeon.name} [${diffDef.label}]`,
    state,
    heroIds: exp.heroIds,
    heroStatsMap,
    formationName: formation.name,
    formationHpPct: formation.hpPct,
    formationAtkPct: formation.atkPct,
    formationCritDmgPct: formation.critDmgPct,
    formationDmgRedPct: formation.dmgRedPct,
    formationAntiHealResistPct: formation.antiHealResistPct,
    formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
    matchupMult: matchup.matchupMult,
    enemyResistances: dStats.resistances,
    waves: [
      { label: 'Gelombang 1', enemyName: 'Kroco Penjaga', hp: Math.round(waveBaseHp * 0.45), atk: Math.round(dStats.recommendedCp * 0.09) },
      { label: 'Gelombang 2', enemyName: 'Pengawal Elit', hp: Math.round(waveBaseHp * 0.65), atk: Math.round(dStats.recommendedCp * 0.12) },
      { label: 'Boss Lantai', enemyName: bossDef.name, hp: Math.round(waveBaseHp * 1.15), atk: Math.round(dStats.recommendedCp * 0.16), shield: Math.round(waveBaseHp * 0.12), isBoss: true },
    ],
    useQiPill: exp.usedQiPill,
    seed: (exp.startedAt ^ (dungeon.tier * 9973)) >>> 0,
  });
  const won = battleReport.victory;

  const rewardMult = (won ? 1 : 0.4) * buffs.lootMult;
  const rewardGold = Math.round(randInt(dStats.goldMin, dStats.goldMax) * rewardMult);
  const rewardMaterials: Partial<Record<MaterialId, number>> = {};

  dungeon.drops.forEach((d) => {
    const chance = Math.min(1, d.chance * (1 + rareDropPct / 100));
    if (won ? Math.random() <= chance : Math.random() <= chance * 0.45) {
      rewardMaterials[d.materialId] = Math.max(1, Math.round(randInt(d.min, d.max) * diffDef.matMult * rewardMult));
    }
  });

  // Bonus Hero Shards, Difficulty-Scaled Spirit Gems, Skill Books, Abyss Coins, Reforge & Transfer Scrolls
  const rewardShards: { heroId: string; amount: number }[] = [];
  const rewardGems: SpiritGem[] = [];
  let rewardTickets = 0;
  let rewardSkillBooks = 0;
  let rewardAbyssCoins = 0;
  let rewardReforge = 0;
  let rewardTransferScrolls = 0;
  if (won) {
    const shardChance = Math.min(0.98, 0.35 + dungeon.tier * 0.14 + (buffs.luckActive ? 0.25 : 0));
    if (Math.random() <= shardChance) {
      const hid = exp.heroIds[randInt(0, exp.heroIds.length - 1)] ?? HEROES[0].id;
      rewardShards.push({ heroId: hid, amount: randInt(1, 1 + dungeon.tier + diffDef.minGemTierBoost) });
    }
    if (dungeon.tier >= 2 || difficulty !== 'normal') {
      const bookChance = Math.min(0.98, 0.28 + Math.max(0, dungeon.tier - 2) * 0.22 + diffDef.bookChanceBonus + (buffs.luckActive ? 0.2 : 0));
      if (Math.random() <= bookChance) {
        rewardSkillBooks = randInt(1, Math.max(1, dungeon.tier - 1 + diffDef.minGemTierBoost));
      }
    }

    // Difficulty-boosted Spirit Gem drops:
    // - Hell: T4–T5
    // - Nightmare: T3–T4
    // - Hard: base +1 tier (clamped 1..5)
    // - Normal: T2–T3 in T4, T3–T4 in T5, T1–T2 in T1–T3
    if (difficulty === 'hell') {
      if (Math.random() <= Math.min(0.99, 0.78 + (buffs.luckActive ? 0.18 : 0))) {
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.random() < 0.38 ? 5 : 4));
      }
      if (Math.random() <= 0.45) rewardReforge = randInt(1, 2);
      if (Math.random() <= 0.18) rewardTransferScrolls = 1;
    } else if (difficulty === 'nightmare') {
      if (Math.random() <= Math.min(0.98, 0.68 + (buffs.luckActive ? 0.2 : 0))) {
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.random() < 0.42 ? 4 : 3));
      }
    } else if (dungeon.tier >= 5) {
      const gemChance = Math.min(0.98, 0.65 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        const baseT = Math.random() < 0.42 ? 4 : 3;
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.min(5, baseT + diffDef.minGemTierBoost)));
      }
    } else if (dungeon.tier === 4) {
      const gemChance = Math.min(0.95, 0.55 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        const baseT = Math.random() < 0.45 ? 3 : 2;
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.min(5, baseT + diffDef.minGemTierBoost)));
      }
    } else {
      const gemChance = Math.min(0.92, 0.22 + dungeon.tier * 0.12 + diffDef.minGemTierBoost * 0.15 + (buffs.luckActive ? 0.25 : 0));
      if (Math.random() <= gemChance) {
        const baseT = dungeon.tier >= 3 ? 2 : 1;
        rewardGems.push(createGem(GEM_KINDS[randInt(0, GEM_KINDS.length - 1)], Math.min(5, baseT + diffDef.minGemTierBoost)));
      }
    }

    if (diffDef.abyssCoinsBonus > 0) {
      rewardAbyssCoins = Math.round(diffDef.abyssCoinsBonus * (1 + (dungeon.tier - 1) * 0.35));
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
    rewardSkillBooks,
    rewardAbyssCoins,
    rewardReforge,
    rewardTransferScrolls,
    battleReport,
    logs: [
      ...exp.logs,
      {
        atProgress: 100,
        text: won
          ? `Kemenangan [${diffDef.label}]! (${battleReport.reactionsTriggered} Reaksi Qi · ${battleReport.totalDamage.toLocaleString('id-ID')} DMG)${rewardAbyssCoins > 0 ? ` · +${rewardAbyssCoins} Koin Abyss` : ''}${rewardSkillBooks > 0 ? ` · +${rewardSkillBooks} Kitab` : ''}`
          : `Mundur taktis [${diffDef.label}]. Tim hanya menyelamatkan sebagian rampasan.`,
        kind: 'loot',
      },
    ],
  };
}

/**
 * Unified pure Expedition Claim helper (eliminates 3-way duplication across
 * handleClaimExpedition, handleClaimAllExpeditions, and Auto-Raid loop).
 */
export function applyExpeditionClaimPure(
  state: GameState,
  expeditionIds: string[],
  opts?: { isAutoRaid?: boolean; autoRaidDungeonId?: string },
): {
  state: GameState;
  claimedCount: number;
  goldSum: number;
  matCount: number;
  shardCount: number;
  gemCount: number;
} {
  const idSet = new Set(expeditionIds);
  const targets = state.expeditions.filter((e) => e.completed && idSet.has(e.id));
  if (targets.length === 0) {
    return { state, claimedCount: 0, goldSum: 0, matCount: 0, shardCount: 0, gemCount: 0 };
  }

  const nextMats = { ...state.materials };
  const nextAwk = { ...state.heroAwakening };
  const nextCleared = { ...state.clearedDungeons };
  const nextDungeonClears = { ...(state.dungeonClears ?? {}) };
  let nextGems = [...state.gems];
  let goldSum = 0;
  let matCount = 0;
  let shardCount = 0;
  let gemCount = 0;
  let booksSum = 0;
  let coinsSum = 0;
  let scrollsSum = 0;
  let reforgeSum = 0;
  let ticketsSum = 0;
  let lastReport = state.lastBattleReport;

  targets.forEach((exp) => {
    goldSum += exp.rewardGold ?? 0;
    booksSum += exp.rewardSkillBooks ?? 0;
    coinsSum += exp.rewardAbyssCoins ?? 0;
    scrollsSum += exp.rewardTransferScrolls ?? 0;
    reforgeSum += exp.rewardReforge ?? 0;
    ticketsSum += exp.rewardTickets ?? 0;
    if (exp.battleReport) lastReport = exp.battleReport;

    (Object.entries(exp.rewardMaterials ?? {}) as [MaterialId, number][]).forEach(([k, v]) => {
      nextMats[k] = (nextMats[k] ?? 0) + v;
      matCount += v;
    });
    (exp.rewardShards ?? []).forEach((sh) => {
      const cur = nextAwk[sh.heroId] ?? { stars: 1, shards: 0 };
      nextAwk[sh.heroId] = { ...cur, shards: cur.shards + sh.amount };
      shardCount += sh.amount;
    });
    if (exp.rewardGems?.length) {
      nextGems = [...exp.rewardGems, ...nextGems];
      gemCount += exp.rewardGems.length;
    }
    if (exp.won) {
      nextCleared[exp.dungeonId] = (nextCleared[exp.dungeonId] ?? 0) + 1;
      const diff: DungeonDifficulty = exp.difficulty ?? 'normal';
      const curDiffMap = { ...(nextDungeonClears[exp.dungeonId] ?? {}) };
      curDiffMap[diff] = (curDiffMap[diff] ?? 0) + 1;
      nextDungeonClears[exp.dungeonId] = curDiffMap;
    }
  });

  const today = getTodayKey();
  const baseMissions =
    state.dailyMissions.resetKey === today ? state.dailyMissions.missions : state.dailyMissions.missions;
  const missions = baseMissions.map((m) =>
    m.kind === 'expedition' && m.progress < m.target
      ? { ...m, progress: Math.min(m.target, m.progress + targets.length) }
      : m,
  );
  const xpGain = (opts?.isAutoRaid ? PASS_XP_REWARDS.autoRaid : PASS_XP_REWARDS.expedition) * targets.length;
  const totalXp = state.forgePass.xp + xpGain;
  const newPassLevel = Math.min(20, 1 + Math.floor(totalXp / 100));

  const nextState: GameState = {
    ...state,
    gold: state.gold + goldSum,
    skillBooks: (state.skillBooks ?? 0) + booksSum,
    abyssCoins: (state.abyssCoins ?? 0) + coinsSum,
    transferScrolls: (state.transferScrolls ?? 0) + scrollsSum,
    consumables: {
      ...state.consumables,
      reforgeCrystal: (state.consumables.reforgeCrystal ?? 0) + reforgeSum,
    },
    lastBattleReport: lastReport,
    materials: nextMats,
    heroAwakening: nextAwk,
    gems: nextGems,
    relicChest: { ...state.relicChest, tickets: state.relicChest.tickets + ticketsSum },
    clearedDungeons: nextCleared,
    dungeonClears: nextDungeonClears,
    expeditions: state.expeditions.filter((e) => !(e.completed && idSet.has(e.id))),
    raidSession: opts?.isAutoRaid
      ? {
          dungeonId: opts.autoRaidDungeonId ?? state.raidSession.dungeonId,
          runs: state.raidSession.runs + targets.length,
          totalGold: state.raidSession.totalGold + goldSum,
          totalMats: state.raidSession.totalMats + matCount,
          totalShards: state.raidSession.totalShards + shardCount,
          totalGems: state.raidSession.totalGems + gemCount,
        }
      : state.raidSession,
    dailyMissions: { ...state.dailyMissions, missions },
    forgePass: { ...state.forgePass, xp: totalXp, level: newPassLevel },
    stats: { ...state.stats, totalExpeditions: state.stats.totalExpeditions + targets.length },
  };

  return { state: nextState, claimedCount: targets.length, goldSum, matCount, shardCount, gemCount };
}

export function getAbyssFloorInfo(floor: number): {
  floor: number;
  isBoss: boolean;
  enemyName: string;
  enemyCp: number;
  rewardGold: number;
  rewardStones: number;
  rewardReforge: number;
  rewardStabilizer: number;
  rewardStarSeal: number;
  rewardAbyssCoins: number;
  rareMat?: MaterialId;
  rareQty?: number;
} {
  const isBoss = floor % 5 === 0;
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
    rewardStarSeal: isBoss && floor % 10 === 0 ? 1 : 0,
    rewardAbyssCoins: isBoss ? 16 + Math.floor(floor / 2) : 5 + Math.floor(floor / 5),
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
  rewardStarSeal: number;
  rareMat?: MaterialId;
  rareQty?: number;
  rewardShards: { heroId: string; amount: number }[];
  rewardTicket: number;
  rewardSkillBooks: number;
  rewardAbyssCoins: number;
  battleReport: BattleSimReport;
} {
  const info = getAbyssFloorInfo(floor);
  const encounter = getAbyssFloorEncounter(floor);
  const squadStats = heroIds.map((hid) => computeHeroStats(state, hid));
  const heroStatsMap: Record<string, HeroComputedStats> = {};
  heroIds.forEach((hid, idx) => {
    heroStatsMap[hid] = squadStats[idx];
  });
  const formation = evaluateSquadFormation(heroIds);
  const matchup = evaluateRoleMatchup(heroIds, [
    encounter.leadEnemy.id,
    ...encounter.escorts.map((e) => e.enemy.id),
  ]);
  let teamCp = 0;
  let teamBossDmg = 0;
  let abyssPassivePct = 0;
  heroIds.forEach((hid, idx) => {
    const s = squadStats[idx];
    const awk = getHeroAwakeningInfo(state, hid);
    teamCp += s.cp;
    teamBossDmg += s.bossDmg;
    abyssPassivePct += awk.abyssCpPct;
  });

  const counter = evaluateSquadCounterStats(squadStats, encounter.resistances, formation);
  const effectiveTeamCp = Math.round(
    teamCp *
      formation.cpMult *
      matchup.matchupMult *
      counter.combatMult *
      (1 + abyssPassivePct / 100) *
      (useQiPill ? 1.2 : 1) *
      (info.isBoss ? 1 + Math.min(0.8, teamBossDmg / 100) : 1),
  );
  // Real deterministic 0.5s battle timeline simulation determines Abyss Floor Victory!
  const escortWaveHp = Math.max(700, Math.round(info.enemyCp * 2.6));
  const leadWaveHp = Math.max(1300, Math.round(info.enemyCp * (info.isBoss ? 7.8 : 5.4)));
  const battleReport = runBattleSimulation({
    mode: 'abyss',
    title: `Menara Abyss Lt.${floor} — ${encounter.leadEnemy.name}`,
    state,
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
    enemyResistances: encounter.resistances,
    waves: [
      {
        label: 'Pengawal Lantai',
        enemyName: encounter.escorts.map((e) => `${e.enemy.name} ×${e.count}`).join(' & '),
        hp: escortWaveHp,
        atk: Math.round(info.enemyCp * 0.1),
      },
      {
        label: `${encounter.casteLabel} Lt.${floor}`,
        enemyName: encounter.leadEnemy.name,
        hp: leadWaveHp,
        atk: Math.round(info.enemyCp * (info.isBoss ? 0.16 : 0.13)),
        shield: info.isBoss ? Math.round(leadWaveHp * 0.15) : 0,
        isBoss: info.isBoss,
      },
    ],
    useQiPill,
    abyssBonusPct: abyssPassivePct,
    seed: ((floor * 2654435761) ^ Math.round(teamCp)) >>> 0,
  });
  const won = battleReport.victory;
  const isFirstClear = won && floor > state.abyssTower.highestFloor;

  const rewardShards: { heroId: string; amount: number }[] = [];
  if (won && (info.isBoss || isFirstClear)) {
    const hid = heroIds[randInt(0, heroIds.length - 1)] ?? HEROES[0].id;
    rewardShards.push({ heroId: hid, amount: info.isBoss ? 4 : 1 });
  }
  const rewardSkillBooks = won ? (isFirstClear && info.isBoss ? 3 : info.isBoss ? 2 : isFirstClear ? 1 : 0) : 0;

  const names = heroIds.map((h) => HERO_MAP[h].name).join(', ');
  const logs = [
    `[${encounter.casteLabel} · ${encounter.leadEnemy.name} Lt.${floor}] Regu [${formation.name}] (${names})${useQiPill ? ' [Pil Qi]' : ''} — CP ${effectiveTeamCp.toLocaleString('id-ID')} vs ${info.enemyCp.toLocaleString('id-ID')}.`,
    `Simulasi (${battleReport.durationSec}d): ${battleReport.totalDamage.toLocaleString('id-ID')} DMG · ${battleReport.reactionsTriggered} Reaksi Qi · ${matchup.summary}.`,
    `Ronde Akhir: ${counter.summaryLog}.`,
    won
      ? `VICTORY! ${encounter.leadEnemy.name} tumbang.${isFirstClear ? ' [FIRST CLEAR BONUS!]' : ''}${rewardSkillBooks > 0 ? ` +${rewardSkillBooks} Kitab Jurus` : ''}`
      : `DEFEAT! Regu dipaksa mundur dari Lantai ${floor}. Tingkatkan Jurus/Gear/Formasi atau gunakan Pil Qi!`,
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
    rewardStarSeal: isFirstClear ? info.rewardStarSeal : 0,
    rareMat: isFirstClear ? info.rareMat : undefined,
    rareQty: isFirstClear ? info.rareQty : 0,
    rewardShards,
    rewardTicket: isFirstClear && info.isBoss ? 1 : 0,
    rewardSkillBooks,
    rewardAbyssCoins: won ? Math.round(info.rewardAbyssCoins * (isFirstClear ? 1.5 : 1)) : 0,
    battleReport,
  };
}

/** Permanent Abyss Floor Milestones (every 25 floors: 25..200) */
export const ABYSS_FLOOR_MILESTONES: AbyssMilestoneDef[] = [
  { floor: 25, label: 'Penakluk Lt.25', abyssCoins: 80, starSeal: 1, skillBooks: 4, transferScrolls: 1, gold: 2500 },
  { floor: 50, label: 'Master Abyss Lt.50', abyssCoins: 160, starSeal: 2, skillBooks: 8, transferScrolls: 2, gold: 6000 },
  { floor: 75, label: 'Tetua Menara Lt.75', abyssCoins: 260, starSeal: 2, skillBooks: 12, transferScrolls: 2, gold: 12000 },
  { floor: 100, label: 'Kaisar Abyss Lt.100', abyssCoins: 420, starSeal: 3, skillBooks: 18, transferScrolls: 3, gold: 25000 },
  { floor: 125, label: 'Legenda Jurang Lt.125', abyssCoins: 600, starSeal: 4, skillBooks: 24, transferScrolls: 3, gold: 45000 },
  { floor: 150, label: 'Dewa Menara Lt.150', abyssCoins: 850, starSeal: 5, skillBooks: 32, transferScrolls: 4, gold: 75000 },
  { floor: 200, label: 'Sovereign Abadi Lt.200', abyssCoins: 1400, starSeal: 8, skillBooks: 50, transferScrolls: 6, gold: 150000 },
];

export function getAbyssDailySweepPreview(state: GameState, todayKey: string = getTodayKey()) {
  const maxFloor = Math.max(0, state.abyssTower.highestFloor ?? 0);
  const alreadyClaimed = state.lastAbyssSweepDate === todayKey;
  const canSweep = maxFloor >= 1 && !alreadyClaimed;
  const effectiveFloor = Math.max(1, maxFloor);
  return {
    maxFloor,
    alreadyClaimed,
    canSweep,
    abyssCoins: 12 + effectiveFloor * 3,
    skillBooks: Math.max(1, 1 + Math.floor(effectiveFloor / 15)),
    gold: 300 + effectiveFloor * 120,
    enhanceStones: 3 + Math.floor(effectiveFloor / 5),
  };
}

export function claimAbyssDailySweepPure(
  state: GameState,
  todayKey: string = getTodayKey(),
):
  | { ok: false; error: string }
  | { ok: true; state: GameState; abyssCoins: number; skillBooks: number; gold: number; enhanceStones: number } {
  const preview = getAbyssDailySweepPreview(state, todayKey);
  if (preview.maxFloor < 1) {
    return { ok: false, error: 'Taklukkan minimal Lantai 1 Menara Abyss untuk membuka Sapu Harian!' };
  }
  if (preview.alreadyClaimed) {
    return { ok: false, error: 'Sapu Harian Menara Abyss sudah diklaim hari ini (reset pukul 00:00).' };
  }
  return {
    ok: true,
    abyssCoins: preview.abyssCoins,
    skillBooks: preview.skillBooks,
    gold: preview.gold,
    enhanceStones: preview.enhanceStones,
    state: {
      ...state,
      gold: state.gold + preview.gold,
      abyssCoins: (state.abyssCoins ?? 0) + preview.abyssCoins,
      skillBooks: (state.skillBooks ?? 0) + preview.skillBooks,
      materials: {
        ...state.materials,
        enhance_stone: (state.materials.enhance_stone ?? 0) + preview.enhanceStones,
      },
      lastAbyssSweepDate: todayKey,
    },
  };
}

export function getClaimableAbyssMilestones(state: GameState): AbyssMilestoneDef[] {
  const maxFloor = state.abyssTower.highestFloor ?? 0;
  const claimed = new Set(state.claimedAbyssMilestones ?? []);
  return ABYSS_FLOOR_MILESTONES.filter((m) => maxFloor >= m.floor && !claimed.has(m.floor));
}

export function claimAbyssMilestonePure(
  state: GameState,
  floor: number,
): { ok: false; error: string } | { ok: true; state: GameState; milestone: AbyssMilestoneDef } {
  const milestone = ABYSS_FLOOR_MILESTONES.find((m) => m.floor === floor);
  if (!milestone) return { ok: false, error: 'Milestone lantai tidak ditemukan.' };
  if ((state.abyssTower.highestFloor ?? 0) < floor) {
    return { ok: false, error: `Taklukkan Lantai ${floor} terlebih dahulu.` };
  }
  const claimed = state.claimedAbyssMilestones ?? [];
  if (claimed.includes(floor)) {
    return { ok: false, error: `Milestone Lantai ${floor} sudah diklaim.` };
  }
  return {
    ok: true,
    milestone,
    state: {
      ...state,
      gold: state.gold + milestone.gold,
      abyssCoins: (state.abyssCoins ?? 0) + milestone.abyssCoins,
      skillBooks: (state.skillBooks ?? 0) + milestone.skillBooks,
      transferScrolls: (state.transferScrolls ?? 0) + milestone.transferScrolls,
      consumables: {
        ...state.consumables,
        starSeal: (state.consumables.starSeal ?? 0) + milestone.starSeal,
      },
      claimedAbyssMilestones: [...claimed, floor],
    },
  };
}

export function claimAllAbyssMilestonesPure(state: GameState): {
  state: GameState;
  claimedCount: number;
  abyssCoins: number;
  starSeal: number;
  skillBooks: number;
  transferScrolls: number;
  gold: number;
} {
  const list = getClaimableAbyssMilestones(state);
  let next = state;
  let abyssCoins = 0;
  let starSeal = 0;
  let skillBooks = 0;
  let transferScrolls = 0;
  let gold = 0;
  list.forEach((m) => {
    const r = claimAbyssMilestonePure(next, m.floor);
    if (r.ok) {
      next = r.state;
      abyssCoins += m.abyssCoins;
      starSeal += m.starSeal;
      skillBooks += m.skillBooks;
      transferScrolls += m.transferScrolls;
      gold += m.gold;
    }
  });
  return { state: next, claimedCount: list.length, abyssCoins, starSeal, skillBooks, transferScrolls, gold };
}

/** 6-tier World Boss Cycle Damage Milestones scaled cleanly per cycle barHp */
export function getWorldBossMilestones(boss: WorldBossState): WorldBossMilestoneDef[] {
  const bar = Math.max(10_000, boss.barHp ?? Math.round(boss.maxHp / 10));
  const fmt = (n: number) =>
    n >= 1_000_000_000
      ? `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`
      : n >= 1_000_000
        ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
        : `${Math.round(n / 1_000)}K`;
  const mults = [0.5, 2, 6, 15, 40, 100];
  const rewards = [
    { bossMedals: 8, skillBooks: 1, starSeal: 0, gold: 800 },
    { bossMedals: 14, skillBooks: 2, starSeal: 0, gold: 1800 },
    { bossMedals: 22, skillBooks: 3, starSeal: 1, gold: 3500 },
    { bossMedals: 34, skillBooks: 5, starSeal: 1, gold: 6500 },
    { bossMedals: 50, skillBooks: 8, starSeal: 2, gold: 12000 },
    { bossMedals: 75, skillBooks: 12, starSeal: 3, gold: 25000 },
  ];
  return mults.map((m, idx) => {
    const threshold = Math.round((bar * m) / 1000) * 1000;
    const r = rewards[idx];
    return {
      id: `wb_m${idx + 1}`,
      label: fmt(threshold),
      threshold,
      ...r,
    };
  });
}

export function claimWorldBossMilestonePure(
  state: GameState,
  milestoneId: string,
): { ok: false; error: string } | { ok: true; state: GameState; milestone: WorldBossMilestoneDef } {
  const boss = state.worldBoss;
  const ms = getWorldBossMilestones(boss).find((m) => m.id === milestoneId);
  if (!ms) return { ok: false, error: 'Milestone World Boss tidak ditemukan.' };
  const best = Math.max(boss.bestDamage ?? 0, boss.playerDamage ?? 0);
  if (best < ms.threshold) {
    return { ok: false, error: `Rekor damage belum mencapai ${ms.threshold.toLocaleString('id-ID')}.` };
  }
  const claimed = boss.claimedMilestones ?? [];
  if (claimed.includes(milestoneId)) {
    return { ok: false, error: 'Milestone ini sudah diklaim pada siklus ini.' };
  }
  return {
    ok: true,
    milestone: ms,
    state: {
      ...state,
      gold: state.gold + ms.gold,
      bossMedals: (state.bossMedals ?? 0) + ms.bossMedals,
      skillBooks: (state.skillBooks ?? 0) + ms.skillBooks,
      consumables: {
        ...state.consumables,
        starSeal: (state.consumables.starSeal ?? 0) + ms.starSeal,
      },
      worldBoss: {
        ...boss,
        claimedMilestones: [...claimed, milestoneId],
      },
    },
  };
}

export function claimAllWorldBossMilestonesPure(state: GameState): {
  state: GameState;
  claimedCount: number;
  bossMedals: number;
  skillBooks: number;
  starSeal: number;
  gold: number;
} {
  const boss = state.worldBoss;
  const best = Math.max(boss.bestDamage ?? 0, boss.playerDamage ?? 0);
  const claimedSet = new Set(boss.claimedMilestones ?? []);
  const ready = getWorldBossMilestones(boss).filter((m) => best >= m.threshold && !claimedSet.has(m.id));
  let next = state;
  let bossMedals = 0;
  let skillBooks = 0;
  let starSeal = 0;
  let gold = 0;
  ready.forEach((m) => {
    const r = claimWorldBossMilestonePure(next, m.id);
    if (r.ok) {
      next = r.state;
      bossMedals += m.bossMedals;
      skillBooks += m.skillBooks;
      starSeal += m.starSeal;
      gold += m.gold;
    }
  });
  return { state: next, claimedCount: ready.length, bossMedals, skillBooks, starSeal, gold };
}

/** Pure World Boss 60-second Unlimited HP Multi-Bar Simulation (Opsi A: Best Record) */
export function calcWorldBossDamage(
  state: GameState,
  heroIds: string[],
  rng: () => number = Math.random,
  useQiPill = false,
): {
  damage: number;
  barsBroken: number;
  maxEnragePhase: number;
  survived: boolean;
  counter: CounterStatCombatResult;
  formation: SquadFormationResult;
  battleReport: BattleSimReport;
} {
  const squadStats = heroIds.map((hid) => computeHeroStats(state, hid));
  const heroStatsMap: Record<string, HeroComputedStats> = {};
  heroIds.forEach((hid, idx) => {
    heroStatsMap[hid] = squadStats[idx];
  });
  const formation = evaluateSquadFormation(heroIds);
  const matchup = evaluateRoleMatchup(heroIds, ['boss_tian_mo']);
  const enemyRes = getEnemyResistances({ kind: 'boss', cycleId: state.worldBoss.cycleId });
  const counter = evaluateSquadCounterStats(squadStats, enemyRes, formation);
  const barHp = Math.max(10_000, state.worldBoss.barHp ?? Math.round(state.worldBoss.maxHp / 10));

  // Apply Hero Awakening World Boss team passive INSIDE battleSim so heroSummaries sum === totalDamage!
  let passiveBossMult = 0;
  heroIds.forEach((hid) => {
    passiveBossMult += getHeroAwakeningInfo(state, hid).bossDmgPct;
  });

  const battleReport = runBattleSimulation({
    mode: 'boss',
    title: `${state.worldBoss.name} (Siklus #${state.worldBoss.cycleId} · Unlimited 60d)`,
    state,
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
    enemyResistances: enemyRes,
    waves: [
      {
        label: 'World Boss Unlimited HP',
        enemyName: state.worldBoss.name,
        hp: barHp,
        atk: Math.round(135 * (1 + (state.worldBoss.cycleId - 1) * 0.22)),
        shield: Math.round(barHp * 0.12),
        isBoss: true,
      },
    ],
    useQiPill,
    unlimitedHp: true,
    barHp,
    teamBossDmgBonusPct: passiveBossMult,
    rng,
    maxDurationSec: 60,
  });

  const totalDamage = Math.max(1, battleReport.totalDamage);
  const barsBroken = Math.max(battleReport.barsBroken ?? 0, Math.floor(totalDamage / barHp));
  const maxEnragePhase = Math.max(battleReport.maxEnragePhase ?? 0, barsBroken);
  battleReport.barsBroken = barsBroken;
  battleReport.maxEnragePhase = maxEnragePhase;
  return {
    damage: totalDamage,
    barsBroken,
    maxEnragePhase,
    survived: Boolean(battleReport.survived),
    counter,
    formation,
    battleReport,
  };
}

/** Controlled linear World Boss scaling with Multi-Bar Unlimited HP & Rival Best-Record scaling */
export function createInitialWorldBoss(cycleId = 1, scaleCp = 0): WorldBossState {
  const names = [
    { name: 'Tian Mo — Iblis Langit', title: 'Penguasa Gerhana Merah' },
    { name: 'Chi Yan — Naga Bara', title: 'Penjaga Tungku Abadi' },
    { name: 'Xue Wang — Raja Abyss', title: 'Pemakan Pedang Pusaka' },
  ];
  const pick = names[(cycleId - 1) % names.length];
  const cycleScale = 1 + Math.max(0, cycleId - 1) * 0.35;
  const maxHp = Math.max(5_000_000, Math.round(5_000_000 * cycleScale), Math.round(scaleCp * 80));
  const barHp = Math.max(10_000, Math.round(Math.max(800, scaleCp) * 12 * (1 + (cycleId - 1) * 0.15)));
  const rivalBase = Math.max(1, barHp / 15_000);
  return {
    cycleId,
    name: pick.name,
    title: pick.title,
    maxHp,
    currentHp: barHp,
    barHp,
    endsAt: Date.now() + 30 * 60 * 1000,
    attacksLeft: 3,
    maxAttacks: 3,
    playerDamage: 0,
    bestDamage: 0,
    claimedMilestones: [],
    maxEnragePhase: 0,
    barsBroken: 0,
    claimedCycle: false,
    rivalDamages: [
      { name: 'Sekte Kunlun', sect: 'Gunung Suci', damage: Math.round(240_000 * rivalBase) },
      { name: 'Bengkel Naga Hitam', sect: 'Utara', damage: Math.round(150_000 * rivalBase) },
      { name: 'Paviliun Giok', sect: 'Timur', damage: Math.round(88_000 * rivalBase) },
      { name: 'Lembah Besi', sect: 'Barat', damage: Math.round(35_000 * rivalBase) },
    ],
  };
}

export { DUNGEON_DIFFICULTIES };
