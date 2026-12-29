import type {
  ArtifactId,
  BattleHeroSummary,
  BattleSimReport,
  BattleTimelineEvent,
  EnemyResistances,
  GameState,
  HeroComputedStats,
  QiElement,
  QiReactionId,
  SquadId,
} from '../types';
import { HERO_MAP } from './constants';
import { ARTIFACT_MAP, getSquadArtifact } from './progression';
import { COMBAT_EFFECTIVE_CAPS, computeDefMitigation, getRoleCombatProfile } from './roleStats';
import {
  QI_REACTIONS,
  QI_REACTION_COOLDOWN_SEC,
  SKILL_KIT_MAP,
  getHeroSkillLevels,
  getSkillEffectiveValues,
  resolveQiReaction,
} from './skills';

/** Deterministic Mulberry32 PRNG so identical seed + inputs produce 100% identical BattleSimReport */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BattleWaveSpec {
  label: string;
  enemyName: string;
  hp: number;
  atk: number;
  shield?: number;
  isBoss?: boolean;
}

export interface BattleSimInput {
  mode: 'dungeon' | 'abyss' | 'boss' | 'raid';
  title: string;
  state: GameState;
  heroIds: string[];
  /** Explicit front-line slot Hero IDs (slots 0 & 1) from 4-slot squad formation */
  frontHeroIds?: string[];
  heroStatsMap: Record<string, HeroComputedStats>;
  formationName: string;
  formationHpPct: number;
  formationAtkPct: number;
  formationCritDmgPct: number;
  formationDmgRedPct: number;
  formationAntiHealResistPct: number;
  formationDmgTakenPenaltyPct: number;
  matchupMult: number;
  enemyResistances: EnemyResistances;
  waves: BattleWaveSpec[];
  useQiPill?: boolean;
  unlimitedHp?: boolean;
  barHp?: number;
  teamBossDmgBonusPct?: number;
  abyssBonusPct?: number;
  seed?: number;
  rng?: () => number;
  maxDurationSec?: number;
}

interface SimHero {
  heroId: string;
  name: string;
  roleId: ReturnType<typeof getHeroRole>;
  qiElement: QiElement;
  stars: number;
  isFrontLine: boolean;
  stats: HeroComputedStats;
  skillLevels: [number, number, number];
  maxHp: number;
  hp: number;
  shield: number;
  qi: number;
  s2Cd: number;
  actionTimer: number;
  actionInterval: number;
  spdOverflowCritDmg: number;
  healHoldCount: number;
  totalDamage: number;
  totalHeal: number;
  damageTaken: number;
  damageMitigated: number;
  shieldProvided: number;
  ultimatesCast: number;
  reactionsTriggered: number;
}

function getHeroRole(heroId: string) {
  return HERO_MAP[heroId]?.roleId ?? 'fighter';
}

/**
 * Pure Deterministic Battle Timeline Engine (0.5s fixed step, max 60s):
 * Damage Buckets:
 *   BaseStat (ATK/DEF/HP)
 *   × Skill%
 *   × (1 + DMG% + Boss%)
 *   × CritMult (vs Anti-Crit + Super Crit)
 *   × DEF/Penetrasi (vs Enemy Zirah & Armor Break)
 *   × Reaksi Qi (5 Genshin-inspired Murim Qi Reactions, 2.5s CD)
 *   × Final DMG (Burst Window + Bind + Formation Matchup + Sect Legion)
 */
export function runBattleSimulation(input: BattleSimInput): BattleSimReport {
  const rng = input.rng ?? createSeededRng(input.seed ?? 1337);
  const matchedSquad = (input.state.squads ?? []).find((sq) =>
    input.heroIds.some((hid) => sq.heroIds.includes(hid)),
  );
  const inferredSquadId = (matchedSquad?.id ?? HERO_MAP[input.heroIds[0]]?.squadId ?? 1) as SquadId;
  const squadArtifact = getSquadArtifact(input.state, inferredSquadId);
  const dt = 0.5;
  const maxTime = input.maxDurationSec ?? 60;
  const qiPillMult = input.useQiPill ? 1.25 : 1.0;
  const abyssMult = input.mode === 'abyss' && input.abyssBonusPct ? 1 + input.abyssBonusPct / 100 : 1.0;
  const teamBossMult = input.mode === 'boss' && input.teamBossDmgBonusPct ? 1 + input.teamBossDmgBonusPct / 100 : 1.0;

  // Resolve real 4-slot front-line placement (slots 0 & 1) so front vs back positioning has genuine combat impact!
  const explicitFront = input.frontHeroIds
    ? new Set(input.frontHeroIds)
    : matchedSquad?.slots && matchedSquad.slots.length >= 2 && matchedSquad.slots.some((id) => id && input.heroIds.includes(id))
      ? new Set(matchedSquad.slots.slice(0, 2).filter((id): id is string => Boolean(id)))
      : null;

  // Note: ALL Sect Legion stats (including qiGainPct) are ALREADY included inside `input.heroStatsMap[id]`
  // via `computeHeroStats()` — ZERO double-counting!
  const squad: SimHero[] = input.heroIds
    .filter((id) => Boolean(HERO_MAP[id]) && Boolean(input.heroStatsMap[id]))
    .map((id) => {
      const hero = HERO_MAP[id];
      const baseSt = input.heroStatsMap[id];
      const stats: HeroComputedStats = {
        ...baseSt,
        atk: Math.round(baseSt.atk * (1 + input.formationAtkPct / 100) * qiPillMult * abyssMult),
        hp: Math.round(baseSt.hp * (1 + input.formationHpPct / 100) * qiPillMult * abyssMult),
        // Preserve full UNCAPPED Raw Stats; Enemy Counter-Stats are subtracted BEFORE COMBAT_EFFECTIVE_CAPS!
        crit: Math.max(0, baseSt.crit),
        critDmg: Math.max(COMBAT_EFFECTIVE_CAPS.critDmgMin, baseSt.critDmg + input.formationCritDmgPct),
        dmgRed: Math.max(0, baseSt.dmgRed + input.formationDmgRedPct + (input.useQiPill ? 8 : 0)),
        eva: Math.max(0, baseSt.eva),
        lifesteal: Math.max(0, baseSt.lifesteal),
        armorPen: Math.max(0, baseSt.armorPen),
        acc: Math.max(100, baseSt.acc),
      };
      const maxHp = Math.max(200, stats.hp * 2);
      // Faster SPD acts more frequently (1.0s..2.0s); excess SPD > 477 converts into bonus Crit DMG (max +25%) so Onyx T5★5 stays rewarding!
      const actionInterval = Math.max(1.0, Math.min(2.0, 2.05 - stats.spd * 0.0022));
      const spdOverflowCritDmg = stats.spd > 477 ? Math.min(25, Math.round((stats.spd - 477) * 0.08)) : 0;
      const isFrontLine = explicitFront
        ? explicitFront.has(id)
        : hero.roleId === 'tank' || hero.roleId === 'fighter';
      return {
        heroId: id,
        name: hero.name,
        roleId: hero.roleId,
        qiElement: hero.qiElement,
        stars: Math.max(1, input.state.heroAwakening?.[id]?.stars ?? 1),
        isFrontLine,
        stats,
        skillLevels: getHeroSkillLevels(input.state, id),
        maxHp,
        hp: maxHp,
        shield: 0,
        qi: 20, // Slight starting Qi so early rotations feel snappy
        s2Cd: 0.5,
        actionTimer: 0.5,
        actionInterval,
        spdOverflowCritDmg,
        healHoldCount: 0,
        totalDamage: 0,
        totalHeal: 0,
        damageTaken: 0,
        damageMitigated: 0,
        shieldProvided: 0,
        ultimatesCast: 0,
        reactionsTriggered: 0,
      };
    });

  const timeline: BattleTimelineEvent[] = [];
  const reactionBreakdown: Partial<Record<QiReactionId, number>> = {};
  let totalReactions = 0;
  let artifactTriggers = 0;
  let artifactTotalDamage = 0;
  let thunderWindowCountedUntil = -1;

  let waveIdx = 0;
  const activeWaves =
    input.waves.length > 0
      ? input.waves
      : [{ label: 'Boss', enemyName: input.title, hp: 50000, atk: 120, isBoss: true }];

  const isUnlimited = Boolean(input.unlimitedHp);
  const barHp = Math.max(10_000, Math.round(input.barHp ?? activeWaves[0].hp));
  let enemyHp = isUnlimited ? barHp : activeWaves[0].hp;
  let enemyMaxHp = isUnlimited ? barHp : activeWaves[0].hp;
  let cumulativeUnlimitedDmg = 0;
  let barsBroken = 0;
  let maxEnragePhase = 0;
  let enemyShield = activeWaves[0].shield ?? 0;
  let enemyAura: QiElement | null = null;
  let reactionCd = 0;
  let armorBreakUntil = -1;
  let armorBreakPct = 30;
  let controllerVulnUntil = -1;
  let reactionArmorShredUntil = -1;
  let skyMirrorShatterUntil = -1;
  let furnaceBurnUntil = -1;
  let enemyWeakenUntil = -1;
  let enemySlowUntil = -1;
  let bindUntil = -1;
  let burstWindowUntil = -1;
  let burstWindowBonusPct = 0;
  let burnUntil = -1;
  let burnTickDmg = 0;
  let burnSourceHeroId: string | null = null;
  let enemyAttackTimer = 2.0;
  let bossAttackCount = 0;

  let tauntHeroId: string | null = null;
  let tauntUntil = -1;
  let teamAtkBuffUntil = -1;
  let teamAtkBuffPct = 22;
  let teamCritBuffUntil = -1;
  let teamCritBuffPct = 25;
  let supportDmgBuffUntil = -1;
  let jadeBellAtkUntil = -1;
  let asuraEmpowerUntil = -1;
  let teamDebuffActiveUntil = -1;

  /** Applies Healer healing with Healing Power% + Target Healing Received% - Enemy Anti-Heal, stackable Overheal -> Shield (combined cap 50% MaxHP), & Cleanse */
  const applySupportHeal = (healer: SimHero, target: SimHero, rawHeal: number, cleanse = false, enemyAntiHeal = 0) => {
    const profile = getRoleCombatProfile(healer.roleId);
    const asuraAntiHealCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
    const effAntiHeal = Math.max(
      0,
      Math.round(enemyAntiHeal * (1 - Math.min(85, input.formationAntiHealResistPct + asuraAntiHealCut) / 100)),
    );
    const healMult = Math.max(
      0.15,
      1 +
        (healer.stats.healingPowerPct ?? 0) / 100 +
        (target.stats.healingReceivedPct ?? 0) / 100 -
        effAntiHeal / 100,
    );
    const total = Math.max(1, Math.round(rawHeal * healMult));
    const missing = Math.max(0, target.maxHp - target.hp);
    const directHeal = Math.min(missing, total);
    target.hp += directHeal;
    let effectiveRecord = directHeal;

    // Tabib Overheal converts into Shield up to 35% of target's Max HP (stacks smoothly on top of Tank Shield up to 42% combined MaxHP!)
    const overflow = Math.max(0, total - directHeal);
    if (overflow > 0 && profile.overhealShieldCapPct > 0) {
      const maxAdded = Math.round(target.maxHp * (profile.overhealShieldCapPct / 100));
      const combinedCap = Math.round(target.maxHp * 0.42);
      const addedShield = Math.max(0, Math.min(overflow, maxAdded, combinedCap - target.shield));
      if (addedShield > 0) {
        target.shield += addedShield;
        effectiveRecord += addedShield;
        healer.shieldProvided += addedShield;
      }
    }
    if (cleanse) {
      teamDebuffActiveUntil = -1;
    }
    healer.totalHeal += effectiveRecord;
  };

  timeline.push({
    timeSec: 0,
    kind: 'wave',
    actorName: activeWaves[0].enemyName,
    text: `${activeWaves[0].label}: ${activeWaves[0].enemyName} menghadang regu [${input.formationName}]!`,
  });

  const pushEvent = (ev: BattleTimelineEvent) => {
    if (timeline.length < 56) timeline.push(ev);
  };

  let victory = false;
  let endTime = maxTime;

  const applyEnemyDamage = (dmg: number, atTime: number, enemyName: string) => {
    if (!isUnlimited && victory) return;
    let rem = dmg;
    if (enemyShield > 0) {
      const abs = Math.min(enemyShield, rem);
      enemyShield -= abs;
      rem -= abs;
    }
    if (isUnlimited) {
      cumulativeUnlimitedDmg += rem;
      const newBars = Math.floor(cumulativeUnlimitedDmg / barHp);
      if (newBars > barsBroken) {
        barsBroken = newBars;
        maxEnragePhase = barsBroken;
        if (barsBroken <= 10 || barsBroken % 5 === 0) {
          pushEvent({
            timeSec: atTime,
            kind: 'wave',
            actorName: enemyName,
            text: `Bar Pecah #${barsBroken}! ${enemyName} memasuki Fase Murka ×${maxEnragePhase} (+${maxEnragePhase * 15}% ATK, +${maxEnragePhase * 8}% Counter-Stat)!`,
          });
        }
      }
      enemyHp = barHp - (cumulativeUnlimitedDmg % barHp);
      if (enemyHp <= 0) enemyHp = barHp;
    } else {
      enemyHp = Math.max(0, enemyHp - rem);
      if (enemyHp <= 0) {
        if (input.mode === 'boss' || waveIdx + 1 >= activeWaves.length) {
          victory = true;
          endTime = atTime;
        } else {
          waveIdx += 1;
          const nextW = activeWaves[waveIdx];
          enemyHp = nextW.hp;
          enemyMaxHp = nextW.hp;
          enemyShield = nextW.shield ?? 0;
          enemyAura = null;
          pushEvent({
            timeSec: atTime,
            kind: 'wave',
            actorName: nextW.enemyName,
            text: `${nextW.label}: ${nextW.enemyName} memasuki arena!`,
          });
        }
      }
    }
  };

  for (let t = dt; t <= maxTime + 1e-6; t = Math.round((t + dt) * 10) / 10) {
    const aliveHeroes = squad.filter((h) => h.hp > 0);
    if (aliveHeroes.length === 0) {
      victory = false;
      endTime = t;
      break;
    }

    const curWave = activeWaves[waveIdx];
    reactionCd = Math.max(0, reactionCd - dt);

    // Enrage-scaled Counter-Stats for Unlimited HP World Boss (capped at 30 stacks so stale barHp can never overflow!)
    const cappedEnrage = Math.min(30, maxEnragePhase);
    const enrageCounterMult = isUnlimited ? 1 + cappedEnrage * 0.08 : 1;
    const activeRes: EnemyResistances = isUnlimited
      ? {
          critRes: Math.round(input.enemyResistances.critRes * enrageCounterMult + cappedEnrage * 3),
          antiHeal: Math.round(input.enemyResistances.antiHeal * enrageCounterMult + cappedEnrage * 2),
          dmgRed: Math.round(input.enemyResistances.dmgRed * enrageCounterMult + cappedEnrage * 2),
          eva: Math.round(input.enemyResistances.eva * enrageCounterMult + cappedEnrage * 2),
          armorPen: Math.round((input.enemyResistances.armorPen ?? 0) * enrageCounterMult + cappedEnrage * 2),
          acc: Math.round((input.enemyResistances.acc ?? 0) * enrageCounterMult + cappedEnrage * 1.5),
        }
      : input.enemyResistances;

    // Every 1.0s: Passive HP Regen (hpRegenPct, non-lifesteal sustain) & Api Neraka DoT tick (credited to actual burn source!)
    if (Math.abs((t * 10) % 10) < 0.01) {
      const asuraCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
      const effAntiHealSec = Math.max(
        0,
        Math.round(activeRes.antiHeal * (1 - Math.min(85, input.formationAntiHealResistPct + asuraCut) / 100)),
      );
      aliveHeroes.forEach((h) => {
        const rawRegen = h.stats.hpRegenPct ?? 0;
        if (rawRegen <= 0 || h.hp >= h.maxHp) return;
        const effRegen = Math.min(COMBAT_EFFECTIVE_CAPS.hpRegenPct, Math.max(0, rawRegen - effAntiHealSec * 0.04));
        if (effRegen <= 0) return;
        const gain = Math.max(1, Math.round((h.maxHp * effRegen) / 100));
        const before = h.hp;
        h.hp = Math.min(h.maxHp, h.hp + gain);
        h.totalHeal += h.hp - before;
      });

      if (burnUntil >= t && !victory && (isUnlimited || enemyHp > 0)) {
        const dot = Math.max(1, Math.round(burnTickDmg));
        applyEnemyDamage(dot, t, curWave.enemyName);
        const burnCredit = squad.find((h) => h.heroId === burnSourceHeroId) ?? aliveHeroes[0];
        if (burnCredit) burnCredit.totalDamage += dot;
      }
    }
    if (victory) break;

    // Active Squad Artifact Battle Effects (v3.5.9 Balanced: all 5 artifacts contribute ~8%-18% team impact from Early to Endgame!)
    if (squadArtifact && !victory && (isUnlimited || enemyHp > 0)) {
      const artId = squadArtifact.def.id;
      const artLv = squadArtifact.level;
      if (artId === 'furnace_dragon' && t > 0 && Math.abs(t % 12) < 0.01) {
        // Scales off Team Total ATK × average squad Crit, BossDMG & FinalDMG buckets (no longer 0.01% flat!)
        const teamTotalAtk = aliveHeroes.reduce((s, h) => s + h.stats.atk, 0);
        const avgCritMult =
          aliveHeroes.reduce((s, h) => {
            const c = Math.min(100, Math.max(0, h.stats.crit - activeRes.critRes)) / 100;
            return s + (1 + c * Math.max(0.5, (h.stats.critDmg - 100) / 100));
          }, 0) / aliveHeroes.length;
        const avgBossPct = curWave.isBoss
          ? aliveHeroes.reduce((s, h) => s + h.stats.bossDmg, 0) / aliveHeroes.length
          : 0;
        const avgFinalMult =
          (aliveHeroes.reduce((s, h) => s + (1 + (h.stats.finalDmgPct ?? 0) / 100), 0) / aliveHeroes.length) *
          input.matchupMult *
          teamBossMult;
        const fireDmg = Math.max(
          1,
          Math.round(teamTotalAtk * (1.85 + artLv * 0.28) * avgCritMult * (1 + avgBossPct / 100) * avgFinalMult),
        );
        furnaceBurnUntil = Math.max(furnaceBurnUntil, t + 5);
        applyEnemyDamage(fireDmg, t, curWave.enemyName);
        const topAtkHero = [...aliveHeroes].sort((a, b) => b.stats.atk - a.stats.atk)[0];
        if (topAtkHero) topAtkHero.totalDamage += fireDmg;
        else artifactTotalDamage += fireDmg;
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          damage: fireDmg,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} menyemburkan api AoE (${fireDmg.toLocaleString('id-ID')} DMG + Bakar +8% DMG 5d)!`,
        });
      } else if (artId === 'jade_bell' && t > 0 && Math.abs(t % 14) < 0.01) {
        jadeBellAtkUntil = Math.max(jadeBellAtkUntil, t + 6);
        aliveHeroes.forEach((ally) => {
          ally.qi = Math.min(100, ally.qi + 15);
          const cap = Math.round(ally.maxHp * 0.5);
          const addSh = Math.round(ally.maxHp * (0.14 + artLv * 0.015));
          ally.shield = Math.min(cap, Math.max(ally.shield, addSh));
        });
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} membangkitkan Perisai Tim, +15 Qi & +10% ATK (6d)!`,
        });
      } else if (artId === 'sky_mirror' && t > 0 && Math.abs((t - 5) % 15) < 0.01) {
        // Unique debuff that STACKS cleanly on top of Hero Armor Break!
        skyMirrorShatterUntil = Math.max(skyMirrorShatterUntil, t + 8);
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'bind',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} memicu Retak Cermin (-18% Zirah unik & +12% Final DMG, 8d)!`,
        });
      } else if (artId === 'asura_chalice' && t > 0 && Math.abs(t % 15) < 0.01) {
        asuraEmpowerUntil = Math.max(asuraEmpowerUntil, t + 6);
        aliveHeroes.forEach((ally) => {
          const healRecvMult = 1 + (ally.stats.healingReceivedPct ?? 0) / 100;
          const before = ally.hp;
          ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * (0.11 + artLv * 0.013) * healRecvMult));
          ally.totalHeal += ally.hp - before;
        });
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} menekan Anti-Heal, memulihkan regu & +10% Final DMG (6d)!`,
        });
      }
    }

    // Heroes act on their SPD cadence
    for (const hero of aliveHeroes) {
      hero.s2Cd = Math.max(0, hero.s2Cd - dt);
      hero.actionTimer -= dt;
      if (hero.actionTimer > 0) continue;
      hero.actionTimer = hero.actionInterval;

      if (victory) break;

      const kit = SKILL_KIT_MAP[hero.heroId];
      if (!kit) continue;

      // Priority: S3 Ultimate (100 Qi, with Smart Healer AI hold when team > 88% HP!) > S2 Active (off CD) > S1 Basic
      let slotIdx: 0 | 1 | 2 = 0;
      if (hero.qi >= 100) {
        const isHealUlt = kit.skills[2].effect === 'team_heal';
        const minHpRatio = Math.min(...aliveHeroes.map((h) => h.hp / h.maxHp));
        if (isHealUlt && minHpRatio > 0.88 && hero.healHoldCount < 2) {
          hero.healHoldCount += 1;
          slotIdx = hero.s2Cd <= 0 ? 1 : 0;
        } else {
          slotIdx = 2;
          hero.healHoldCount = 0;
        }
      } else if (hero.s2Cd <= 0) {
        slotIdx = 1;
      }

      const skill = kit.skills[slotIdx];
      const baseEff = getSkillEffectiveValues(skill, hero.skillLevels[slotIdx]);
      // ★3 S2 Evolution (-1s CD, +15% mult, +25% effect) & ★5 S3 Ultimate Evolution (+25% mult, +25% effect)
      const eff =
        slotIdx === 1 && hero.stars >= 3
          ? {
              multPct: Math.round(baseEff.multPct * 1.15),
              cooldownSec: Math.max(2, baseEff.cooldownSec - 1),
              effectValue: Math.round(baseEff.effectValue * 1.25),
            }
          : slotIdx === 2 && hero.stars >= 5
            ? {
                multPct: Math.round(baseEff.multPct * 1.25),
                cooldownSec: baseEff.cooldownSec,
                effectValue: Math.round(baseEff.effectValue * 1.25),
              }
            : baseEff;

      if (slotIdx === 2) {
        hero.qi = 0;
        hero.ultimatesCast += 1;
      } else {
        if (slotIdx === 1) hero.s2Cd = eff.cooldownSec;
        // Single-counted Qi Gain (capped at +120% bonus so Ultimates cadence cleanly across 60s!)
        const qiGainBonus = Math.min(120, Math.max(0, hero.stats.qiGainPct ?? 0)) / 100;
        const qiGain = Math.round(skill.qiGain * (1 + qiGainBonus));
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      const roleProfile = getRoleCombatProfile(hero.roleId);

      // Tank Taunt: Front-line Tank S2 & Zhen Wu S1 pull focused single-target aggro for 4.5s!
      if (hero.roleId === 'tank' && hero.isFrontLine && (slotIdx === 1 || (hero.heroId === 'zhen_wu' && slotIdx === 0))) {
        tauntHeroId = hero.heroId;
        tauntUntil = Math.max(tauntUntil, t + 4.5);
      }

      // Apply team utility effects using dynamic `eff.effectValue` (fixing all hardcoded overrides & PvE no-ops!)
      if (skill.effect === 'team_heal') {
        aliveHeroes.forEach((ally) => {
          const healBase = Math.round(
            (ally.maxHp * 0.65 + hero.maxHp * 0.35) * (eff.effectValue / 100) + (hero.stats.spi ?? 0) * 3.0,
          );
          applySupportHeal(hero, ally, healBase, true, activeRes.antiHeal);
        });
        if (roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
        // Bing Xin S3 explicitly buffs Team Crit DMG as described in skills.json!
        if (hero.heroId === 'bing_xin' && slotIdx === 2) {
          teamCritBuffUntil = Math.max(teamCritBuffUntil, t + 6);
          teamCritBuffPct = Math.max(teamCritBuffPct, 28);
        }
      } else if (skill.effect === 'team_shield') {
        const vitShieldBonus = hero.roleId === 'tank' ? (hero.stats.vit ?? 0) * 3.5 : 0;
        const shieldBase = Math.round(
          (hero.maxHp * (eff.effectValue / 100) + vitShieldBonus + (hero.stats.spi ?? 0) * 2.5) *
            (1 + (hero.stats.healingPowerPct ?? 0) / 100),
        );
        const capPct = hero.roleId === 'support' ? 0.32 : hero.roleId === 'tank' ? 0.3 : 0.2;
        const combinedCapPct = 0.42;
        aliveHeroes.forEach((ally) => {
          const ownCap = Math.round(ally.maxHp * capPct);
          const combinedCap = Math.round(ally.maxHp * combinedCapPct);
          const before = ally.shield;
          const targetShield = Math.min(combinedCap, Math.max(before, Math.min(ownCap, shieldBase)));
          ally.shield = targetShield;
          const granted = Math.max(0, ally.shield - before);
          hero.shieldProvided += granted;
          if (hero.roleId === 'support') {
            hero.totalHeal += granted;
          }
        });
        if (hero.roleId === 'support' && roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
      } else if (skill.effect === 'atk_buff') {
        teamAtkBuffUntil = Math.max(teamAtkBuffUntil, t + 6);
        teamAtkBuffPct = Math.max(teamAtkBuffPct, Math.min(45, eff.effectValue || 22));
        if (hero.roleId === 'support' && roleProfile.teamDmgBuffPct > 0) {
          supportDmgBuffUntil = Math.max(supportDmgBuffUntil, t + 6);
        }
      } else if (skill.effect === 'crit_buff') {
        teamCritBuffUntil = Math.max(teamCritBuffUntil, t + 6);
        teamCritBuffPct = Math.max(teamCritBuffPct, Math.min(50, eff.effectValue || 25));
      } else if (skill.effect === 'armor_break') {
        const ext = (hero.stats.effectAccPct ?? 0) >= 35 ? 2 : 0;
        armorBreakUntil = Math.max(armorBreakUntil, t + 7 + ext);
        armorBreakPct = Math.max(armorBreakPct, Math.min(55, eff.effectValue || 30));
        if (hero.roleId === 'controller') {
          controllerVulnUntil = Math.max(controllerVulnUntil, t + 7 + ext);
        }
        // Mei Zhu S2 slows enemy attack cadence (+0.5s) as described in skills.json!
        if (hero.heroId === 'mei_zhu') {
          enemySlowUntil = Math.max(enemySlowUntil, t + 6);
        }
      } else if (skill.effect === 'anti_heal') {
        // PvE Anti-Heal now genuinely weakens enemy attack & exposes +12% vulnerability!
        enemyWeakenUntil = Math.max(enemyWeakenUntil, t + 6);
        if (hero.roleId === 'controller') {
          controllerVulnUntil = Math.max(controllerVulnUntil, t + 7);
        }
      } else if (skill.effect === 'bind') {
        const effAcc = hero.stats.effectAccPct ?? 0;
        const bossControlRes = curWave.isBoss ? Math.min(45, Math.round(activeRes.critRes * 0.75)) : 0;
        const bindChance = Math.max(40, Math.min(100, 62 + effAcc - bossControlRes));
        if (rng() * 100 <= bindChance) {
          const scaledBase = Math.max(1.5, Math.min(3.5, (eff.effectValue || skill.effectValue || 2) * 0.85));
          const bindDur = scaledBase + (effAcc >= 65 ? 1.0 : effAcc >= 30 ? 0.5 : 0);
          bindUntil = Math.max(bindUntil, t + bindDur);
          armorBreakUntil = Math.max(armorBreakUntil, t + 7);
          if (hero.roleId === 'controller') {
            controllerVulnUntil = Math.max(controllerVulnUntil, t + 7);
          }
          enemyAttackTimer = Math.max(enemyAttackTimer, 1.5); // Interrupts Boss attack cadence!
          burstWindowUntil = Math.max(burstWindowUntil, t + 4.5);
          burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
          pushEvent({
            timeSec: t,
            kind: 'bind',
            actorName: hero.name,
            text: `${hero.name} mengunci ${curWave.enemyName} (${bindDur.toFixed(1)}d Stun + Retak Zirah + Burst +20%)!`,
            vfxKey: skill.vfxKey,
            animKey: skill.animKey,
          });
        }
      } else if (skill.effect === 'burst_window') {
        burstWindowUntil = Math.max(burstWindowUntil, t + 5);
        burstWindowBonusPct = Math.max(burstWindowBonusPct, Math.min(40, eff.effectValue || 20));
        if (hero.roleId === 'controller') {
          controllerVulnUntil = Math.max(controllerVulnUntil, t + 7);
        }
      }

      // Support S1 Basic Attack also channels a Qi Mend pulse to the most injured ally (Overheal -> Shield!)
      if (hero.roleId === 'support' && slotIdx === 0) {
        const lowest = [...aliveHeroes].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (lowest) {
          const mendBase = Math.round(lowest.maxHp * 0.032 + hero.maxHp * 0.02 + (hero.stats.spi ?? 0) * 1.4);
          applySupportHeal(hero, lowest, mendBase, false, activeRes.antiHeal);
        }
      }

      // Compute Qi Element application & Qi Reaction (2.5s cooldown)
      let reactionMult = 1.0;
      let reactionPulseCoef = 0;
      let triggeredReaction: QiReactionId | null = null;
      if (skill.appliesQi) {
        const react = reactionCd <= 0 ? resolveQiReaction(enemyAura, hero.qiElement) : null;
        if (react) {
          triggeredReaction = react;
          enemyAura = null;
          reactionCd = QI_REACTION_COOLDOWN_SEC;
          hero.reactionsTriggered += 1;
          totalReactions += 1;
          reactionBreakdown[react] = (reactionBreakdown[react] ?? 0) + 1;
          const rDef = QI_REACTIONS[react];
          // Penghancur/Mage gets 1.25x Qi Reaction multiplier!
          reactionMult = rDef.damageMult * roleProfile.reactionBonusMult;

          if (react === 'uap_meleleh') {
            enemyShield = 0;
            reactionPulseCoef = 2.2;
          } else if (react === 'pecah_zirah') {
            // Unique reaction armor shred that stacks cleanly with skill armor_break!
            reactionArmorShredUntil = Math.max(reactionArmorShredUntil, t + 8);
            reactionPulseCoef = 1.6;
          } else if (react === 'guntur_murka') {
            bindUntil = Math.max(bindUntil, t + 2);
            burstWindowUntil = Math.max(burstWindowUntil, t + 4.5);
            burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
            reactionPulseCoef = 1.8;
          } else if (react === 'api_neraka') {
            burnUntil = Math.max(burnUntil, t + 6);
            enemyWeakenUntil = Math.max(enemyWeakenUntil, t + 6);
            burnSourceHeroId = hero.heroId;
            reactionPulseCoef = 1.5;
          } else if (react === 'resonansi_giok') {
            reactionPulseCoef = 1.4;
            aliveHeroes.forEach((ally) => {
              ally.qi = Math.min(100, ally.qi + 20);
              const cap = Math.round(ally.maxHp * 0.5);
              const addSh = Math.round(ally.maxHp * 0.14);
              const before = ally.shield;
              ally.shield = Math.min(cap, before + Math.round(addSh * 0.75));
              hero.shieldProvided += Math.max(0, ally.shield - before);
            });
          }
        } else {
          enemyAura = hero.qiElement;
        }
      }

      // Compute Separated Damage Buckets with strict 6-Role Damage Coefficients
      const baseStatVal =
        skill.scalingStat === 'def'
          ? hero.stats.def * 1.1 + hero.stats.atk * 0.4
          : skill.scalingStat === 'hp'
            ? hero.stats.hp * 0.28 + hero.stats.atk * 0.45
            : hero.stats.atk;

      // Bucket 1: BaseStat × Skill% × Role Damage Coefficient × Skill DMG% (on S2/S3)
      const skillDmgBonus = slotIdx >= 1 ? 1 + (hero.stats.skillDmgPct ?? 0) / 100 : 1.0;
      const skillBucket = baseStatVal * (eff.multPct / 100) * roleProfile.dmgCoef * skillDmgBonus;

      // Bucket 2: (1 + DMG% + Boss% + Execute + Support +25% DMG Buff + Artifact Buffs)
      const atkBuffPct =
        (teamAtkBuffUntil >= t ? teamAtkBuffPct : 0) +
        (supportDmgBuffUntil >= t ? 25 : 0) +
        (jadeBellAtkUntil >= t ? 10 : 0);
      const bossPct = curWave.isBoss ? hero.stats.bossDmg : 0;
      const enemyHpRatio = enemyHp / Math.max(1, enemyMaxHp);
      const roleExecPct =
        roleProfile.executeThreshold > 0 && enemyHpRatio <= roleProfile.executeThreshold
          ? roleProfile.executeBonusPct
          : 0;
      const skillExecPct =
        skill.effect === 'execute' && enemyHpRatio <= 0.45 ? (eff.effectValue || 30) : 0;
      // Lin Ying S3 Execute resets S2 cooldown & refunds +35 Qi on low-HP target!
      if (hero.heroId === 'lin_ying' && slotIdx === 2 && enemyHpRatio <= 0.35) {
        hero.qi = Math.min(100, hero.qi + 35);
        hero.s2Cd = 0;
      }
      const aoePct = skill.effect === 'aoe_sweep' && !curWave.isBoss ? (eff.effectValue || 25) : 0;
      const berserkPct = hero.heroId === 'lei_gang' && hero.hp / hero.maxHp < 0.6 ? 25 : 0;
      const dmgPctBucket = 1 + (atkBuffPct + bossPct + roleExecPct + skillExecPct + aoePct + berserkPct) / 100;

      // Bucket 3: Raw Stat vs Enemy Counter-Stat -> Effective Combat Ceiling
      // Overstacking CRIT > 100% counters Enemy Anti-Crit; Assassin excess > 100% converts 0.5x to Crit DMG!
      const netCrit = Math.max(0, hero.stats.crit - activeRes.critRes);
      const critChance = Math.min(COMBAT_EFFECTIVE_CAPS.crit, netCrit);
      const isCrit = rng() * 100 < critChance;
      const assassinOverflowCritDmg =
        hero.roleId === 'assassin' && netCrit > COMBAT_EFFECTIVE_CAPS.crit
          ? Math.min(50, Math.round((netCrit - COMBAT_EFFECTIVE_CAPS.crit) * 0.5))
          : 0;
      const effCritDmg = Math.max(
        COMBAT_EFFECTIVE_CAPS.critDmgMin,
        hero.stats.critDmg +
          (teamCritBuffUntil >= t ? teamCritBuffPct : 0) +
          assassinOverflowCritDmg +
          hero.spdOverflowCritDmg,
      );
      const critBucket = isCrit ? effCritDmg / 100 : 1.0;

      // Bucket 4: Accuracy vs Evasion
      const hitChance = Math.max(30, Math.min(100, hero.stats.acc - activeRes.eva));
      const hitBucket = rng() * 100 <= hitChance ? 1.0 : 0.45;

      // Bucket 5: DEF / Penetrasi (Dynamic Armor Break + Stackable Pecah Zirah + Unique Sky Mirror Shatter!)
      let brokenEnemyRed = activeRes.dmgRed;
      if (armorBreakUntil >= t) {
        brokenEnemyRed = Math.max(0, Math.round(brokenEnemyRed * (1 - armorBreakPct / 100) - 8));
      }
      if (reactionArmorShredUntil >= t) {
        brokenEnemyRed = Math.max(0, brokenEnemyRed - 18);
      }
      if (skyMirrorShatterUntil >= t) {
        brokenEnemyRed = Math.max(0, brokenEnemyRed - 18);
      }
      const effArmorPen = Math.min(COMBAT_EFFECTIVE_CAPS.armorPen, hero.stats.armorPen);
      const effEnemyRed = Math.max(0, brokenEnemyRed - effArmorPen);
      const shatterPct =
        effArmorPen > brokenEnemyRed
          ? Math.min(25, (effArmorPen - brokenEnemyRed) * 0.3)
          : 0;
      const defPenBucket = Math.max(0.3, 1 - Math.min(65, effEnemyRed) / 100) * (1 + shatterPct / 100);

      // Bucket 6: Reaksi Qi
      const reactionBucket = reactionMult;

      // Bucket 7: Final DMG (Calibrated Thunder Banner +10% +1.2%/lv + Unique Artifact & Debuff windows!)
      const thunderExtraBurst =
        squadArtifact?.def.id === 'thunder_banner' && burstWindowUntil >= t
          ? Math.round(10 + (squadArtifact.level - 1) * 1.2)
          : 0;
      if (thunderExtraBurst > 0 && t > thunderWindowCountedUntil) {
        artifactTriggers += 1;
        thunderWindowCountedUntil = burstWindowUntil;
      }
      const burstPct =
        (burstWindowUntil >= t ? burstWindowBonusPct : 0) +
        thunderExtraBurst +
        (controllerVulnUntil >= t ? 24 : 0) +
        (skyMirrorShatterUntil >= t ? 12 : 0) +
        (furnaceBurnUntil >= t ? 8 : 0) +
        (asuraEmpowerUntil >= t ? 10 : 0) +
        (enemyWeakenUntil >= t && curWave.isBoss ? 12 : 0);
      const finalDmgBucket =
        input.matchupMult *
        teamBossMult *
        (1 + (burstPct + (hero.stats.finalDmgPct ?? 0)) / 100);

      // Team-scaled Reaction Pulse prevents 68x Support vs Assassin reaction disparity!
      const avgTeamAtk = aliveHeroes.reduce((s, h) => s + h.stats.atk, 0) / aliveHeroes.length;
      const reactionPulseDmg =
        reactionPulseCoef > 0
          ? Math.round(avgTeamAtk * reactionPulseCoef * roleProfile.reactionBonusMult * (1 + bossPct / 100) * defPenBucket * finalDmgBucket)
          : 0;
      if (triggeredReaction === 'api_neraka') {
        burnTickDmg = Math.max(
          burnTickDmg,
          Math.round(avgTeamAtk * 0.85 * (1 + bossPct / 100) * defPenBucket * finalDmgBucket),
        );
      }

      const finalDamage = Math.max(
        1,
        Math.round(skillBucket * dmgPctBucket * critBucket * hitBucket * defPenBucket * reactionBucket * finalDmgBucket) +
          reactionPulseDmg,
      );

      // Apply damage against enemy shield then HP (or multi-bar in Unlimited HP mode)
      applyEnemyDamage(finalDamage, t, curWave.enemyName);
      hero.totalDamage += finalDamage;

      // Lifesteal sustain: Raw Lifesteal - Enemy Anti-Heal, THEN capped at 25% effective!
      const asuraAntiHealCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
      const effAntiHeal = Math.max(
        0,
        Math.round(
          activeRes.antiHeal *
            (1 - Math.min(85, input.formationAntiHealResistPct + asuraAntiHealCut) / 100),
        ),
      );
      const netLifesteal = Math.min(
        COMBAT_EFFECTIVE_CAPS.lifesteal,
        Math.max(0, hero.stats.lifesteal - effAntiHeal),
      );
      if (netLifesteal > 0) {
        const leach = Math.round((finalDamage * netLifesteal) / 340);
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + leach);
        hero.totalHeal += hero.hp - before;
      }

      if (triggeredReaction) {
        const rDef = QI_REACTIONS[triggeredReaction];
        const extraNote =
          triggeredReaction === 'resonansi_giok' ? ' +20 Qi & Perisai Tim' : '';
        pushEvent({
          timeSec: t,
          kind: 'reaction',
          actorName: hero.name,
          reactionId: triggeredReaction,
          damage: finalDamage,
          text: `[${rDef.name}!] ${hero.name} memicu ${rDef.elementsLabel} (${finalDamage.toLocaleString('id-ID')} DMG${extraNote})!`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      } else if (slotIdx === 2) {
        pushEvent({
          timeSec: t,
          kind: 'ultimate',
          actorName: hero.name,
          damage: finalDamage,
          text: `[ULT] ${hero.name} melepaskan ${skill.name}${skill.effect === 'team_heal' ? ' (Heal Regu!)' : ` (${finalDamage.toLocaleString('id-ID')} DMG)`}!`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      }

      if (victory) break;
    }

    if (victory) break;

    // Enemy retaliation (paused while Bound/Stunned! Real Front/Back aggro + Taunt + Tank AoE Guard + Qi-on-Hit + Anti-Overkill accounting)
    if (bindUntil < t && (isUnlimited || enemyHp > 0)) {
      enemyAttackTimer -= dt;
      if (enemyAttackTimer <= 0) {
        const slowBonus = enemySlowUntil >= t ? 0.5 : 0;
        enemyAttackTimer = (curWave.isBoss ? 2.0 : 2.5) + slowBonus;
        bossAttackCount += 1;

        const enrageAtkMult = isUnlimited ? 1 + Math.min(30, maxEnragePhase) * 0.15 : 1;
        const exposureMult = 1 + input.formationDmgTakenPenaltyPct / 100;
        const enemyWeakenMult = enemyWeakenUntil >= t ? 0.86 : 1.0;
        const enemyScaleK = Math.max(150, curWave.atk * enrageAtkMult * 1.4);

        const dealEnemyHit = (target: SimHero, atkMult: number) => {
          const effEva = Math.min(
            COMBAT_EFFECTIVE_CAPS.eva,
            Math.max(0, target.stats.eva - (activeRes.acc ?? 0)),
          );
          const debuffMult = teamDebuffActiveUntil >= t ? 1.15 : 1.0;
          const preMit = Math.max(
            1,
            Math.round(curWave.atk * atkMult * enrageAtkMult * exposureMult * debuffMult * enemyWeakenMult),
          );
          if (rng() * 100 < effEva * 0.65) {
            target.damageMitigated += preMit;
            return;
          }
          const effRed = Math.min(
            COMBAT_EFFECTIVE_CAPS.dmgRed,
            Math.max(0, target.stats.dmgRed - (activeRes.armorPen ?? 0)),
          );
          const defMit = computeDefMitigation(target.stats.def, enemyScaleK, (activeRes.armorPen ?? 0) * 0.5);
          const effBlock = Math.min(
            COMBAT_EFFECTIVE_CAPS.blockPct,
            Math.max(0, (target.stats.blockPct ?? 0) - Math.round((activeRes.armorPen ?? 0) * 0.7)),
          );
          const didBlock = rng() * 100 < effBlock;
          const blockCut = didBlock ? 0.65 : 1.0;
          const postMit = Math.max(1, Math.round(preMit * (1 - effRed / 100) * (1 - defMit) * blockCut));

          // Anti-Overkill Accounting: clamp damageTaken to actual HP + Shield capacity; credit mitigation separately!
          const effectiveHit = Math.min(target.hp + target.shield, postMit);
          target.damageTaken += effectiveHit;
          let rem = effectiveHit;
          let absorbed = 0;
          if (target.shield > 0) {
            absorbed = Math.min(target.shield, rem);
            target.shield -= absorbed;
            rem -= absorbed;
            // Zhen Wu reflects 85% DEF back to enemy when blocking with his Qi Shield!
            if (target.heroId === 'zhen_wu' && absorbed > 0) {
              const reflect = Math.max(1, Math.round(target.stats.def * 0.85));
              applyEnemyDamage(reflect, t, curWave.enemyName);
              target.totalDamage += reflect;
            }
          }
          target.damageMitigated += Math.max(0, preMit - postMit) + absorbed;
          target.hp = Math.max(0, target.hp - rem);

          // Qi-on-Hit-Taken: Tanks gain +14 Qi (+18 on Block!), other Roles +6 Qi when surviving a hit!
          if (target.hp > 0) {
            const hitQi = target.roleId === 'tank' ? (didBlock ? 18 : 14) : 6;
            target.qi = Math.min(100, target.qi + hitQi);
          }
        };

        // Boss AoE Shockwave every 4th boss turn (~8s): Front-line Tank AoE Guard intercepts 35% of backline AoE!
        if (curWave.isBoss && bossAttackCount % 4 === 0) {
          teamDebuffActiveUntil = Math.max(teamDebuffActiveUntil, t + 4);
          const guardTank = aliveHeroes.find((h) => h.roleId === 'tank' && h.isFrontLine);
          if (guardTank && aliveHeroes.length > 1) {
            const protectedAllies = aliveHeroes.filter((h) => h !== guardTank);
            protectedAllies.forEach((ally) => dealEnemyHit(ally, 0.42 * 0.65));
            dealEnemyHit(guardTank, 0.42 + 0.42 * 0.35 * protectedAllies.length);
          } else {
            aliveHeroes.forEach((hero) => dealEnemyHit(hero, 0.42));
          }
        } else {
          // Real Slot-Aware & Taunt-Aware Single-Target Aggro
          const weights = aliveHeroes.map((h) => {
            if (tauntUntil >= t && tauntHeroId === h.heroId) return 26;
            let w = getRoleCombatProfile(h.roleId).aggroWeight;
            if (h.roleId === 'tank' && !h.isFrontLine) w = Math.max(1, w * 0.35);
            else if (h.roleId !== 'tank' && h.roleId !== 'fighter' && h.isFrontLine) w = w * 3.5;
            return w;
          });
          const totalWeight = weights.reduce((a, b) => a + b, 0);
          let roll = rng() * totalWeight;
          let target = aliveHeroes[0];
          for (let i = 0; i < aliveHeroes.length; i++) {
            roll -= weights[i];
            if (roll <= 0) {
              target = aliveHeroes[i];
              break;
            }
          }
          if (target) dealEnemyHit(target, 1.0);
        }
      }
    }
  }

  const survived = squad.some((h) => h.hp > 0);
  if (isUnlimited) {
    victory = survived;
  }

  const totalDamage = squad.reduce((sum, h) => sum + h.totalDamage, 0) + artifactTotalDamage;
  const totalTeamMaxHp = Math.max(1, squad.reduce((sum, h) => sum + h.maxHp, 0));
  const totalTeamTank = Math.max(
    1,
    squad.reduce((sum, h) => sum + h.damageTaken + h.damageMitigated + h.shieldProvided, 0),
  );
  const heroSummaries: BattleHeroSummary[] = squad
    .map((h) => ({
      heroId: h.heroId,
      name: h.name,
      roleId: h.roleId,
      qiElement: h.qiElement,
      totalDamage: h.totalDamage,
      totalHeal: h.totalHeal,
      damageTaken: h.damageTaken,
      damageMitigated: h.damageMitigated,
      shieldProvided: h.shieldProvided,
      ultimatesCast: h.ultimatesCast,
      reactionsTriggered: h.reactionsTriggered,
      survived: h.hp > 0,
    }))
    .sort((a, b) => b.totalDamage - a.totalDamage);

  // Multi-role MVP scoring: rewards top DPS, Clutch Healers, and Frontline Tanks fairly!
  const scoreMvp = (h: BattleHeroSummary) =>
    h.totalDamage / Math.max(1, totalDamage) +
    ((h.totalHeal + (h.shieldProvided ?? 0)) / totalTeamMaxHp) * 0.35 +
    ((h.damageTaken + (h.damageMitigated ?? 0) + (h.shieldProvided ?? 0)) / totalTeamTank) * 0.25;
  const mvpHeroId =
    [...heroSummaries].sort((a, b) => scoreMvp(b) - scoreMvp(a))[0]?.heroId ?? input.heroIds[0] ?? 'kael';

  pushEvent({
    timeSec: endTime,
    kind: 'result',
    actorName: input.title,
    text:
      isUnlimited
        ? `${survived ? 'Bertahan penuh 60d' : `Regu tumbang di ${endTime.toFixed(1)}d`} — ${totalDamage.toLocaleString('id-ID')} DMG · ${barsBroken} Bar Pecah (Fase Murka ×${maxEnragePhase}) · ${totalReactions} Reaksi Qi!`
        : input.mode === 'boss'
          ? `Serangan selesai (${endTime.toFixed(1)}d) — Total ${totalDamage.toLocaleString('id-ID')} DMG · ${totalReactions} Reaksi Qi!`
          : victory
            ? `VICTORY dalam ${endTime.toFixed(1)}d — Total ${totalDamage.toLocaleString('id-ID')} DMG · ${totalReactions} Reaksi Qi!`
            : `DEFEAT (${endTime.toFixed(1)}d) — Total ${totalDamage.toLocaleString('id-ID')} DMG · Tingkatkan jurus/gear!`,
  });

  return {
    mode: input.mode,
    title: input.title,
    victory,
    durationSec: Number(endTime.toFixed(1)),
    totalDamage,
    mvpHeroId,
    formationName: input.formationName,
    reactionsTriggered: totalReactions,
    reactionBreakdown,
    unlimitedHp: isUnlimited || undefined,
    barsBroken: isUnlimited ? barsBroken : undefined,
    maxEnragePhase: isUnlimited ? maxEnragePhase : undefined,
    survived,
    artifactName: squadArtifact?.def.name,
    artifactTriggers: squadArtifact ? artifactTriggers : undefined,
    heroSummaries,
    timelineEvents: timeline,
  };
}

// ============================================================================
// DETERMINISTIC 4v4 HERO-VS-HERO ARENA SIMULATION (0.5s STEP, MAX 60s)
// ============================================================================

export interface PvpTeamSpec {
  name: string;
  heroIds: string[];
  frontHeroIds?: string[];
  heroStatsMap: Record<string, HeroComputedStats>;
  heroStars?: Record<string, number>;
  skillLevels: Record<string, [number, number, number]>;
  formationName: string;
  formationHpPct: number;
  formationAtkPct: number;
  formationCritDmgPct: number;
  formationDmgRedPct: number;
  formationAntiHealResistPct: number;
  formationDmgTakenPenaltyPct: number;
  artifactId: ArtifactId | null;
  artifactLevel: number;
  qiGainBonusPct?: number;
}

export interface PvpBattleSimInput {
  title: string;
  attacker: PvpTeamSpec;
  defender: PvpTeamSpec;
  seed?: number;
  maxDurationSec?: number;
}

interface PvpHero extends SimHero {
  side: 'atk' | 'def';
  aura: QiElement | null;
  armorBreakUntil: number;
  bindUntil: number;
  burnUntil: number;
  burnTickDmg: number;
  antiHealDebuffUntil: number;
}

interface PvpTeamRuntime {
  spec: PvpTeamSpec;
  heroes: PvpHero[];
  reactionCd: number;
  teamAtkBuffUntil: number;
  teamCritBuffUntil: number;
  burstWindowUntil: number;
  burstWindowBonusPct: number;
  artifactTriggers: number;
  totalReactions: number;
  reactionBreakdown: Partial<Record<QiReactionId, number>>;
}

function buildPvpTeam(side: 'atk' | 'def', spec: PvpTeamSpec): PvpTeamRuntime {
  const heroes: PvpHero[] = spec.heroIds
    .filter((id) => Boolean(HERO_MAP[id]) && Boolean(spec.heroStatsMap[id]))
    .map((id) => {
      const hero = HERO_MAP[id];
      const base = spec.heroStatsMap[id];
      const stats: HeroComputedStats = {
        ...base,
        atk: Math.round(base.atk * (1 + spec.formationAtkPct / 100)),
        hp: Math.round(base.hp * (1 + spec.formationHpPct / 100)),
        crit: Math.max(0, base.crit),
        critDmg: Math.max(COMBAT_EFFECTIVE_CAPS.critDmgMin, base.critDmg + spec.formationCritDmgPct),
        dmgRed: Math.max(0, base.dmgRed + spec.formationDmgRedPct),
        eva: Math.max(0, base.eva),
        lifesteal: Math.max(0, base.lifesteal),
      };
      const maxHp = Math.max(1200, Math.round(stats.hp * 6.0));
      const actionInterval = Math.max(1.0, Math.min(2.0, 2.05 - stats.spd * 0.0022));
      const spdOverflowCritDmg = stats.spd > 477 ? Math.min(25, Math.round((stats.spd - 477) * 0.08)) : 0;
      const isFrontLine = spec.frontHeroIds
        ? spec.frontHeroIds.includes(id)
        : hero.roleId === 'tank' || hero.roleId === 'fighter';
      return {
        side,
        heroId: id,
        name: hero.name,
        roleId: hero.roleId,
        qiElement: hero.qiElement,
        stars: Math.max(1, spec.heroStars?.[id] ?? 1),
        isFrontLine,
        stats,
        skillLevels: spec.skillLevels[id] ?? [1, 1, 1],
        maxHp,
        hp: maxHp,
        shield: 0,
        qi: 20,
        s2Cd: 0.5,
        actionTimer: side === 'atk' ? 0.5 : 0.65,
        actionInterval,
        spdOverflowCritDmg,
        healHoldCount: 0,
        totalDamage: 0,
        totalHeal: 0,
        damageTaken: 0,
        damageMitigated: 0,
        shieldProvided: 0,
        ultimatesCast: 0,
        reactionsTriggered: 0,
        aura: null,
        armorBreakUntil: -1,
        bindUntil: -1,
        burnUntil: -1,
        burnTickDmg: 0,
        antiHealDebuffUntil: -1,
      };
    });

  return {
    spec,
    heroes,
    reactionCd: 0,
    teamAtkBuffUntil: -1,
    teamCritBuffUntil: -1,
    burstWindowUntil: -1,
    burstWindowBonusPct: 0,
    artifactTriggers: 0,
    totalReactions: 0,
    reactionBreakdown: {},
  };
}

/**
 * Pure deterministic 4v4 Hero-vs-Hero simulation for Murim Arena.
 * Runs 0.5s steps up to 60s using front/back 2+2 targeting, formation modifiers,
 * S1-S4 skills, 0-100 Qi, 5 Murim Qi Reactions, Squad Artifacts, and all 7 Damage Buckets.
 */
export function runPvpBattleSimulation(input: PvpBattleSimInput): BattleSimReport {
  const rng = createSeededRng(input.seed ?? 4242);
  const dt = 0.5;
  const maxTime = input.maxDurationSec ?? 60;

  const atkTeam = buildPvpTeam('atk', input.attacker);
  const defTeam = buildPvpTeam('def', input.defender);
  const timeline: BattleTimelineEvent[] = [];

  const pushEvent = (ev: BattleTimelineEvent) => {
    if (timeline.length < 56) timeline.push(ev);
  };

  pushEvent({
    timeSec: 0,
    kind: 'wave',
    actorName: input.defender.name,
    text: `Duel 4v4 dimulai: ${input.attacker.name} [${input.attacker.formationName}] vs ${input.defender.name} [${input.defender.formationName}]!`,
  });

  const pickTarget = (enemyTeam: PvpTeamRuntime, attackerRole: PvpHero['roleId']): PvpHero | null => {
    const alive = enemyTeam.heroes.filter((h) => h.hp > 0);
    if (alive.length === 0) return null;
    // Assassins can slip past front-line to strike back-line carries (55% chance)
    if (attackerRole === 'assassin' && rng() < 0.55) {
      const back = alive.filter((h) => h.roleId !== 'tank' && h.roleId !== 'fighter');
      if (back.length > 0) return back[Math.floor(rng() * back.length)];
    }
    const front = alive.filter((h) => h.isFrontLine);
    const pool = front.length > 0 ? front : alive;
    return pool[Math.floor(rng() * pool.length)];
  };

  const applyHitToHero = (target: PvpHero, rawDmg: number, targetTeam: PvpTeamRuntime): number => {
    const exposureMult = 1 + targetTeam.spec.formationDmgTakenPenaltyPct / 100;
    const post = Math.max(1, Math.round(rawDmg * exposureMult));
    let dmg = Math.min(target.hp + target.shield, post);
    target.damageTaken += dmg;
    let absorbed = 0;
    if (target.shield > 0) {
      absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      dmg -= absorbed;
    }
    target.damageMitigated += absorbed;
    target.hp = Math.max(0, target.hp - dmg);
    if (target.hp > 0) {
      target.qi = Math.min(100, target.qi + (target.roleId === 'tank' ? 12 : 5));
    }
    return dmg;
  };

  const processArtifact = (team: PvpTeamRuntime, enemy: PvpTeamRuntime, t: number) => {
    const artId = team.spec.artifactId;
    if (!artId || team.spec.artifactLevel <= 0) return;
    const artDef = ARTIFACT_MAP[artId];
    const artLv = team.spec.artifactLevel;
    const alive = team.heroes.filter((h) => h.hp > 0);
    const aliveEnemies = enemy.heroes.filter((h) => h.hp > 0);
    if (!artDef || alive.length === 0 || aliveEnemies.length === 0) return;

    if (artId === 'furnace_dragon' && t > 0 && Math.abs(t % 12) < 0.01) {
      const avgAtk = alive.reduce((s, h) => s + h.stats.atk, 0) / alive.length;
      const fireDmg = Math.max(1, Math.round(avgAtk * (1.2 + artLv * 0.2)));
      aliveEnemies.forEach((foe) => {
        applyHitToHero(foe, Math.round(fireDmg * 0.55), enemy);
      });
      alive[0].totalDamage += Math.round(fireDmg * 0.55 * aliveEnemies.length);
      team.artifactTriggers += 1;
      if (team === atkTeam) {
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: artDef.name,
          damage: Math.round(fireDmg * 0.55 * aliveEnemies.length),
          text: `[Pusaka] ${artDef.name} Lv.${artLv} menghanguskan seluruh regu lawan!`,
        });
      }
    } else if (artId === 'jade_bell' && t > 0 && Math.abs(t % 14) < 0.01) {
      alive.forEach((ally) => {
        ally.qi = Math.min(100, ally.qi + 15);
        ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * (0.12 + artLv * 0.012)));
      });
      team.artifactTriggers += 1;
      if (team === atkTeam) {
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: artDef.name,
          text: `[Pusaka] ${artDef.name} Lv.${artLv} memberi Perisai Tim & +15 Qi!`,
        });
      }
    } else if (artId === 'sky_mirror' && t > 0 && Math.abs((t - 5) % 15) < 0.01) {
      aliveEnemies.forEach((foe) => {
        foe.armorBreakUntil = Math.max(foe.armorBreakUntil, t + 8);
      });
      team.artifactTriggers += 1;
    } else if (artId === 'asura_chalice' && t > 0 && Math.abs(t % 15) < 0.01) {
      let healed = 0;
      alive.forEach((ally) => {
        const before = ally.hp;
        ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * (0.09 + artLv * 0.01)));
        healed += ally.hp - before;
      });
      alive[0].totalHeal += healed;
      team.artifactTriggers += 1;
    }
  };

  const processTeamTurn = (team: PvpTeamRuntime, enemy: PvpTeamRuntime, t: number) => {
    team.reactionCd = Math.max(0, team.reactionCd - dt);
    const alive = team.heroes.filter((h) => h.hp > 0);
    if (alive.length === 0) return;

    // Every 1.0s: Passive HP Regen (hpRegenPct) & Burn DoT on enemies
    if (Math.abs((t * 10) % 10) < 0.01) {
      alive.forEach((h) => {
        const rawRegen = h.stats.hpRegenPct ?? 0;
        if (rawRegen <= 0 || h.hp >= h.maxHp) return;
        const antiCut = h.antiHealDebuffUntil >= t ? 0.5 : 1.0;
        const effRegen = Math.min(COMBAT_EFFECTIVE_CAPS.hpRegenPct, rawRegen) * antiCut;
        const gain = Math.max(1, Math.round((h.maxHp * effRegen) / 100));
        const before = h.hp;
        h.hp = Math.min(h.maxHp, h.hp + gain);
        h.totalHeal += h.hp - before;
      });
      enemy.heroes.forEach((foe) => {
        if (foe.hp > 0 && foe.burnUntil >= t && foe.burnTickDmg > 0) {
          const dot = Math.max(1, Math.round(foe.burnTickDmg));
          applyHitToHero(foe, dot, enemy);
          alive[0].totalDamage += dot;
        }
      });
    }

    processArtifact(team, enemy, t);

    for (const hero of alive) {
      hero.s2Cd = Math.max(0, hero.s2Cd - dt);
      if (hero.bindUntil >= t) continue; // Stunned/Bound
      hero.actionTimer -= dt;
      if (hero.actionTimer > 0) continue;
      hero.actionTimer = hero.actionInterval;

      const target = pickTarget(enemy, hero.roleId);
      if (!target) break;

      const kit = SKILL_KIT_MAP[hero.heroId];
      if (!kit) continue;

      let slotIdx: 0 | 1 | 2 = 0;
      if (hero.qi >= 100) slotIdx = 2;
      else if (hero.s2Cd <= 0) slotIdx = 1;

      const skill = kit.skills[slotIdx];
      const baseEff = getSkillEffectiveValues(skill, hero.skillLevels[slotIdx]);
      // ★3 S2 Evolution (-1s CD, +15% mult, +25% effect) & ★5 S3 Ultimate Evolution (+25% mult, +25% effect)
      const eff =
        slotIdx === 1 && hero.stars >= 3
          ? {
              multPct: Math.round(baseEff.multPct * 1.15),
              cooldownSec: Math.max(2, baseEff.cooldownSec - 1),
              effectValue: Math.round(baseEff.effectValue * 1.25),
            }
          : slotIdx === 2 && hero.stars >= 5
            ? {
                multPct: Math.round(baseEff.multPct * 1.25),
                cooldownSec: baseEff.cooldownSec,
                effectValue: Math.round(baseEff.effectValue * 1.25),
              }
            : baseEff;

      if (slotIdx === 2) {
        hero.qi = 0;
        hero.ultimatesCast += 1;
      } else {
        if (slotIdx === 1) hero.s2Cd = eff.cooldownSec;
        const qiBonus = Math.min(120, Math.max(0, (team.spec.qiGainBonusPct ?? 0) + (hero.stats.qiGainPct ?? 0)));
        const qiGain = Math.round(skill.qiGain * (1 + qiBonus / 100));
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      // Utility skill effects
      const roleProfile = getRoleCombatProfile(hero.roleId);
      if (skill.effect === 'team_heal') {
        const baseHeal = hero.maxHp * (eff.effectValue / 100) * 0.7 + (hero.stats.spi ?? 0) * 2.5;
        alive.forEach((ally) => {
          ally.antiHealDebuffUntil = -1; // Cleanse
          const healMult = Math.max(
            0.25,
            1 + (hero.stats.healingPowerPct ?? 0) / 100 + (ally.stats.healingReceivedPct ?? 0) / 100,
          );
          const healAmt = Math.round(baseHeal * healMult);
          const missing = Math.max(0, ally.maxHp - ally.hp);
          const direct = Math.min(missing, healAmt);
          ally.hp += direct;
          let rec = direct;
          const over = Math.max(0, healAmt - direct);
          if (over > 0 && roleProfile.overhealShieldCapPct > 0) {
            const cap = Math.round(ally.maxHp * (roleProfile.overhealShieldCapPct / 100));
            const addSh = Math.max(0, Math.min(over, cap - ally.shield));
            ally.shield += addSh;
            rec += addSh;
          }
          hero.totalHeal += rec;
        });
      } else if (skill.effect === 'team_shield') {
        const shieldAmt = Math.round(hero.maxHp * (eff.effectValue / 100) * 0.65 * (1 + (hero.stats.healingPowerPct ?? 0) / 100));
        alive.forEach((ally) => {
          const before = ally.shield;
          ally.shield = Math.min(Math.round(ally.maxHp * 0.45), Math.max(ally.shield, shieldAmt));
          if (hero.roleId === 'support') hero.totalHeal += Math.max(0, ally.shield - before);
        });
      } else if (skill.effect === 'atk_buff') {
        team.teamAtkBuffUntil = Math.max(team.teamAtkBuffUntil, t + 6);
      } else if (skill.effect === 'crit_buff') {
        team.teamCritBuffUntil = Math.max(team.teamCritBuffUntil, t + 6);
      } else if (skill.effect === 'armor_break') {
        target.armorBreakUntil = Math.max(target.armorBreakUntil, t + 7);
      } else if (skill.effect === 'bind') {
        target.bindUntil = Math.max(target.bindUntil, t + (skill.effectValue ?? 2));
        team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 4);
        team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, 20);
        if (team === atkTeam) {
          pushEvent({
            timeSec: t,
            kind: 'bind',
            actorName: hero.name,
            text: `${hero.name} mengunci ${target.name} lawan (Bind + Burst Window +20%)!`,
            vfxKey: skill.vfxKey,
            animKey: skill.animKey,
          });
        }
      } else if (skill.effect === 'burst_window') {
        team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 5);
        team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, eff.effectValue || 20);
      }

      // Qi Aura & Qi Reaction (5 Murim Qi Reactions, 2.5s CD)
      let reactionMult = 1.0;
      let triggeredReaction: QiReactionId | null = null;
      if (skill.appliesQi) {
        const react = team.reactionCd <= 0 ? resolveQiReaction(target.aura, hero.qiElement) : null;
        if (react) {
          triggeredReaction = react;
          target.aura = null;
          team.reactionCd = QI_REACTION_COOLDOWN_SEC;
          hero.reactionsTriggered += 1;
          team.totalReactions += 1;
          team.reactionBreakdown[react] = (team.reactionBreakdown[react] ?? 0) + 1;
          reactionMult = QI_REACTIONS[react].damageMult;

          if (react === 'uap_meleleh') {
            target.shield = 0;
          } else if (react === 'pecah_zirah') {
            target.armorBreakUntil = Math.max(target.armorBreakUntil, t + 8);
          } else if (react === 'guntur_murka') {
            target.bindUntil = Math.max(target.bindUntil, t + 2);
            team.burstWindowUntil = Math.max(team.burstWindowUntil, t + 4.5);
            team.burstWindowBonusPct = Math.max(team.burstWindowBonusPct, 20);
          } else if (react === 'api_neraka') {
            target.burnUntil = Math.max(target.burnUntil, t + 6);
            target.burnTickDmg = Math.max(target.burnTickDmg, hero.stats.atk * 0.55 * roleProfile.dmgCoef);
            target.antiHealDebuffUntil = Math.max(target.antiHealDebuffUntil, t + 6);
          } else if (react === 'resonansi_giok') {
            alive.forEach((ally) => {
              ally.qi = Math.min(100, ally.qi + 20);
              ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * 0.1));
            });
          }
        } else {
          target.aura = hero.qiElement;
        }
      }

      // 7 Damage Buckets (Hero-vs-Hero with Role Coefficients, Hard Caps & RPG DEF Mitigation)
      const baseStatVal =
        skill.scalingStat === 'def'
          ? hero.stats.def * 1.1 + hero.stats.atk * 0.4
          : skill.scalingStat === 'hp'
            ? hero.stats.hp * 0.28 + hero.stats.atk * 0.45
            : hero.stats.atk;

      const skillDmgBonus = slotIdx >= 1 ? 1 + (hero.stats.skillDmgPct ?? 0) / 100 : 1.0;
      const skillBucket = baseStatVal * (eff.multPct / 100) * roleProfile.dmgCoef * skillDmgBonus;
      const atkBuffPct = team.teamAtkBuffUntil >= t ? 22 : 0;
      const targetHpRatio = target.hp / Math.max(1, target.maxHp);
      const roleExec = roleProfile.executeThreshold > 0 && targetHpRatio <= roleProfile.executeThreshold ? roleProfile.executeBonusPct : 0;
      const execPct = (skill.effect === 'execute' && targetHpRatio <= 0.45 ? (eff.effectValue || 30) : 0) + roleExec;
      const dmgPctBucket = 1 + (atkBuffPct + execPct) / 100;

      const netCrit = Math.max(0, hero.stats.crit);
      const critChance = Math.min(COMBAT_EFFECTIVE_CAPS.crit, netCrit);
      const isCrit = rng() * 100 < critChance;
      const assassinOverflow =
        hero.roleId === 'assassin' && netCrit > COMBAT_EFFECTIVE_CAPS.crit
          ? Math.min(50, Math.round((netCrit - COMBAT_EFFECTIVE_CAPS.crit) * 0.5))
          : 0;
      const effCritDmg = Math.max(
        COMBAT_EFFECTIVE_CAPS.critDmgMin,
        hero.stats.critDmg + (team.teamCritBuffUntil >= t ? 25 : 0) + assassinOverflow,
      );
      const critBucket = isCrit ? effCritDmg / 100 : 1.0;

      const effTargetEva = Math.min(COMBAT_EFFECTIVE_CAPS.eva, Math.max(0, target.stats.eva - Math.max(0, hero.stats.acc - 100) * 0.5));
      const hitChance = Math.max(30, Math.min(100, 100 - effTargetEva * 0.7));
      const hitBucket = rng() * 100 <= hitChance ? 1.0 : 0.45;

      const targetRed =
        target.armorBreakUntil >= t
          ? Math.max(0, Math.round(target.stats.dmgRed * 0.7 - 10))
          : target.stats.dmgRed;
      const effPen = Math.min(COMBAT_EFFECTIVE_CAPS.armorPen, hero.stats.armorPen);
      const effRed = Math.min(COMBAT_EFFECTIVE_CAPS.dmgRed, Math.max(0, targetRed - effPen * 0.4));
      const brokenDef = target.stats.def * (target.armorBreakUntil >= t ? 0.7 : 1);
      const defMit = computeDefMitigation(brokenDef, Math.max(200, hero.stats.atk * 1.1), effPen);
      const defPenBucket = Math.max(0.25, (1 - effRed / 100) * (1 - defMit));

      const thunderExtraBurst =
        team.spec.artifactId === 'thunder_banner' && team.burstWindowUntil >= t
          ? 18 + Math.max(0, team.spec.artifactLevel - 1) * 2
          : 0;
      if (thunderExtraBurst > 0) team.artifactTriggers += 1;
      const burstPct = (team.burstWindowUntil >= t ? team.burstWindowBonusPct : 0) + thunderExtraBurst;
      const finalDmgBucket = 1 + (burstPct + (hero.stats.finalDmgPct ?? 0)) / 100;

      // Progressive Arena PvP burst compression so Early (Bronze/Silver) AND Endgame (Emperor) both last 15-40s!
      const pvpScaleDamp = 1 / (1 + Math.max(0, Math.log10(Math.max(1000, hero.stats.atk) / 1000)) * 1.22);
      const finalDamage = Math.max(
        1,
        Math.round(skillBucket * dmgPctBucket * critBucket * hitBucket * defPenBucket * (reactionMult * roleProfile.reactionBonusMult) * finalDmgBucket * 0.68 * pvpScaleDamp),
      );

      // AoE sweep splashes 35% to other alive defenders
      if (skill.effect === 'aoe_sweep') {
        const aliveFoes = enemy.heroes.filter((f) => f.hp > 0);
        aliveFoes.forEach((foe) => {
          const share = foe === target ? finalDamage : Math.max(1, Math.round(finalDamage * 0.35));
          applyHitToHero(foe, share, enemy);
          hero.totalDamage += share;
        });
      } else {
        applyHitToHero(target, finalDamage, enemy);
        hero.totalDamage += finalDamage;
      }

      // Lifesteal (bounded by COMBAT_EFFECTIVE_CAPS.lifesteal = 25%)
      const antiHealMult = hero.antiHealDebuffUntil >= t ? 0.5 : 1.0;
      const effLs = Math.min(COMBAT_EFFECTIVE_CAPS.lifesteal, hero.stats.lifesteal);
      if (effLs > 0) {
        const leach = Math.round(((finalDamage * effLs) / 300) * antiHealMult);
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + leach);
        hero.totalHeal += hero.hp - before;
      }

      if (team === atkTeam) {
        if (triggeredReaction) {
          const rDef = QI_REACTIONS[triggeredReaction];
          pushEvent({
            timeSec: t,
            kind: 'reaction',
            actorName: hero.name,
            reactionId: triggeredReaction,
            damage: finalDamage,
            text: `[${rDef.name}!] ${hero.name} menghantam ${target.name} (${finalDamage.toLocaleString('id-ID')} DMG)!`,
            vfxKey: skill.vfxKey,
            animKey: skill.animKey,
          });
        } else if (slotIdx === 2) {
          pushEvent({
            timeSec: t,
            kind: 'ultimate',
            actorName: hero.name,
            damage: finalDamage,
            text: `[ULT] ${hero.name} melancarkan ${skill.name} ke ${target.name} (${finalDamage.toLocaleString('id-ID')} DMG)!`,
            vfxKey: skill.vfxKey,
            animKey: skill.animKey,
          });
        }
      }
    }
  };

  let endTime = maxTime;
  for (let t = dt; t <= maxTime + 1e-6; t = Math.round((t + dt) * 10) / 10) {
    processTeamTurn(atkTeam, defTeam, t);
    if (!defTeam.heroes.some((h) => h.hp > 0)) {
      endTime = t;
      break;
    }
    processTeamTurn(defTeam, atkTeam, t);
    if (!atkTeam.heroes.some((h) => h.hp > 0)) {
      endTime = t;
      break;
    }
  }

  const atkAlive = atkTeam.heroes.some((h) => h.hp > 0);
  const defAlive = defTeam.heroes.some((h) => h.hp > 0);
  const atkHpPct =
    atkTeam.heroes.reduce((s, h) => s + h.hp, 0) /
    Math.max(1, atkTeam.heroes.reduce((s, h) => s + h.maxHp, 0));
  const defHpPct =
    defTeam.heroes.reduce((s, h) => s + h.hp, 0) /
    Math.max(1, defTeam.heroes.reduce((s, h) => s + h.maxHp, 0));

  const atkTotalDmg = atkTeam.heroes.reduce((s, h) => s + h.totalDamage, 0);
  const defTotalDmg = defTeam.heroes.reduce((s, h) => s + h.totalDamage, 0);

  let victory: boolean;
  if (atkAlive && !defAlive) victory = true;
  else if (!atkAlive && defAlive) victory = false;
  else if (Math.abs(atkHpPct - defHpPct) > 0.001) victory = atkHpPct > defHpPct;
  else victory = atkTotalDmg >= defTotalDmg;

  const heroSummaries: BattleHeroSummary[] = atkTeam.heroes
    .map((h) => ({
      heroId: h.heroId,
      name: h.name,
      roleId: h.roleId,
      qiElement: h.qiElement,
      totalDamage: h.totalDamage,
      totalHeal: h.totalHeal,
      damageTaken: h.damageTaken,
      damageMitigated: h.damageMitigated,
      shieldProvided: h.shieldProvided,
      ultimatesCast: h.ultimatesCast,
      reactionsTriggered: h.reactionsTriggered,
      survived: h.hp > 0,
    }))
    .sort((a, b) => b.totalDamage - a.totalDamage);

  const mvpHeroId = heroSummaries[0]?.heroId ?? input.attacker.heroIds[0] ?? 'kael';
  const artDef = input.attacker.artifactId ? ARTIFACT_MAP[input.attacker.artifactId] : null;

  pushEvent({
    timeSec: endTime,
    kind: 'result',
    actorName: input.title,
    text: victory
      ? `MENANG ARENA (${endTime.toFixed(1)}d)! Sisa HP Regu ${Math.round(atkHpPct * 100)}% vs ${Math.round(defHpPct * 100)}% · ${atkTotalDmg.toLocaleString('id-ID')} DMG`
      : `KALAH ARENA (${endTime.toFixed(1)}d). Sisa HP Regu ${Math.round(atkHpPct * 100)}% vs ${Math.round(defHpPct * 100)}% · ${atkTotalDmg.toLocaleString('id-ID')} DMG`,
  });

  return {
    mode: 'arena',
    title: input.title,
    victory,
    durationSec: Number(endTime.toFixed(1)),
    totalDamage: atkTotalDmg,
    mvpHeroId,
    formationName: input.attacker.formationName,
    reactionsTriggered: atkTeam.totalReactions,
    reactionBreakdown: atkTeam.reactionBreakdown,
    survived: atkAlive,
    artifactName: artDef?.name,
    artifactTriggers: artDef ? atkTeam.artifactTriggers : undefined,
    heroSummaries,
    timelineEvents: timeline,
  };
}
