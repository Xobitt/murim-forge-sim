import type {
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
import { getSquadArtifact } from './progression';
import {
  QI_REACTIONS,
  QI_REACTION_COOLDOWN_SEC,
  SKILL_KIT_MAP,
  calcSectLegionBonus,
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
  mode: 'dungeon' | 'abyss' | 'boss';
  title: string;
  state: GameState;
  heroIds: string[];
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
  stats: HeroComputedStats;
  skillLevels: [number, number, number];
  maxHp: number;
  hp: number;
  shield: number;
  qi: number;
  s2Cd: number;
  actionTimer: number;
  actionInterval: number;
  totalDamage: number;
  totalHeal: number;
  damageTaken: number;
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
  const legion = calcSectLegionBonus(input.state);
  const inferredSquadId = (HERO_MAP[input.heroIds[0]]?.squadId ?? 1) as SquadId;
  const squadArtifact = getSquadArtifact(input.state, inferredSquadId);
  const dt = 0.5;
  const maxTime = input.maxDurationSec ?? 60;
  const qiPillMult = input.useQiPill ? 1.25 : 1.0;
  const abyssMult = input.mode === 'abyss' && input.abyssBonusPct ? 1 + input.abyssBonusPct / 100 : 1.0;
  const teamBossMult = input.mode === 'boss' && input.teamBossDmgBonusPct ? 1 + input.teamBossDmgBonusPct / 100 : 1.0;

  // Note: Sect Legion stats (atkPct, hpPct, crit, critDmg, dmgRed, armorPen, acc, lifesteal, finalDmgPct)
  // are ALREADY included in `input.heroStatsMap[id]` via `computeHeroStats()` (0 double-counting!).
  // Only `legion.qiGainPct` (not stored on HeroComputedStats) is applied directly inside the simulation loop.
  const squad: SimHero[] = input.heroIds
    .filter((id) => Boolean(HERO_MAP[id]) && Boolean(input.heroStatsMap[id]))
    .map((id) => {
      const hero = HERO_MAP[id];
      const baseSt = input.heroStatsMap[id];
      const stats: HeroComputedStats = {
        ...baseSt,
        atk: Math.round(baseSt.atk * (1 + input.formationAtkPct / 100) * qiPillMult * abyssMult),
        hp: Math.round(baseSt.hp * (1 + input.formationHpPct / 100) * qiPillMult * abyssMult),
        crit: baseSt.crit,
        critDmg: baseSt.critDmg + input.formationCritDmgPct,
        dmgRed: baseSt.dmgRed + input.formationDmgRedPct + (input.useQiPill ? 12 : 0),
        armorPen: baseSt.armorPen,
        acc: baseSt.acc,
        lifesteal: baseSt.lifesteal,
      };
      const maxHp = Math.max(200, stats.hp * 2);
      // Faster SPD acts more frequently (between 1.0s and 2.0s)
      const actionInterval = Math.max(1.0, Math.min(2.0, 2.05 - stats.spd * 0.0022));
      return {
        heroId: id,
        name: hero.name,
        roleId: hero.roleId,
        qiElement: hero.qiElement,
        stats,
        skillLevels: getHeroSkillLevels(input.state, id),
        maxHp,
        hp: maxHp,
        shield: 0,
        qi: 20, // Slight starting Qi so early rotations feel snappy
        s2Cd: 0.5,
        actionTimer: 0.5,
        actionInterval,
        totalDamage: 0,
        totalHeal: 0,
        damageTaken: 0,
        ultimatesCast: 0,
        reactionsTriggered: 0,
      };
    });

  const timeline: BattleTimelineEvent[] = [];
  const reactionBreakdown: Partial<Record<QiReactionId, number>> = {};
  let totalReactions = 0;
  let artifactTriggers = 0;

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
  let bindUntil = -1;
  let burstWindowUntil = -1;
  let burstWindowBonusPct = 0;
  let burnUntil = -1;
  let burnTickDmg = 0;
  let enemyAttackTimer = 2.0;

  let teamAtkBuffUntil = -1;
  let teamCritBuffUntil = -1;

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
      cumulativeUnlimitedDmg += dmg;
      const newBars = Math.floor(cumulativeUnlimitedDmg / barHp);
      if (newBars > barsBroken) {
        barsBroken = newBars;
        maxEnragePhase = barsBroken;
        if (barsBroken <= 10 || barsBroken % 5 === 0) {
          pushEvent({
            timeSec: atTime,
            kind: 'wave',
            actorName: enemyName,
            text: `Bar Pecah #${barsBroken}! ${enemyName} memasuki Fase Murka ×${maxEnragePhase} (+${maxEnragePhase * 12}% ATK, +${maxEnragePhase * 8}% Counter-Stat)!`,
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

    // Enrage-scaled Counter-Stats for Unlimited HP World Boss (+8% per enrage stack)
    const enrageCounterMult = isUnlimited ? 1 + maxEnragePhase * 0.08 : 1;
    const activeRes: EnemyResistances = isUnlimited
      ? {
          critRes: Math.round(input.enemyResistances.critRes * enrageCounterMult + maxEnragePhase * 3),
          antiHeal: Math.round(input.enemyResistances.antiHeal * enrageCounterMult + maxEnragePhase * 2),
          dmgRed: Math.round(input.enemyResistances.dmgRed * enrageCounterMult + maxEnragePhase * 2),
          eva: Math.round(input.enemyResistances.eva * enrageCounterMult + maxEnragePhase * 2),
        }
      : input.enemyResistances;

    // Api Neraka DoT tick every 1.0s
    if (burnUntil >= t && Math.abs((t * 10) % 10) < 0.01 && !victory && (isUnlimited || enemyHp > 0)) {
      const dot = Math.max(1, Math.round(burnTickDmg));
      applyEnemyDamage(dot, t, curWave.enemyName);
      aliveHeroes[0].totalDamage += dot;
    }
    if (victory) break;

    // Active Squad Artifact Battle Effects (Pusaka Regu)
    if (squadArtifact && !victory && (isUnlimited || enemyHp > 0)) {
      const artId = squadArtifact.def.id;
      const artLv = squadArtifact.level;
      if (artId === 'furnace_dragon' && t > 0 && Math.abs(t % 12) < 0.01) {
        const avgAtk = aliveHeroes.reduce((s, h) => s + h.stats.atk, 0) / aliveHeroes.length;
        const fireDmg = Math.max(1, Math.round(avgAtk * (1.8 + artLv * 0.28)));
        applyEnemyDamage(fireDmg, t, curWave.enemyName);
        aliveHeroes[0].totalDamage += fireDmg;
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          damage: fireDmg,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} menyemburkan api AoE (${fireDmg.toLocaleString('id-ID')} DMG)!`,
        });
      } else if (artId === 'jade_bell' && t > 0 && Math.abs(t % 14) < 0.01) {
        aliveHeroes.forEach((ally) => {
          ally.qi = Math.min(100, ally.qi + 15);
          ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * (0.14 + artLv * 0.015)));
        });
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} membangkitkan Perisai Tim & +15 Qi seluruh regu!`,
        });
      } else if (artId === 'sky_mirror' && t > 0 && (Math.abs((t - 5) % 15) < 0.01)) {
        armorBreakUntil = Math.max(armorBreakUntil, t + 8);
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'bind',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} memicu Retak Zirah (-25% DEF musuh, 8d)!`,
        });
      } else if (artId === 'asura_chalice' && t > 0 && Math.abs(t % 15) < 0.01) {
        let totalHealed = 0;
        aliveHeroes.forEach((ally) => {
          const before = ally.hp;
          ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * (0.1 + artLv * 0.012)));
          totalHealed += ally.hp - before;
        });
        aliveHeroes[0].totalHeal += totalHealed;
        artifactTriggers += 1;
        pushEvent({
          timeSec: t,
          kind: 'skill',
          actorName: squadArtifact.def.name,
          text: `[Pusaka] ${squadArtifact.def.name} Lv.${artLv} menekan Anti-Heal & memulihkan regu!`,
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

      // Priority: S3 Ultimate (100 Qi) > S2 Active (off CD) > S1 Basic
      let slotIdx: 0 | 1 | 2 = 0;
      if (hero.qi >= 100) slotIdx = 2;
      else if (hero.s2Cd <= 0) slotIdx = 1;

      const skill = kit.skills[slotIdx];
      const eff = getSkillEffectiveValues(skill, hero.skillLevels[slotIdx]);

      if (slotIdx === 2) {
        hero.qi = 0;
        hero.ultimatesCast += 1;
      } else {
        if (slotIdx === 1) hero.s2Cd = eff.cooldownSec;
        const qiGain = Math.round(skill.qiGain * (1 + legion.qiGainPct / 100));
        hero.qi = Math.min(100, hero.qi + qiGain);
      }

      // Apply team utility effects (Heal, Shield, Buffs, Debuffs, Bind, Burst Window)
      if (skill.effect === 'team_heal') {
        const healAmt = Math.round(hero.maxHp * (eff.effectValue / 100));
        aliveHeroes.forEach((ally) => {
          const before = ally.hp;
          ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
          hero.totalHeal += ally.hp - before;
        });
      } else if (skill.effect === 'team_shield') {
        const shieldAmt = Math.round(hero.maxHp * (eff.effectValue / 100));
        aliveHeroes.forEach((ally) => {
          ally.shield = Math.max(ally.shield, shieldAmt);
        });
      } else if (skill.effect === 'atk_buff') {
        teamAtkBuffUntil = Math.max(teamAtkBuffUntil, t + 6);
      } else if (skill.effect === 'crit_buff') {
        teamCritBuffUntil = Math.max(teamCritBuffUntil, t + 6);
      } else if (skill.effect === 'armor_break') {
        armorBreakUntil = Math.max(armorBreakUntil, t + 7);
      } else if (skill.effect === 'bind') {
        bindUntil = Math.max(bindUntil, t + (skill.effectValue ?? 2));
        burstWindowUntil = Math.max(burstWindowUntil, t + 4);
        burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
        pushEvent({
          timeSec: t,
          kind: 'bind',
          actorName: hero.name,
          text: `${hero.name} mengunci ${curWave.enemyName} (Bind + Burst Window +20% Final DMG)!`,
          vfxKey: skill.vfxKey,
          animKey: skill.animKey,
        });
      } else if (skill.effect === 'burst_window') {
        burstWindowUntil = Math.max(burstWindowUntil, t + 5);
        burstWindowBonusPct = Math.max(burstWindowBonusPct, eff.effectValue || 20);
      }

      // Compute Qi Element application & Qi Reaction (2.5s cooldown)
      let reactionMult = 1.0;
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
          reactionMult = rDef.damageMult;

          if (react === 'uap_meleleh') {
            enemyShield = 0; // Shatter enemy shield
          } else if (react === 'pecah_zirah') {
            armorBreakUntil = Math.max(armorBreakUntil, t + 8);
          } else if (react === 'guntur_murka') {
            bindUntil = Math.max(bindUntil, t + 2);
            burstWindowUntil = Math.max(burstWindowUntil, t + 4.5);
            burstWindowBonusPct = Math.max(burstWindowBonusPct, 20);
          } else if (react === 'api_neraka') {
            burnUntil = Math.max(burnUntil, t + 6);
            burnTickDmg = Math.max(burnTickDmg, hero.stats.atk * 0.95);
          } else if (react === 'resonansi_giok') {
            aliveHeroes.forEach((ally) => {
              ally.qi = Math.min(100, ally.qi + 20);
              ally.shield = Math.max(ally.shield, Math.round(ally.maxHp * 0.12));
            });
          }
        } else {
          enemyAura = hero.qiElement;
        }
      }

      // Compute Separated Damage Buckets (skip pure heal ults with tiny base)
      const baseStatVal =
        skill.scalingStat === 'def'
          ? hero.stats.def * 1.45 + hero.stats.atk * 0.45
          : skill.scalingStat === 'hp'
            ? hero.stats.hp * 0.35 + hero.stats.atk * 0.5
            : hero.stats.atk;

      // Bucket 1: BaseStat × Skill%
      const skillBucket = baseStatVal * (eff.multPct / 100);

      // Bucket 2: (1 + DMG% + Boss% + Buffs)
      const atkBuffPct = teamAtkBuffUntil >= t ? 22 : 0;
      const bossPct = curWave.isBoss ? hero.stats.bossDmg : 0;
      const execPct = skill.effect === 'execute' && enemyHp / Math.max(1, enemyMaxHp) <= 0.45 ? (eff.effectValue || 30) : 0;
      const aoePct = skill.effect === 'aoe_sweep' && !curWave.isBoss ? (eff.effectValue || 25) : 0;
      const dmgPctBucket = 1 + (atkBuffPct + bossPct + execPct + aoePct) / 100;

      // Bucket 3: CritMult (vs Enemy Anti-Crit + Super Crit)
      const netCrit = Math.max(0, hero.stats.crit - activeRes.critRes);
      const critChance = Math.min(100, netCrit);
      const isCrit = rng() * 100 < critChance;
      const effCritDmg = hero.stats.critDmg + (teamCritBuffUntil >= t ? 35 : 0);
      const superCritPct = netCrit > 100 ? (netCrit - 100) * 0.5 : 0;
      const critBucket = isCrit ? Math.max(1.2, effCritDmg / 100) * (1 + superCritPct / 100) : 1.0;

      // Bucket 4: Accuracy vs Evasion (Graze = 0.45x damage instead of frustrating full miss)
      const hitChance = Math.max(25, Math.min(100, hero.stats.acc - activeRes.eva));
      const hitBucket = rng() * 100 <= hitChance ? 1.0 : 0.45;

      // Bucket 5: DEF / Penetrasi (vs Enemy Zirah & Armor Break -35%)
      const brokenEnemyRed =
        armorBreakUntil >= t
          ? Math.max(0, Math.round(activeRes.dmgRed * 0.65 - 15))
          : activeRes.dmgRed;
      const effEnemyRed = Math.max(0, brokenEnemyRed - hero.stats.armorPen);
      const shatterPct =
        hero.stats.armorPen > brokenEnemyRed
          ? Math.min(35, (hero.stats.armorPen - brokenEnemyRed) * 0.35)
          : 0;
      const defPenBucket = Math.max(0.25, 1 - Math.min(75, effEnemyRed) / 100) * (1 + shatterPct / 100);

      // Bucket 6: Reaksi Qi
      const reactionBucket = reactionMult;

      // Bucket 7: Final DMG (Burst Window + Thunder Banner Artifact + Bind + Role Matchup + Codex/Meridian/Legion + Boss Passive)
      const thunderExtraBurst =
        squadArtifact?.def.id === 'thunder_banner' && burstWindowUntil >= t
          ? 18 + (squadArtifact.level - 1) * 2
          : 0;
      if (thunderExtraBurst > 0) artifactTriggers += 1;
      const burstPct = (burstWindowUntil >= t ? burstWindowBonusPct : 0) + thunderExtraBurst;
      const finalDmgBucket =
        input.matchupMult *
        teamBossMult *
        (1 + (burstPct + (hero.stats.finalDmgPct ?? 0)) / 100);

      const finalDamage = Math.max(
        1,
        Math.round(skillBucket * dmgPctBucket * critBucket * hitBucket * defPenBucket * reactionBucket * finalDmgBucket),
      );

      // Apply damage against enemy shield then HP (or multi-bar in Unlimited HP mode)
      applyEnemyDamage(finalDamage, t, curWave.enemyName);
      hero.totalDamage += finalDamage;

      // Lifesteal sustain (vs Enemy Anti-Heal, Formation Anti-Heal Resist & Asura Chalice Artifact)
      const asuraAntiHealCut = squadArtifact?.def.id === 'asura_chalice' ? 25 : 0;
      const effAntiHeal = Math.max(
        0,
        Math.round(
          activeRes.antiHeal *
            (1 - Math.min(85, input.formationAntiHealResistPct + asuraAntiHealCut) / 100),
        ),
      );
      const netLifesteal = Math.max(0, hero.stats.lifesteal - effAntiHeal);
      if (netLifesteal > 0) {
        const leach = Math.round((finalDamage * Math.min(40, netLifesteal)) / 320);
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + leach);
        hero.totalHeal += hero.hp - before;
      }

      if (triggeredReaction) {
        const rDef = QI_REACTIONS[triggeredReaction];
        pushEvent({
          timeSec: t,
          kind: 'reaction',
          actorName: hero.name,
          reactionId: triggeredReaction,
          damage: finalDamage,
          text: `[${rDef.name}!] ${hero.name} memicu ${rDef.elementsLabel} (${finalDamage.toLocaleString('id-ID')} DMG)!`,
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

    // Enemy retaliation (paused while Bound/Stunned! Enraged World Boss scales +12% ATK per phase)
    if (bindUntil < t && (isUnlimited || enemyHp > 0)) {
      enemyAttackTimer -= dt;
      if (enemyAttackTimer <= 0) {
        enemyAttackTimer = curWave.isBoss ? 2.0 : 2.5;
        // Prefer attacking front-line Tank/Fighter first
        const frontTargets = aliveHeroes.filter((h) => h.roleId === 'tank' || h.roleId === 'fighter');
        const pool = frontTargets.length > 0 ? frontTargets : aliveHeroes;
        const target = pool[Math.floor(rng() * pool.length)];
        if (target) {
          const effEva = Math.min(75, target.stats.eva);
          const dodged = rng() * 100 < effEva * 0.65;
          if (!dodged) {
            const effRed = Math.min(75, target.stats.dmgRed);
            const exposureMult = 1 + input.formationDmgTakenPenaltyPct / 100;
            const enrageAtkMult = isUnlimited ? 1 + maxEnragePhase * 0.12 : 1;
            const rawIn = curWave.atk * enrageAtkMult * (1 - effRed / 100) * exposureMult;
            const defMit = 100 / (100 + target.stats.def * 0.25);
            let dmgIn = Math.max(1, Math.round(rawIn * defMit));
            target.damageTaken += dmgIn;
            if (target.shield > 0) {
              const abs = Math.min(target.shield, dmgIn);
              target.shield -= abs;
              dmgIn -= abs;
            }
            target.hp = Math.max(0, target.hp - dmgIn);
          }
        }
      }
    }
  }

  const survived = squad.some((h) => h.hp > 0);
  if (isUnlimited) {
    victory = survived;
  }

  const totalDamage = squad.reduce((sum, h) => sum + h.totalDamage, 0);
  const heroSummaries: BattleHeroSummary[] = squad
    .map((h) => ({
      heroId: h.heroId,
      name: h.name,
      roleId: h.roleId,
      qiElement: h.qiElement,
      totalDamage: h.totalDamage,
      totalHeal: h.totalHeal,
      damageTaken: h.damageTaken,
      ultimatesCast: h.ultimatesCast,
      reactionsTriggered: h.reactionsTriggered,
      survived: h.hp > 0,
    }))
    .sort((a, b) => b.totalDamage - a.totalDamage);

  const mvpHeroId = heroSummaries[0]?.heroId ?? input.heroIds[0] ?? 'kael';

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
