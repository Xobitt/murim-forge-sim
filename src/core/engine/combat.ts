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
  SquadSnapshotV1,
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
  HERO_AWAKENING_SHARD_COSTS,
  HERO_MAP,
  MARKET_EVENTS,
  MAX_HERO_STARS,
  PASS_XP_REWARDS,
  ROLE_MAP,
  SETS,
  SLOT_ORDER,
  getActiveBuffEffects,
  getActiveTitle,
  getAwakeningStatMultiplier,
  getSectTechBonusesPure,
  getTodayKey,
  randInt,
  uid,
} from './constants';
import { GEM_KINDS, createGem, getItemEffectiveStats, getItemPowerScoreForRole } from './enhance';
import { computeHeroGemFormationSummary } from './gemFormations';
import { getHeroEquippedInnerArt, getInnerArtComputedValues } from './innerArts';
import {
  COMBAT_EFFECTIVE_CAPS,
  canHeroEquipItem,
  computeRoleNormalizedCp,
  computeStatOverflowBonuses,
  getHeroDamagePath,
  getRoleCombatProfile,
} from './roleStats';
import { getCodexGlobalBonus, getHeroMeridianInfo, getHeroPillBonus, getSquadArtifact } from './progression';
import { getHeroSkillLevels } from './skills';
import { evaluateSquadSynergiesPure, getSquadFrontHeroIds, getSquadSlots } from './squads';
import { runBattleSimulation, type BattleWaveUnitSpec } from './battleSim';
import { incrementQuestProgressPure } from './quests';

/**
 * Recalibrated v3.5.5 Part 1 Counter-Stat Resistance Profiles (aligned with Hard Caps):
 * - Dungeon T1-T2: 0% all (beginner-friendly)
 * - Dungeon T3: Anti-Crit 15%, Anti-Heal 8%, Zirah 12%, Hindaran 8%
 * - Dungeon T4: Anti-Crit 30%, Anti-Heal 15%, Zirah 22%, Hindaran 15%
 * - Dungeon T5: Anti-Crit 45%, Anti-Heal 22%, Zirah 35%, Hindaran 22%
 * - Abyss Lt.21+ & World Boss stay strictly fair under capped Hero CRIT (100%) & Lifesteal (25%).
 */
export function getEnemyResistances(
  target:
    | { kind: 'dungeon'; tier: number }
    | { kind: 'abyss'; floor: number }
    | { kind: 'boss'; cycleId: number },
): EnemyResistances {
  if (target.kind === 'dungeon') {
    if (target.tier <= 2) return { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 0, acc: 0 };
    if (target.tier === 3) return { critRes: 15, antiHeal: 8, dmgRed: 12, eva: 8, armorPen: 10, acc: 8 };
    if (target.tier === 4) return { critRes: 30, antiHeal: 15, dmgRed: 22, eva: 15, armorPen: 20, acc: 16 };
    return { critRes: 45, antiHeal: 22, dmgRed: 35, eva: 22, armorPen: 30, acc: 24 };
  }
  if (target.kind === 'abyss') {
    if (target.floor <= 20) return { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 0, acc: 0 };
    const depth = target.floor - 20;
    const bossMult = target.floor % 10 === 0 ? 1.2 : target.floor % 5 === 0 ? 1.1 : 1.0;
    return {
      critRes: Math.round(Math.min(55, depth * 0.45 * bossMult)),
      antiHeal: Math.round(Math.min(30, depth * 0.25 * bossMult)),
      dmgRed: Math.round(Math.min(45, depth * 0.35 * bossMult)),
      eva: Math.round(Math.min(28, depth * 0.22 * bossMult)),
      armorPen: Math.round(Math.min(40, depth * 0.3 * bossMult)),
      acc: Math.round(Math.min(30, depth * 0.24 * bossMult)),
    };
  }
  const c = Math.max(1, target.cycleId);
  return {
    critRes: Math.min(45, 15 + (c - 1) * 6),
    antiHeal: Math.min(25, 8 + (c - 1) * 4),
    dmgRed: Math.min(35, 10 + (c - 1) * 5),
    eva: Math.min(20, 5 + (c - 1) * 3),
    armorPen: Math.min(40, 15 + (c - 1) * 5),
    acc: Math.min(30, 10 + (c - 1) * 4),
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
 * Evaluates 6-Slot Squad Frontline Guard & Active Synergy Summary (v3.6.2 Single-Source Synergy):
 * - Removes legacy 4-slot hidden buff stacking (Formasi Seimbang / Benteng Besi / Serbu Kilat).
 * - All positive squad stats come cleanly from ONE door: `evaluateSquadSynergiesPure` (Harmoni Enam Jalan,
 *   6 Non-Stacking Role Synergies, & 3 Great Murim Factions 2/4/6) inside `computeHeroStats`!
 * - Preserves frontline tactical positioning check: 0 Frontline Tank/Fighter in slots 0..2 triggers
 *   `Baris Belakang Terekspos` (+25% DMG taken penalty, 0.85× effective CP).
 */
export function evaluateSquadFormation(
  heroIds: string[],
  frontHeroIds?: string[],
): SquadFormationResult {
  const heroes = heroIds.map((id) => HERO_MAP[id]).filter(Boolean);
  const frontSet = frontHeroIds ? new Set(frontHeroIds) : null;
  let frontCount = 0;
  let backCount = 0;
  let dpsCount = 0;
  let tacticalCount = 0;

  heroes.forEach((h) => {
    const role = ROLE_MAP[h.roleId];
    if (!role) return;
    // A frontline Tank/Fighter ONLY counts as defending the front line if actually placed in slots 0..2 (Depan 1–3)!
    const isEffectiveFront = frontSet
      ? frontSet.has(h.id) && role.position === 'front'
      : role.position === 'front';
    if (isEffectiveFront) frontCount += 1;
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
      bonusLabel: 'Pilih Pendekar untuk mengaktifkan Sinergi 6-Slot',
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

  const syn = evaluateSquadSynergiesPure(heroIds);
  const activeTags: string[] = [
    ...syn.roleSynergies.map((r) => r.name),
    ...syn.factionSynergies.map((f) => `${f.shortName} (${f.tier}/6)`),
  ];
  const primaryName =
    syn.roleSynergies[0]?.name ??
    (syn.factionSynergies[0] ? `${syn.factionSynergies[0].shortName} (${syn.factionSynergies[0].tier}/6)` : 'Garis Depan Aman');
  const primaryColor = syn.roleSynergies[0]?.color ?? syn.factionSynergies[0]?.color ?? '#34d399';
  const bonusLabel =
    activeTags.length > 0
      ? `Sinergi Aktif: ${activeTags.join(' · ')}`
      : 'Garis Depan Aman · Susun 6 Role / 2+ Role Sama / 2-4-6 Faksi untuk Sinergi';

  return {
    id: activeTags.length > 0 ? 'balanced' : 'standard',
    name: primaryName,
    color: primaryColor,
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
    bonusLabel,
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
  const netLifesteal = Math.min(COMBAT_EFFECTIVE_CAPS.lifesteal, Math.max(0, Math.round(avgLifesteal - effectiveAntiHeal)));
  const effectiveSquadDmgRed = Math.min(
    COMBAT_EFFECTIVE_CAPS.dmgRed,
    Math.max(0, avgDmgRed - (enemy.armorPen ?? 0)),
  );
  const effectiveSquadEva = Math.min(
    COMBAT_EFFECTIVE_CAPS.eva,
    Math.max(0, avgEva - (enemy.acc ?? 0)),
  );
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
  const s = Math.max(0, Math.floor(stars));
  if (s >= MAX_HERO_STARS) return 0;
  return HERO_AWAKENING_SHARD_COSTS[s] ?? 999;
}

export interface SquadAwakeningAuraBonus {
  defPct: number;
  dmgRedPct: number;
  atkPct: number;
  lifestealPct: number;
  critDmgPct: number;
  critPct: number;
  skillDmgPct: number;
  armorPenPct: number;
  effectAccPct: number;
  qiGainPct: number;
  hpPct: number;
  healingPowerPct: number;
}

/** ★4 Squad Awakening Aura: every squadmate at ★4+ buffs all 4 members of their assigned squad */
export function calcSquadAwakeningAura(state: GameState, heroIds: string[]): SquadAwakeningAuraBonus {
  const out: SquadAwakeningAuraBonus = {
    defPct: 0,
    dmgRedPct: 0,
    atkPct: 0,
    lifestealPct: 0,
    critDmgPct: 0,
    critPct: 0,
    skillDmgPct: 0,
    armorPenPct: 0,
    effectAccPct: 0,
    qiGainPct: 0,
    hpPct: 0,
    healingPowerPct: 0,
  };
  // v3.5.12a Anti-Power-Creep Lock: each Role's ★4 Squad Aura applies at most 1x per squad (non-stacking!)
  const seenRoles = new Set<HeroRoleId>();
  for (const hid of heroIds) {
    const h = HERO_MAP[hid];
    if (!h || seenRoles.has(h.roleId)) continue;
    const stars = Math.max(0, Math.min(MAX_HERO_STARS, state.heroAwakening?.[hid]?.stars ?? 0));
    if (stars < 4) continue;
    seenRoles.add(h.roleId);
    switch (h.roleId) {
      case 'tank':
        out.defPct += 6;
        out.dmgRedPct += 3;
        break;
      case 'fighter':
        out.atkPct += 6;
        out.lifestealPct += 2;
        break;
      case 'assassin':
        out.critDmgPct += 10;
        out.critPct += 3;
        break;
      case 'breaker':
        out.skillDmgPct += 6;
        out.armorPenPct += 3;
        break;
      case 'controller':
        out.effectAccPct += 6;
        out.qiGainPct += 5;
        break;
      case 'support':
        out.hpPct += 6;
        out.healingPowerPct += 6;
        break;
    }
  }
  return out;
}

const ROLE_SQUAD_AURA_LABELS: Record<HeroRoleId, string> = {
  tank: 'Aura Regu ★4 (maks 1×/Role): +6% P.DEF & M.DEF + 3% Reduksi DMG seluruh regu',
  fighter: 'Aura Regu ★4 (maks 1×/Role): +6% P.ATK & M.ATK + 2% Lifesteal seluruh regu',
  assassin: 'Aura Regu ★4 (maks 1×/Role): +10% CritDMG & +3% CRIT seluruh regu',
  breaker: 'Aura Regu ★4 (maks 1×/Role): +6% Skill DMG & +3% Penetrasi seluruh regu',
  controller: 'Aura Regu ★4 (maks 1×/Role): +6% Akurasi Efek & +5% Isi Qi seluruh regu',
  support: 'Aura Regu ★4 (maks 1×/Role): +6% HP & +6% Healing Power seluruh regu',
};

const ROLE_RED_STAR_LABELS: Record<HeroRoleId, string> = {
  tank: '+3% Blokir & +2% Reduksi DMG / ★ Merah',
  fighter: '+3% Penetrasi & +1,5% Lifesteal / ★ Merah',
  assassin: '+6% Crit DMG & +2% Penetrasi / ★ Merah',
  breaker: '+4% Skill DMG & +2% Isi Qi / ★ Merah',
  controller: '+2% Akurasi Efek & +2% Isi Qi / ★ Merah',
  support: '+7% Healing Power & +2% Reduksi DMG / ★ Merah',
};

export function getHeroAwakeningInfo(state: GameState, heroId: string): {
  stars: number;
  maxStars: number;
  isLocked: boolean;
  goldStars: number;
  redStars: number;
  shards: number;
  costNext: number;
  statMult: number;
  passiveLabel: string;
  passiveActive: boolean;
  s2Evolved: boolean;
  squadAuraActive: boolean;
  squadAuraLabel: string;
  s3Evolved: boolean;
  redStarBonusLabel: string;
  raidSpeedPct: number;
  rareDropPct: number;
  abyssCpPct: number;
  bossDmgPct: number;
} {
  const hero = HERO_MAP[heroId];
  const entry = state.heroAwakening?.[heroId] ?? { stars: 0, shards: 0 };
  const stars = Math.max(0, Math.min(MAX_HERO_STARS, Math.floor(entry.stars)));
  const isLocked = stars < 1;
  const goldStars = Math.min(5, stars);
  const redStars = Math.max(0, stars - 5);
  const statMult = getAwakeningStatMultiplier(stars);
  const active = stars >= 2;
  const bonusScale = stars >= 10 ? 2.6 : stars >= 7 ? 2.2 : stars >= 5 ? 1.8 : stars >= 4 ? 1.45 : stars >= 3 ? 1.2 : 1.0;

  // Data-driven ★2 Passive read directly from `heroes.json` (`passiveAwk`) so new Heroes are 100% plug-and-play!
  const pDef = hero?.passiveAwk ?? { kind: 'bossDmg' as const, base: 12, step: 4 };
  const activeVal = Math.round(pDef.base + bonusScale * pDef.step);
  const previewVal = Math.round(pDef.base + pDef.step);
  const shownVal = active ? activeVal : previewVal;
  let passiveLabel = '—';
  let raidSpeedPct = 0;
  let rareDropPct = 0;
  let abyssCpPct = 0;
  let bossDmgPct = 0;
  if (pDef.kind === 'raidSpeed') {
    passiveLabel = `Durasi Raid -${shownVal}%`;
    raidSpeedPct = active ? activeVal : 0;
  } else if (pDef.kind === 'rareDrop') {
    passiveLabel = `Drop Langka +${shownVal}%`;
    rareDropPct = active ? activeVal : 0;
  } else if (pDef.kind === 'abyssCp') {
    passiveLabel = `CP Menara +${shownVal}%`;
    abyssCpPct = active ? activeVal : 0;
  } else {
    passiveLabel = `DMG World Boss +${shownVal}%`;
    bossDmgPct = active ? activeVal : 0;
  }

  const roleId: HeroRoleId = hero?.roleId ?? 'fighter';
  return {
    stars,
    maxStars: MAX_HERO_STARS,
    isLocked,
    goldStars,
    redStars,
    shards: entry.shards,
    costNext: getHeroAwakeningCost(stars),
    statMult,
    passiveLabel,
    passiveActive: active,
    s2Evolved: stars >= 3,
    squadAuraActive: stars >= 4,
    squadAuraLabel: ROLE_SQUAD_AURA_LABELS[roleId],
    s3Evolved: stars >= 5,
    redStarBonusLabel: ROLE_RED_STAR_LABELS[roleId],
    raidSpeedPct,
    rareDropPct,
    abyssCpPct,
    bossDmgPct,
  };
}

export interface HeroStatsSharedContext {
  itemById: Map<string, CraftedItem>;
  codexBonus: ReturnType<typeof getCodexGlobalBonus>;
  titleCpPct: number;
}

export function createHeroStatsSharedContext(state: GameState): HeroStatsSharedContext {
  return {
    itemById: new Map(state.inventory.map((it) => [it.id, it])),
    codexBonus: getCodexGlobalBonus(state),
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
  const profile = getRoleCombatProfile(hero.roleId);
  const loadout = state.heroLoadouts[heroId] ?? {};
  const itemById = shared ? shared.itemById : new Map(state.inventory.map((it) => [it.id, it]));

  const codexBonus = shared ? shared.codexBonus : getCodexGlobalBonus(state);
  const meridianInfo = getHeroMeridianInfo(state, heroId);
  const pillBonus = getHeroPillBonus(state, heroId);
  // v3.5.12a: Squad Role + 3-Faction Synergies replace legacy global Sect Legion stat bloat!
  const assignedSquad = (state.squads ?? []).find((sq) => sq.heroIds.includes(heroId));
  const squadArt = assignedSquad ? getSquadArtifact(state, assignedSquad.id) : null;
  const squadAura = assignedSquad ? calcSquadAwakeningAura(state, assignedSquad.heroIds) : null;
  const squadSynergy = assignedSquad ? evaluateSquadSynergiesPure(assignedSquad.heroIds) : null;
  const synStats = squadSynergy?.statTotals;
  const artStats = squadArt?.stats;
  const heroPath = getHeroDamagePath(heroId);

  // Base 5 Primary Attributes (VIT, STR, AGI, INT, SPI) derived from hero base stats & Role profile
  let rawVit = Math.round((hero.baseStats.def * 0.75 + hero.baseStats.hp * 0.08) * profile.attrWeights.vit);
  let rawStr = Math.round(hero.baseStats.atk * profile.attrWeights.str);
  let rawAgi = Math.round(hero.baseStats.atk * profile.attrWeights.agi);
  let rawInt = Math.round(hero.baseStats.atk * profile.attrWeights.int);
  let rawSpi = Math.round(hero.baseStats.atk * profile.attrWeights.spi);

  let rawPAtk = hero.baseStats.atk + meridianInfo.bonus.atk + pillBonus.atk;
  let rawMAtk = hero.baseStats.atk + meridianInfo.bonus.atk + pillBonus.atk;
  let rawPDef = hero.baseStats.def + meridianInfo.bonus.def + pillBonus.def;
  let rawMDef = hero.baseStats.def + meridianInfo.bonus.def + pillBonus.def;
  let rawHp = hero.baseStats.hp + meridianInfo.bonus.hp + pillBonus.hp;
  let rawCrit = hero.baseStats.crit + profile.baseCrit + (synStats?.critPct ?? 0) + (artStats?.crit ?? 0);
  let rawSpd = hero.baseStats.spd + (synStats?.spd ?? 0) + (artStats?.spd ?? 0);
  const codexCritDmgWeight =
    hero.roleId === 'tank' || hero.roleId === 'support'
      ? 0.25
      : hero.roleId === 'fighter' || hero.roleId === 'controller'
        ? 0.65
        : 1.0;

  let rawCritDmgBonus =
    profile.baseCritDmg +
    Math.round(codexBonus.critDmgPct * codexCritDmgWeight) +
    meridianInfo.bonus.critDmg +
    pillBonus.critDmg +
    (synStats?.critDmgPct ?? 0) +
    Math.round((artStats?.critDmg ?? 0) * 0.45 * codexCritDmgWeight);
  let rawArmorPen =
    profile.baseArmorPen +
    Math.round(codexBonus.armorPenPct * 0.6) +
    (synStats?.armorPenPct ?? 0) +
    (artStats?.armorPen ?? 0);
  let rawDmgRed =
    profile.baseDmgRed +
    Math.round(pillBonus.dmgRed * 0.5) +
    (synStats?.dmgRedPct ?? 0) +
    Math.round((artStats?.dmgRed ?? 0) * 0.6);
  let rawAccBonus = profile.baseAcc + (artStats?.acc ?? 0);
  let rawEva = 3 + profile.baseEva;
  let rawBossDmg = Math.round(awk.bossDmgPct * 0.6) + profile.baseBossDmg + (artStats?.bossDmg ?? 0);
  // Lifesteal is strictly rare: bruiser natural bonus + capped pills/Onyx/rare sub-stats/Barisan Baja
  let rawLifesteal =
    profile.baseLifesteal +
    Math.round(pillBonus.lifesteal * 0.35) +
    (synStats?.lifestealPct ?? 0) +
    Math.round((artStats?.lifesteal ?? 0) * 0.4);
  let rawSkillDmg = profile.baseSkillDmg + (synStats?.skillDmgPct ?? 0);
  let rawHealingPower = profile.baseHealingPower + (synStats?.healingPowerPct ?? 0);
  let rawHealingReceived =
    (hero.roleId === 'tank' ? 10 : hero.roleId === 'support' ? 6 : hero.roleId === 'fighter' ? 4 : 0) +
    (synStats?.healingReceivedPct ?? 0);
  let rawHpRegen = hero.roleId === 'tank' ? 0.5 : hero.roleId === 'fighter' ? 0.3 : 0;
  let rawEffectAcc = profile.baseEffectAcc + (synStats?.effectAccPct ?? 0);
  let rawQiGain = profile.baseQiGain + (synStats?.qiGainPct ?? 0);
  let rawBlock = profile.baseBlockPct;

  const setCounts: Record<SetId, number> = {
    ironwolf: 0,
    jadesovereign: 0,
    crimsonasura: 0,
    celestialdragon: 0,
    primordial: 0,
  };

  let gearAtkPct = 0;
  let gearPAtkPct = 0;
  let gearMAtkPct = 0;
  let gearDefPct = 0;
  let gearPDefPct = 0;
  let gearMDefPct = 0;
  let gearHpPct = 0;
  let gearVitPct = 0;
  let gearStrPct = 0;
  let gearAgiPct = 0;
  let gearIntPct = 0;
  let gearSpiPct = 0;

  const equippedItems: CraftedItem[] = [];

  SLOT_ORDER.forEach((slot) => {
    const id = loadout[slot];
    if (!id) return;
    const item = itemById.get(id);
    if (!item) return;
    equippedItems.push(item);
    const s = getItemEffectiveStats(item);
    rawPAtk += s.pAtk;
    rawMAtk += s.mAtk;
    rawPDef += s.pDef;
    rawMDef += s.mDef;
    rawHp += s.hp;
    rawVit += s.vit;
    rawStr += s.str;
    rawAgi += s.agi;
    rawInt += s.int;
    rawSpi += s.spi;
    gearAtkPct += s.atkPct;
    gearPAtkPct += s.pAtkPct;
    gearMAtkPct += s.mAtkPct;
    gearDefPct += s.defPct;
    gearPDefPct += s.pDefPct;
    gearMDefPct += s.mDefPct;
    gearHpPct += s.hpPct;
    gearVitPct += s.vitPct;
    gearStrPct += s.strPct;
    gearAgiPct += s.agiPct;
    gearIntPct += s.intPct;
    gearSpiPct += s.spiPct;
    rawCrit += s.crit;
    rawSpd += s.spd;
    rawBossDmg += s.bossDmg;
    rawLifesteal += s.lifesteal;
    rawCritDmgBonus += s.critDmg;
    rawArmorPen += s.armorPen;
    rawDmgRed += s.dmgRed;
    rawAccBonus += s.acc;
    rawEva += s.eva;
    rawSkillDmg += s.skillDmgPct;
    rawHealingPower += s.healingPowerPct;
    rawHealingReceived += s.healingReceivedPct;
    rawHpRegen += s.hpRegenPct;
    rawEffectAcc += s.effectAccPct;
    rawQiGain += s.qiGainPct;
    rawBlock += s.blockPct;
    setCounts[item.setId] = (setCounts[item.setId] ?? 0) + 1;
  });

  // v3.6.2 100% Adaptive Stone Seal Formations (active on any 3-socketed gear matching Pure or Hybrid recipe!)
  const gemFormations = computeHeroGemFormationSummary(equippedItems);
  const gfStats = gemFormations.statTotals;
  gearAtkPct += gfStats.atkPct ?? 0;
  gearPAtkPct += gfStats.pAtkPct ?? 0;
  gearMAtkPct += gfStats.mAtkPct ?? 0;
  gearDefPct += gfStats.defPct ?? 0;
  gearPDefPct += gfStats.pDefPct ?? 0;
  gearMDefPct += gfStats.mDefPct ?? 0;
  gearHpPct += gfStats.hpPct ?? 0;
  rawCrit += gfStats.crit ?? 0;
  rawBlock += gfStats.blockPct ?? 0;
  rawSpd += gfStats.spd ?? 0;
  rawCritDmgBonus += gfStats.critDmg ?? 0;
  rawArmorPen += gfStats.armorPen ?? 0;
  rawLifesteal += gfStats.lifesteal ?? 0;
  rawHealingPower += gfStats.healingPowerPct ?? 0;
  rawHealingReceived += gfStats.healingReceivedPct ?? 0;
  rawEffectAcc += gfStats.effectAccPct ?? 0;
  rawQiGain += gfStats.qiGainPct ?? 0;
  rawHpRegen += gfStats.hpRegenPct ?? 0;

  const sectTech = getSectTechBonusesPure(state);
  let atkPct = gearAtkPct + codexBonus.atkPct + sectTech.atkPct + (synStats?.atkPct ?? 0) + (artStats?.atkPct ?? 0) + (squadAura?.atkPct ?? 0);
  let defPct = gearDefPct + codexBonus.defPct + sectTech.defPct + (synStats?.defPct ?? 0) + (squadAura?.defPct ?? 0);
  let hpPct = gearHpPct + codexBonus.hpPct + sectTech.hpPct + (synStats?.hpPct ?? 0) + (artStats?.hpPct ?? 0) + (squadAura?.hpPct ?? 0);

  // v3.5.12c Adaptive Modular Passive Slot: Kitab Seni Dalam (Nei Gong T1-T5)
  const equippedArt = getHeroEquippedInnerArt(state, heroId);
  const innerArtPassive = equippedArt ? getInnerArtComputedValues(equippedArt, heroId) : null;
  if (innerArtPassive) {
    switch (innerArtPassive.statKey) {
      case 'atkPct': atkPct += innerArtPassive.statValue; break;
      case 'defPct': defPct += innerArtPassive.statValue; break;
      case 'hpPct': hpPct += innerArtPassive.statValue; break;
      case 'critDmg': rawCritDmgBonus += innerArtPassive.statValue; break;
      case 'skillDmgPct': rawSkillDmg += innerArtPassive.statValue; break;
      case 'healingPowerPct': rawHealingPower += innerArtPassive.statValue; break;
      case 'effectAccPct': rawEffectAcc += innerArtPassive.statValue; break;
    }
    if (innerArtPassive.passiveKind === 'dispel_guard') {
      rawDmgRed += 6;
    } else if (innerArtPassive.passiveKind === 'overheal_surge') {
      rawHealingPower += innerArtPassive.passiveValue;
    }
  }
  let spdPct = 0;
  let setCrit = 0;
  let setCritDmg = 0;
  let setBossDmg = 0;
  let setArmorPen = 0;
  let setDmgRed = 0;
  let setSkillDmg = 0;
  let setHealingPower = 0;
  let setQiGain = 0;
  let setEffectAcc = 0;
  let setFinalDmg = 0;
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
        gearVitPct += b.allStatPct;
        gearStrPct += b.allStatPct;
        gearAgiPct += b.allStatPct;
        gearIntPct += b.allStatPct;
        gearSpiPct += b.allStatPct;
        spdPct += Math.round(b.allStatPct * 0.5);
      }
      atkPct += b.atkPct ?? 0;
      defPct += b.defPct ?? 0;
      hpPct += b.hpPct ?? 0;
      hpFlat += b.hpFlat ?? 0;
      setCrit += b.critPct ?? 0;
      setCritDmg += b.critDmgPct ?? 0;
      spdPct += b.spdPct ?? 0;
      setBossDmg += b.bossDmgPct ?? 0;
      setArmorPen += b.armorPenPct ?? 0;
      setDmgRed += b.dmgRedPct ?? 0;
      setSkillDmg += b.skillDmgPct ?? 0;
      setHealingPower += b.healingPowerPct ?? 0;
      setQiGain += b.qiGainPct ?? 0;
      setEffectAcc += b.effectAccPct ?? 0;
      setFinalDmg += b.finalDmgPct ?? 0;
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

  // v3.5.6 5-Attribute System (VIT/STR/AGI/INT/SPI) + Uncapped Raw Hero Sheet Stats:
  // - Primary Attributes scale with Awakening (★1–★10) & Gear %; ★5 grants +15% Role Primary Attribute.
  // - Role efficiency weights ensure Tank scales strongly off VIT (not AGI) and DPS scales off STR/AGI/INT.
  // - Hero sheet preserves TRUE UNCAPPED Raw Stats; Combat Effective Caps apply AFTER Enemy Counter-Stats in battleSim.ts!
  const awkMult = awk.statMult;
  const awkSteps = Math.max(0, Math.min(9, awk.stars - 1)); // 0..9
  const redStars = awk.redStars; // 0..5
  const s5PrimaryBonus = awk.stars >= 5 ? 15 : 0;

  const vitBonusPct = gearVitPct + (hero.roleId === 'tank' ? s5PrimaryBonus : 0);
  const strBonusPct = gearStrPct + (hero.roleId === 'fighter' ? s5PrimaryBonus : 0);
  const agiBonusPct = gearAgiPct + (hero.roleId === 'assassin' ? s5PrimaryBonus : 0);
  const intBonusPct = gearIntPct + (hero.roleId === 'breaker' || hero.roleId === 'controller' ? s5PrimaryBonus : 0);
  const spiBonusPct = gearSpiPct + (hero.roleId === 'support' ? s5PrimaryBonus : 0);

  const vit = Math.round(rawVit * awkMult * (1 + vitBonusPct / 100));
  const str = Math.round(rawStr * awkMult * (1 + strBonusPct / 100));
  const agi = Math.round(rawAgi * awkMult * (1 + agiBonusPct / 100));
  const intStat = Math.round(rawInt * awkMult * (1 + intBonusPct / 100));
  const spi = Math.round(rawSpi * awkMult * (1 + spiBonusPct / 100));

  const w = profile.attrWeights;
  const vitEff = Math.max(0.15, w.vit);
  const strEff = Math.max(0.15, w.str);
  const agiEff = Math.max(0.1, w.agi);
  const intEff = Math.max(0.15, w.int);
  const spiEff = Math.max(0.15, w.spi);

  // v3.5.12a Adaptive Weapon & Per-Hero Damage Path (`heroes.json` `damageType`):
  // - Hero's own `damageType` ('physical' | 'qi') routes their Role's primary offensive attribute into P.ATK or M.ATK!
  //   (e.g. AGI on Qi Assassin Yue Ying drives M.ATK; STR on Qi Fighter Lei Gang drives M.ATK; INT on Phys Mei Zhu drives P.ATK!)
  // - Balanced Tank Triad: ALL 3 Tanks (Kael, Tie Shan, Zhen Wu) have balanced P.DEF/M.DEF (1.05 / 1.05) — differentiated by kit!
  const physAttrPool = Math.round(str * 0.78 * strEff + agi * 0.74 * agiEff);
  const qiAttrPool = Math.round(intStat * 0.78 * intEff + spi * 0.56 * spiEff);
  const attrPAtkBonus =
    heroPath === 'physical'
      ? Math.max(physAttrPool, qiAttrPool)
      : Math.round(physAttrPool * 0.5);
  const attrMAtkBonus =
    heroPath === 'magic'
      ? Math.max(qiAttrPool, physAttrPool)
      : Math.round(qiAttrPool * 0.5);
  const attrPDefBonus = Math.round(vit * 0.62 * vitEff + str * 0.14 * strEff);
  const attrMDefBonus = Math.round(vit * 0.58 * vitEff + spi * 0.32 * spiEff + intStat * 0.14 * intEff);
  const attrHpBonus = Math.round(vit * 3.4 * vitEff + str * 1.15 * strEff + spi * 1.85 * spiEff);

  const tankBalancedBias = hero.roleId === 'tank' ? 1.05 : 1.0;
  const heroPDefBias = tankBalancedBias;
  const heroMDefBias = tankBalancedBias;
  const innateBlockBonus = hero.bonusBlockPct ?? 0;

  const pAtk = Math.round((rawPAtk * awkMult + attrPAtkBonus) * (1 + (atkPct + gearPAtkPct) / 100));
  const mAtk = Math.round((rawMAtk * awkMult + attrMAtkBonus) * (1 + (atkPct + gearMAtkPct) / 100));
  const atk = heroPath === 'magic' ? mAtk : pAtk;
  const pDef = Math.round((rawPDef * awkMult + attrPDefBonus) * (1 + (defPct + gearPDefPct) / 100) * profile.defMult * heroPDefBias);
  const mDef = Math.round((rawMDef * awkMult + attrMDefBonus) * (1 + (defPct + gearMDefPct) / 100) * profile.defMult * heroMDefBias);
  const def = Math.round((pDef + mDef) / 2);
  const hp = Math.round((rawHp * awkMult + attrHpBonus + hpFlat) * (1 + hpPct / 100) * profile.hpMult);
  const spdAgiBonus = Math.min(
    45,
    Math.sqrt(Math.max(0, agi)) * (hero.roleId === 'assassin' ? 0.45 : hero.roleId === 'tank' ? 0.1 : 0.25),
  );
  const spd = Math.round((rawSpd + spdAgiBonus) * (1 + (spdPct + awkSteps * 1.5) / 100));

  const vitBlockBonus =
    hero.roleId === 'tank'
      ? Math.min(28, Math.floor(Math.sqrt(Math.max(0, vit)) * 0.28))
      : Math.min(6, Math.floor(Math.sqrt(Math.max(0, vit)) * 0.06));
  const agiCritBonus =
    hero.roleId === 'assassin'
      ? Math.min(26, Math.floor(Math.sqrt(Math.max(0, agi)) * 0.28))
      : hero.roleId === 'tank'
        ? Math.min(2, Math.floor(Math.sqrt(Math.max(0, agi)) * 0.04))
        : Math.min(10, Math.floor(Math.sqrt(Math.max(0, agi)) * 0.1));
  const agiEvaBonus =
    hero.roleId === 'assassin'
      ? Math.min(24, Math.floor(Math.sqrt(Math.max(0, agi)) * 0.25))
      : hero.roleId === 'tank'
        ? Math.min(2, Math.floor(Math.sqrt(Math.max(0, agi)) * 0.04))
        : Math.min(7, Math.floor(Math.sqrt(Math.max(0, agi)) * 0.08));
  const intSkillBonus =
    hero.roleId === 'breaker'
      ? Math.min(30, Math.floor(Math.sqrt(Math.max(0, intStat)) * 0.3))
      : hero.roleId === 'controller'
        ? Math.min(22, Math.floor(Math.sqrt(Math.max(0, intStat)) * 0.22))
        : Math.min(8, Math.floor(Math.sqrt(Math.max(0, intStat)) * 0.08));
  const intEffAccBonus =
    hero.roleId === 'controller'
      ? Math.min(20, Math.floor(Math.sqrt(Math.max(0, intStat)) * 0.2))
      : hero.roleId === 'breaker'
        ? Math.min(10, Math.floor(Math.sqrt(Math.max(0, intStat)) * 0.1))
        : 0;
  const spiHealBonus =
    hero.roleId === 'support'
      ? Math.min(75, Math.floor(Math.sqrt(Math.max(0, spi)) * 0.72))
      : Math.min(8, Math.floor(Math.sqrt(Math.max(0, spi)) * 0.08));
  const spiQiBonus =
    hero.roleId === 'support'
      ? Math.min(26, Math.floor(Math.sqrt(Math.max(0, spi)) * 0.26))
      : Math.min(6, Math.floor(Math.sqrt(Math.max(0, spi)) * 0.06));

  // ★6–★10 Red Star Role-exclusive bonuses
  const redBlock = hero.roleId === 'tank' ? redStars * 3 : 0;
  const redDmgRed = hero.roleId === 'tank' || hero.roleId === 'support' ? redStars * 2 : 0;
  const redCritDmg = hero.roleId === 'assassin' ? redStars * 6 : 0;
  const redArmorPen = hero.roleId === 'assassin' ? redStars * 2 : hero.roleId === 'fighter' ? redStars * 3 : 0;
  const redLifesteal = hero.roleId === 'fighter' ? Math.round(redStars * 1.5) : 0;
  const redSkillDmg = hero.roleId === 'breaker' ? redStars * 4 : 0;
  const redQiGain = hero.roleId === 'breaker' || hero.roleId === 'controller' ? redStars * 2 : 0;
  const redHealPow = hero.roleId === 'support' ? redStars * 7 : 0;
  const redEffAcc = hero.roleId === 'controller' ? redStars * 2 : 0;

  // Uncapped Raw Combat Stats (overstacking counters Enemy Anti-Crit / Armor Pen / Acc / Anti-Heal!)
  const crit = Math.max(0, Math.round(rawCrit + setCrit + agiCritBonus + awkSteps * 1.5 + (squadAura?.critPct ?? 0)));
  const awkCritDmgStep =
    hero.roleId === 'tank' || hero.roleId === 'support' ? 0 : hero.roleId === 'assassin' ? 4 : 2;
  const critDmg = Math.max(
    150,
    Math.round(150 + rawCritDmgBonus + setCritDmg + awkSteps * awkCritDmgStep + (squadAura?.critDmgPct ?? 0) + redCritDmg),
  );
  const effectAccPct = Math.max(
    0,
    Math.round(
      rawEffectAcc +
        setEffectAcc +
        intEffAccBonus +
        (hero.roleId === 'controller' ? awkSteps * 1 : 0) +
        (squadAura?.effectAccPct ?? 0) +
        redEffAcc,
    ),
  );
  const qiGainPct = Math.max(
    0,
    Math.round(rawQiGain + setQiGain + spiQiBonus + (squadAura?.qiGainPct ?? 0) + redQiGain),
  );
  // v3.6.2d Stat Overflow Valves: excess EffectAcc (>120%) -> Skill DMG + Armor Pen; excess QiGain (>120%) -> Skill DMG / Healing+!
  const overflow = computeStatOverflowBonuses(effectAccPct, qiGainPct, hero.roleId);

  const armorPen = Math.max(
    0,
    Math.round(
      rawArmorPen +
        setArmorPen +
        awkSteps * 1.5 +
        (squadAura?.armorPenPct ?? 0) +
        redArmorPen +
        overflow.effAccToArmorPen,
    ),
  );
  const dmgRed = Math.max(0, Math.round(rawDmgRed + setDmgRed + (squadAura?.dmgRedPct ?? 0) + redDmgRed));
  const acc = Math.max(100, Math.round(100 + rawAccBonus + awkSteps * 2));
  const eva = Math.max(0, Math.round(rawEva + agiEvaBonus));
  const lifesteal = Math.max(0, Math.round(rawLifesteal + (squadAura?.lifestealPct ?? 0) + redLifesteal));
  const bossDmg = Math.max(0, Math.round(rawBossDmg + setBossDmg));
  const skillDmgPct = Math.max(
    0,
    Math.round(
      rawSkillDmg +
        setSkillDmg +
        intSkillBonus +
        (squadAura?.skillDmgPct ?? 0) +
        redSkillDmg +
        overflow.effAccToSkillDmg +
        overflow.qiGainToSkillDmg,
    ),
  );
  const healingPowerPct = Math.max(
    0,
    Math.round(
      rawHealingPower +
        setHealingPower +
        spiHealBonus +
        (squadAura?.healingPowerPct ?? 0) +
        redHealPow +
        overflow.qiGainToHealingPower,
    ),
  );
  const healingReceivedPct = Math.max(0, Math.round(rawHealingReceived));
  const hpRegenPct = Math.max(0, Math.round(rawHpRegen * 10) / 10);
  const blockPct = Math.max(
    0,
    Math.round(rawBlock + vitBlockBonus + innateBlockBonus + (hero.roleId === 'tank' ? awkSteps * 2 : 0) + redBlock),
  );

  const finalDmgPct = codexBonus.finalDmgPct + meridianInfo.bonus.finalDmgPct + (synStats?.finalDmgPct ?? 0) + setFinalDmg;
  const titleCpPct = shared ? shared.titleCpPct : (getActiveTitle(state)?.cpPct ?? 0);

  // Role-normalized CP (Per-Hero Physical vs Qi path aware!)
  const cp = computeRoleNormalizedCp(
    {
      atk,
      pAtk,
      mAtk,
      def,
      pDef,
      mDef,
      hp,
      vit,
      str,
      agi,
      int: intStat,
      spi,
      crit,
      critDmg,
      armorPen,
      dmgRed,
      blockPct,
      acc,
      eva,
      spd,
      bossDmg,
      lifesteal,
      skillDmgPct,
      healingPowerPct,
      healingReceivedPct,
      hpRegenPct,
      effectAccPct,
      qiGainPct,
    },
    hero.roleId,
    titleCpPct + cpMultPct + finalDmgPct,
    heroPath,
  );

  const progressionTips = {
    codex: `Koleksi: +${codexBonus.atkPct}% ATK, +${codexBonus.hpPct}% HP, +${codexBonus.defPct}% DEF, +${codexBonus.critDmgPct}% CritDMG, +${codexBonus.armorPenPct}% Pen, +${codexBonus.finalDmgPct}% FinalDMG`,
    meridian: `Meridian (${meridianInfo.realmName}): +${meridianInfo.bonus.atk} ATK, +${meridianInfo.bonus.hp} HP, +${meridianInfo.bonus.def} DEF, +${meridianInfo.bonus.critDmg}% CritDMG, +${meridianInfo.bonus.finalDmgPct}% FinalDMG`,
    pills: `Pil Abadi: +${pillBonus.atk} ATK/+${pillBonus.critDmg}% CritDMG (${pillBonus.bladeCount}/30), +${pillBonus.hp} HP/+${pillBonus.lifesteal}% LS (${pillBonus.dragonCount}/30), +${pillBonus.def} DEF/+${pillBonus.dmgRed}% Red (${pillBonus.jadeCount}/30)`,
    artifact: squadArt
      ? `Pusaka Regu: ${squadArt.def.name} Lv.${squadArt.level} (${squadArt.def.battleEffectLabel})`
      : 'Pusaka Regu: Belum terpasang',
  };

  return {
    damagePath: heroPath,
    atk,
    pAtk,
    mAtk,
    def,
    pDef,
    mDef,
    hp,
    vit,
    str,
    agi,
    int: intStat,
    spi,
    crit,
    critDmg,
    armorPen,
    dmgRed,
    acc,
    eva,
    spd,
    bossDmg,
    lifesteal,
    skillDmgPct,
    healingPowerPct,
    healingReceivedPct,
    hpRegenPct,
    effectAccPct,
    qiGainPct,
    blockPct,
    finalDmgPct,
    expeditionSpeedPct,
    rareDropPct,
    cp,
    progressionTips,
    activeGemFormations: gemFormations.activeFormations,
    gemFormationCombat: gemFormations.combatTotals,
    innerArtPassive,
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

/** Pure Role-aware Auto-Equip strictly enforcing `canHeroEquipItem()` & `getItemPowerScoreForRole()` */
export function autoEquipHeroPure(state: GameState, heroId: string): GameState {
  const hero = HERO_MAP[heroId];
  if (!hero) return state;
  const nextLoadouts = { ...state.heroLoadouts };
  const heroLoad = { ...(nextLoadouts[heroId] ?? {}) };
  const assigned = new Map<string, string | null>();
  state.inventory.forEach((i) => assigned.set(i.id, i.equippedBy));

  SLOT_ORDER.forEach((slot) => {
    const best = state.inventory
      .filter(
        (i) =>
          i.slot === slot &&
          canHeroEquipItem(heroId, i) &&
          (assigned.get(i.id) === null || assigned.get(i.id) === heroId),
      )
      .sort((a, b) => getItemPowerScoreForRole(b, hero.roleId, heroId) - getItemPowerScoreForRole(a, hero.roleId, heroId))[0];
    if (!best) return;
    const prevId = heroLoad[slot];
    if (prevId && prevId !== best.id) assigned.set(prevId, null);
    heroLoad[slot] = best.id;
    assigned.set(best.id, heroId);
  });

  nextLoadouts[heroId] = heroLoad;
  return {
    ...state,
    heroLoadouts: nextLoadouts,
    inventory: state.inventory.map((i) => ({ ...i, equippedBy: assigned.get(i.id) ?? null })),
  };
}

/**
 * Pure ID-Based 6-Slot Squad Snapshot Builder (v3.5.12a -> v3.8 Determinism & v4.0 Online Async Arena):
 * Captures the exact canonical state of the Main 6-Slot Squad for replay, Arena 6v6, and future server validation.
 */
export function buildSquadSnapshotPure(
  state: GameState,
  squadId: SquadId = 1,
  heroStatsMap?: Record<string, HeroComputedStats>,
  capturedAt = 0,
): SquadSnapshotV1 {
  const sq = state.squads.find((s) => s.id === squadId) ?? state.squads[0];
  const slots = sq ? getSquadSlots(sq) : [null, null, null, null, null, null];
  const statsMap = heroStatsMap ?? computeAllHeroStats(state);
  const art = sq ? getSquadArtifact(state, sq.id) : null;
  const heroIds = slots.filter((id): id is string => Boolean(id));
  const syn = evaluateSquadSynergiesPure(heroIds);

  const heroes: SquadSnapshotV1['heroes'] = [];
  let totalCp = 0;
  slots.forEach((hid, slotIndex) => {
    if (!hid || !HERO_MAP[hid]) return;
    const def = HERO_MAP[hid];
    const cp = statsMap[hid]?.cp ?? 0;
    totalCp += cp;
    const eqArt = getHeroEquippedInnerArt(state, hid);
    heroes.push({
      slotIndex,
      heroId: hid,
      roleId: def.roleId,
      faction: def.faction,
      damageType: def.damageType,
      stars: Math.max(0, state.heroAwakening?.[hid]?.stars ?? 1),
      meridianLevel: state.heroMeridians?.[hid] ?? 0,
      skillLevels: getHeroSkillLevels(state, hid),
      skinId: state.equippedSkins?.[hid] ?? def.defaultSkinId ?? `${hid}_default`,
      equippedItemIds: { ...(state.heroLoadouts?.[hid] ?? {}) },
      innerArt: eqArt ? { bookId: eqArt.bookId, tier: eqArt.tier, level: eqArt.level, star: eqArt.star } : null,
      cp,
    });
  });

  return {
    version: 1,
    capturedAt,
    workshopName: state.workshopName,
    squadId: sq?.id ?? 1,
    artifactId: art?.def.id ?? null,
    artifactLevel: art?.level ?? 0,
    companionId: sq?.companionId ?? null,
    slots,
    heroes,
    totalCp,
    synergies: {
      roleIds: syn.roleSynergies.map((r) => r.id),
      factions: syn.factionSynergies.map((f) => ({ factionId: f.factionId, tier: f.tier })),
    },
  };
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
          armorPen: Math.round((baseRes.armorPen ?? 0) + Math.round(add * 0.5)),
          acc: Math.round((baseRes.acc ?? 0) + Math.round(add * 0.45)),
        };
  // v3.5.7 Endgame Dungeon Calibration: T4/T5 Nightmare & Hell bridge smoothly into Endgame CP (T5 Nightmare ~2.5M, T5 Hell ~12M!)
  const endgameDiffBoost =
    dungeon.tier >= 5
      ? difficulty === 'hell'
        ? 20.8
        : difficulty === 'nightmare'
          ? 10.4
          : difficulty === 'hard'
            ? 2.2
            : 1
      : dungeon.tier === 4
        ? difficulty === 'hell'
          ? 10.5
          : difficulty === 'nightmare'
            ? 4.5
            : 1
        : 1;
  return {
    diffDef,
    recommendedCp: Math.round(dungeon.recommendedCp * diffDef.cpMult * endgameDiffBoost),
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
  const matchedSq = (state.squads ?? []).find((s) => s.id === squadId) ?? state.squads?.[0];
  const frontIds =
    matchedSq && heroIds.every((id) => matchedSq.heroIds.includes(id)) ? getSquadFrontHeroIds(matchedSq) : undefined;
  const formation = evaluateSquadFormation(heroIds, frontIds);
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
  const matchedSqRes = (state.squads ?? []).find((s) => s.id === (exp.squadId ?? 1)) ?? state.squads?.[0];
  const frontIdsRes =
    matchedSqRes && exp.heroIds.every((id) => matchedSqRes.heroIds.includes(id))
      ? getSquadFrontHeroIds(matchedSqRes)
      : undefined;
  const formation = evaluateSquadFormation(exp.heroIds, frontIdsRes);
  const waveEnemyIds = (dungeon.encounterWaves ?? []).flatMap((w) => w.enemies.map((e) => e.enemyId));
  const matchup = evaluateRoleMatchup(exp.heroIds, waveEnemyIds);
  const bossDef = ENEMY_MAP[dungeon.bossEnemyId] ?? ENEMY_MAP.boss_crypt_iron;
  const endgameHpScale =
    dungeon.tier >= 5
      ? difficulty === 'hell'
        ? 880
        : difficulty === 'nightmare'
          ? 380
          : difficulty === 'hard'
            ? 220
            : 135
      : dungeon.tier === 4
        ? difficulty === 'hell'
          ? 440
          : difficulty === 'nightmare'
            ? 235
            : 100
        : dungeon.tier === 3
          ? difficulty === 'hell'
            ? 210
            : 70
          : 40;
  const waveBaseHp = Math.max(2400, Math.round(dStats.recommendedCp * endgameHpScale));
  const atkScale = dungeon.tier >= 5 && (difficulty === 'hell' || difficulty === 'nightmare') ? 0.14 : 0.18;
  // Build real Multi-Unit waves from `dungeon.encounterWaves` with per-enemy P.DEF/M.DEF, attackType & combatBehavior!
  const buildDungeonUnits = (waveIdxNum: number, waveTotalHp: number, waveAtk: number): BattleWaveUnitSpec[] => {
    const encWave = dungeon.encounterWaves?.[waveIdxNum];
    if (!encWave || encWave.enemies.length === 0) return [];
    const totalCount = Math.max(1, encWave.enemies.reduce((s, e) => s + e.count, 0));
    const units: BattleWaveUnitSpec[] = [];
    encWave.enemies.forEach((entry) => {
      const def = ENEMY_MAP[entry.enemyId] ?? bossDef;
      for (let c = 0; c < entry.count; c++) {
        units.push({
          name: entry.count > 1 ? `${def.name} #${c + 1}` : def.name,
          hp: Math.max(300, Math.round(waveTotalHp / totalCount)),
          atk: Math.max(20, Math.round(waveAtk / Math.sqrt(totalCount))),
          attackType: def.attackType ?? 'hybrid',
          combatBehavior: def.combatBehavior ?? (def.caste === 'boss' ? 'boss_standard' : 'standard'),
          pDefBias: def.pDefBias ?? 1.0,
          mDefBias: def.mDefBias ?? 1.0,
          isBoss: def.caste === 'boss',
        });
      }
    });
    return units;
  };
  const w1Units = buildDungeonUnits(0, Math.round(waveBaseHp * 0.55), Math.round(dStats.recommendedCp * 0.08));
  const w2Units = buildDungeonUnits(1, Math.round(waveBaseHp * 0.78), Math.round(dStats.recommendedCp * 0.11));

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
      {
        label: 'Gelombang 1',
        enemyName: 'Kroco Penjaga',
        hp: Math.round(waveBaseHp * 0.55),
        atk: Math.round(dStats.recommendedCp * 0.08),
        units: w1Units.length > 0 ? w1Units : undefined,
      },
      {
        label: 'Gelombang 2',
        enemyName: 'Pengawal Elit',
        hp: Math.round(waveBaseHp * 0.78),
        atk: Math.round(dStats.recommendedCp * 0.11),
        units: w2Units.length > 0 ? w2Units : undefined,
      },
      {
        label: 'Boss Lantai',
        enemyName: bossDef.name,
        hp: Math.round(waveBaseHp * 1.35),
        atk: Math.round(dStats.recommendedCp * atkScale),
        attackType: bossDef.attackType ?? 'hybrid',
        combatBehavior: bossDef.combatBehavior ?? 'boss_standard',
        pDefBias: bossDef.pDefBias ?? 1.0,
        mDefBias: bossDef.mDefBias ?? 1.0,
        shield: Math.round(waveBaseHp * 0.14),
        isBoss: true,
      },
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
    // Rare Shard Economy (v3.5.5 Part 2): 0% on Normal/Hard, 6% on Nightmare, 12% on Hell (1 random shard)
    const shardChance =
      difficulty === 'hell'
        ? buffs.luckActive
          ? 0.15
          : 0.12
        : difficulty === 'nightmare'
          ? buffs.luckActive
            ? 0.08
            : 0.06
          : 0;
    if (shardChance > 0 && Math.random() <= shardChance) {
      const hid = HEROES[randInt(0, HEROES.length - 1)]?.id ?? HEROES[0].id;
      rewardShards.push({ heroId: hid, amount: 1 });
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

  const wonCount = targets.filter((t) => t.won).length;
  const xpGain = (opts?.isAutoRaid ? PASS_XP_REWARDS.autoRaid : PASS_XP_REWARDS.expedition) * targets.length;
  const totalXp = state.forgePass.xp + xpGain;
  const newPassLevel = Math.min(30, 1 + Math.floor(totalXp / 100));

  let nextState: GameState = {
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
    forgePass: { ...state.forgePass, xp: totalXp, level: newPassLevel },
    stats: { ...state.stats, totalExpeditions: state.stats.totalExpeditions + targets.length },
  };
  nextState = incrementQuestProgressPure(nextState, 'dungeon', targets.length);
  if (wonCount > 0) {
    nextState = incrementQuestProgressPure(nextState, 'arena_or_raid', wonCount);
  }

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
  // v3.5.9 Smooth Endless Abyss Curve (Lt.1..500+): eliminates the Lt.300+ exponential one-shot cliff!
  // Lt.1 ~520 -> Lt.40 ~4.7k -> Lt.100 ~215k -> Lt.150 ~1.68M -> Lt.200 ~6.7M -> Lt.300 ~22M -> Lt.405 ~65M -> Lt.500 ~139M
  const enemyCp = Math.round(
    520 *
      Math.pow(1.058, Math.min(40, Math.max(0, floor - 1))) *
      Math.pow(1.066, Math.min(60, Math.max(0, floor - 41))) *
      Math.pow(1.042, Math.min(50, Math.max(0, floor - 101))) *
      Math.pow(1.028, Math.min(50, Math.max(0, floor - 151))) *
      Math.pow(1.012, Math.min(150, Math.max(0, floor - 201))) *
      Math.pow(1.008, Math.max(0, floor - 351)) *
      (isBoss ? 1.18 : 1),
  );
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
  const abyssSq = state.squads?.[0];
  const abyssFrontIds =
    abyssSq && heroIds.every((id) => abyssSq.heroIds.includes(id)) ? getSquadFrontHeroIds(abyssSq) : undefined;
  const formation = evaluateSquadFormation(heroIds, abyssFrontIds);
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
  // v3.5.12b 6-Hero Calibration: Logarithmic HP boost & power-law ATK keep Lt.1..500+ tactical (15-45s, no <5s 1-shot!)
  const highFloorHpBoost =
    floor <= 50
      ? 1 + floor * 0.08
      : floor <= 100
        ? 5.0 + (floor - 50) * 0.25
        : 17.5 + Math.log2(1 + (floor - 100) / 18) * 14;
  const escortWaveHp = Math.max(1500, Math.round(info.enemyCp * 4.2 * highFloorHpBoost));
  const leadWaveHp = Math.max(2800, Math.round(info.enemyCp * (info.isBoss ? 9.5 : 7.5) * highFloorHpBoost));
  const abyssBaseAtk = Math.max(70, Math.round(Math.pow(info.enemyCp, 0.86) * 0.95));
  const escortWaveAtk = Math.round(abyssBaseAtk * 0.88);
  const leadWaveAtk = Math.round(abyssBaseAtk * (info.isBoss ? 1.38 : 1.08));
  // Build genuine Multi-Unit Escort wave for Abyss Floors (AoE & Kroco behaviors active!)
  const escortTotalUnits = Math.max(1, encounter.escorts.reduce((s, e) => s + e.count, 0));
  const abyssEscortUnits: BattleWaveUnitSpec[] = [];
  encounter.escorts.forEach((es) => {
    for (let c = 0; c < es.count; c++) {
      abyssEscortUnits.push({
        name: es.count > 1 ? `${es.enemy.name} #${c + 1}` : es.enemy.name,
        hp: Math.max(400, Math.round(escortWaveHp / escortTotalUnits)),
        atk: Math.max(30, Math.round(escortWaveAtk / Math.sqrt(escortTotalUnits))),
        attackType: es.enemy.attackType ?? 'hybrid',
        combatBehavior: es.enemy.combatBehavior ?? 'standard',
        pDefBias: es.enemy.pDefBias ?? 1.0,
        mDefBias: es.enemy.mDefBias ?? 1.0,
        isBoss: false,
      });
    }
  });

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
        atk: escortWaveAtk,
        units: abyssEscortUnits.length > 0 ? abyssEscortUnits : undefined,
      },
      {
        label: `${encounter.casteLabel} Lt.${floor}`,
        enemyName: encounter.leadEnemy.name,
        hp: leadWaveHp,
        atk: leadWaveAtk,
        attackType: encounter.leadEnemy.attackType ?? 'hybrid',
        combatBehavior: encounter.leadEnemy.combatBehavior ?? (info.isBoss ? 'boss_standard' : 'standard'),
        pDefBias: encounter.leadEnemy.pDefBias ?? 1.0,
        mDefBias: encounter.leadEnemy.mDefBias ?? 1.0,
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

  // Rare Shard Economy: Abyss only drops shards on First Clear Boss floors (2-3 shards)
  const rewardShards: { heroId: string; amount: number }[] = [];
  if (won && isFirstClear && info.isBoss) {
    const hid = HEROES[randInt(0, HEROES.length - 1)]?.id ?? HEROES[0].id;
    rewardShards.push({ heroId: hid, amount: floor % 10 === 0 ? 3 : 2 });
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

/** Permanent Abyss Floor Milestones (every 25 floors: 25..200) — F2P Jade + Gacha Tickets wired */
export const ABYSS_FLOOR_MILESTONES: AbyssMilestoneDef[] = [
  { floor: 25, label: 'Penakluk Lt.25', abyssCoins: 80, starSeal: 1, skillBooks: 4, transferScrolls: 1, gold: 2500, jade: 80, heroSeals: 1 },
  { floor: 50, label: 'Master Abyss Lt.50', abyssCoins: 160, starSeal: 2, skillBooks: 8, transferScrolls: 2, gold: 6000, jade: 120, innerArtScrolls: 1 },
  { floor: 75, label: 'Tetua Menara Lt.75', abyssCoins: 260, starSeal: 2, skillBooks: 12, transferScrolls: 2, gold: 12000, jade: 160, relicKeys: 1 },
  { floor: 100, label: 'Kaisar Abyss Lt.100', abyssCoins: 420, starSeal: 3, skillBooks: 18, transferScrolls: 3, gold: 25000, jade: 240, heroSeals: 2, innerArtScrolls: 1 },
  { floor: 125, label: 'Legenda Jurang Lt.125', abyssCoins: 600, starSeal: 4, skillBooks: 24, transferScrolls: 3, gold: 45000, jade: 280, relicKeys: 2 },
  { floor: 150, label: 'Dewa Menara Lt.150', abyssCoins: 850, starSeal: 5, skillBooks: 32, transferScrolls: 4, gold: 75000, jade: 340, heroSeals: 2, innerArtScrolls: 2 },
  { floor: 200, label: 'Sovereign Abadi Lt.200', abyssCoins: 1400, starSeal: 8, skillBooks: 50, transferScrolls: 6, gold: 150000, jade: 480, heroSeals: 3, innerArtScrolls: 2, relicKeys: 2 },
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
      jadeCurrency: (state.jadeCurrency ?? 0) + (milestone.jade ?? 0),
      heroSeals: (state.heroSeals ?? 0) + (milestone.heroSeals ?? 0),
      innerArtScrolls: (state.innerArtScrolls ?? 0) + (milestone.innerArtScrolls ?? 0),
      relicKeys: (state.relicKeys ?? 0) + (milestone.relicKeys ?? 0),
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
  const mults = [1, 3, 7, 14, 25, 40];
  const rewards = [
    { bossMedals: 8, skillBooks: 1, starSeal: 0, gold: 800, jade: 20 },
    { bossMedals: 14, skillBooks: 2, starSeal: 0, gold: 1800, jade: 35, relicKeys: 1 },
    { bossMedals: 22, skillBooks: 3, starSeal: 1, gold: 3500, jade: 50, innerArtScrolls: 1 },
    { bossMedals: 34, skillBooks: 5, starSeal: 1, gold: 6500, jade: 70, heroSeals: 1 },
    { bossMedals: 50, skillBooks: 8, starSeal: 2, gold: 12000, jade: 95, relicKeys: 1, innerArtScrolls: 1 },
    { bossMedals: 75, skillBooks: 12, starSeal: 3, gold: 25000, jade: 130, heroSeals: 1, relicKeys: 1 },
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
      jadeCurrency: (state.jadeCurrency ?? 0) + (ms.jade ?? 0),
      heroSeals: (state.heroSeals ?? 0) + (ms.heroSeals ?? 0),
      innerArtScrolls: (state.innerArtScrolls ?? 0) + (ms.innerArtScrolls ?? 0),
      relicKeys: (state.relicKeys ?? 0) + (ms.relicKeys ?? 0),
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

export function getWorldBossCycleProfile(cycleId: number): {
  attackType: 'physical' | 'magic' | 'hybrid';
  weakness: 'physical' | 'magic' | 'balanced';
  pDefBias: number;
  mDefBias: number;
  label: string;
} {
  const mod = ((Math.max(1, cycleId) - 1) % 3 + 3) % 3;
  if (mod === 1) {
    return {
      attackType: 'physical',
      weakness: 'magic',
      pDefBias: 2.4,
      mDefBias: 0.45,
      label: 'Zirah Bara (P.DEF Tinggi)',
    };
  }
  if (mod === 2) {
    return {
      attackType: 'magic',
      weakness: 'physical',
      pDefBias: 0.45,
      mDefBias: 2.4,
      label: 'Tabir Gerhana (M.DEF Tinggi)',
    };
  }
  return {
    attackType: 'hybrid',
    weakness: 'balanced',
    pDefBias: 1.1,
    mDefBias: 1.1,
    label: 'Wujud Seimbang',
  };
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
  const wbSq = state.squads?.[0];
  const wbFrontIds =
    wbSq && heroIds.every((id) => wbSq.heroIds.includes(id)) ? getSquadFrontHeroIds(wbSq) : undefined;
  const formation = evaluateSquadFormation(heroIds, wbFrontIds);
  const matchup = evaluateRoleMatchup(heroIds, ['boss_tian_mo']);
  const enemyRes = getEnemyResistances({ kind: 'boss', cycleId: state.worldBoss.cycleId });
  const counter = evaluateSquadCounterStats(squadStats, enemyRes, formation);
  const teamCp = squadStats.reduce((sum, s) => sum + s.cp, 0);
  // v3.5.12b 6-Hero Calibration: Balanced World Boss barHp so 6-Hero 60s fights break ~8-28 Bars with active Boss Shield/Self-Buff/Ult!
  const barHp = Math.max(
    25_000,
    state.worldBoss.barHp ?? Math.round(state.worldBoss.maxHp / 10),
    Math.round(teamCp * 115),
  );

  // Apply Hero Awakening World Boss team passive INSIDE battleSim so heroSummaries sum matches combat DPS!
  let passiveBossMult = 0;
  heroIds.forEach((hid) => {
    passiveBossMult += getHeroAwakeningInfo(state, hid).bossDmgPct;
  });

  // v3.5.12b Dynamic Tian Mo ATK scaled for 6-Hero squads & Boss Self-Buff cycles
  const avgHeroCp = squadStats.reduce((sum, s) => sum + s.cp, 0) / Math.max(1, squadStats.length);
  const dynamicBossAtk = Math.max(
    150,
    Math.round(avgHeroCp * 0.105 * (1 + Math.max(0, state.worldBoss.cycleId - 1) * 0.15)),
  );

  // World Boss rotates Physical / Qi / Balanced profile across cycles!
  const wbCycleMod = ((state.worldBoss.cycleId - 1) % 3 + 3) % 3;
  const wbProfile =
    wbCycleMod === 1
      ? { attackType: 'physical' as const, pDefBias: 2.4, mDefBias: 0.45 }
      : wbCycleMod === 2
        ? { attackType: 'magic' as const, pDefBias: 0.45, mDefBias: 2.4 }
        : { attackType: 'hybrid' as const, pDefBias: 1.1, mDefBias: 1.1 };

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
        atk: dynamicBossAtk,
        attackType: wbProfile.attackType,
        pDefBias: wbProfile.pDefBias,
        mDefBias: wbProfile.mDefBias,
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
  const maxHp = Math.max(2_500_000, Math.round(2_500_000 * cycleScale), Math.round(scaleCp * 45));
  const barHp = Math.max(25_000, Math.round(Math.max(1000, scaleCp) * 14 * (1 + (cycleId - 1) * 0.15)));
  const rivalBase = Math.max(1, barHp / 12_000);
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
      { name: 'Sekte Kunlun', sect: 'Gunung Suci', damage: Math.round(145_000 * rivalBase) },
      { name: 'Bengkel Naga Hitam', sect: 'Utara', damage: Math.round(92_000 * rivalBase) },
      { name: 'Paviliun Giok', sect: 'Timur', damage: Math.round(54_000 * rivalBase) },
      { name: 'Lembah Besi', sect: 'Barat', damage: Math.round(24_000 * rivalBase) },
    ],
  };
}

export { DUNGEON_DIFFICULTIES };
