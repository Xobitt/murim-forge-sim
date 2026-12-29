import { describe, expect, it } from 'vitest';
import {
  HEROES,
  MAX_SKILL_LEVEL,
  QI_REACTIONS,
  SKILL_KIT_MAP,
  buildExpedition,
  calcSectLegionBonus,
  computeHeroStats,
  createInitialState,
  evaluateSquadFormation,
  getEnemyResistances,
  getSkillEffectiveValues,
  getSkillUpgradeCost,
  resolveExpedition,
  resolveQiReaction,
  runAbyssBattle,
  runBattleSimulation,
  upgradeHeroSkillPure,
} from '../src/core/engine';
import { localWorldBossService } from '../src/services/local/worldBossService';
import type { HeroComputedStats } from '../src/core/types';

function buildStatsMap(state: ReturnType<typeof createInitialState>, heroIds: string[]): Record<string, HeroComputedStats> {
  return Object.fromEntries(heroIds.map((id) => [id, computeHeroStats(state, id)]));
}

describe('v3.4 Part 2: 48 Hero Skills, 5 Qi Reactions, Sect Legion & battleSim', () => {
  it('defines complete 4-skill kits (S1–S4) for all 18 Heroes', () => {
    expect(HEROES).toHaveLength(18);
    HEROES.forEach((hero) => {
      const kit = SKILL_KIT_MAP[hero.id];
      expect(kit).toBeDefined();
      expect(kit.skills).toHaveLength(4);
      expect(kit.skills.map((s) => s.slot)).toEqual(['s1', 's2', 's3', 's4']);
      expect(kit.qiElement).toBe(hero.qiElement);
    });
  });

  it('resolves all 5 Murim Qi Reactions symmetrically and ignores identical elements', () => {
    expect(resolveQiReaction(null, 'bara')).toBeNull();
    expect(resolveQiReaction('bara', 'bara')).toBeNull();
    expect(resolveQiReaction('bara', 'embun')).toBe('uap_meleleh');
    expect(resolveQiReaction('embun', 'bara')).toBe('uap_meleleh');
    expect(resolveQiReaction('embun', 'guntur')).toBe('pecah_zirah');
    expect(resolveQiReaction('guntur', 'embun')).toBe('pecah_zirah');
    expect(resolveQiReaction('bara', 'guntur')).toBe('guntur_murka');
    expect(resolveQiReaction('guntur', 'bara')).toBe('guntur_murka');
    expect(resolveQiReaction('bayangan', 'bara')).toBe('api_neraka');
    expect(resolveQiReaction('bara', 'bayangan')).toBe('api_neraka');
    expect(resolveQiReaction('langit', 'bara')).toBe('resonansi_giok');
    expect(resolveQiReaction('guntur', 'langit')).toBe('resonansi_giok');
    expect(Object.keys(QI_REACTIONS)).toHaveLength(5);
  });

  it('upgrades hero skills Lv.1 -> Lv.10 with +12%/lv scaling and CD -1s@Lv5 & -2s@Lv10', () => {
    let state = createInitialState();
    state.gold = 100_000;
    state.skillBooks = 200;

    const kaelS2 = SKILL_KIT_MAP.kael.skills[1];
    const lv1 = getSkillEffectiveValues(kaelS2, 1);
    const lv5 = getSkillEffectiveValues(kaelS2, 5);
    const lv10 = getSkillEffectiveValues(kaelS2, 10);

    expect(lv5.multPct).toBeGreaterThan(lv1.multPct);
    expect(lv5.cooldownSec).toBe(Math.max(3, kaelS2.cooldownSec - 1));
    expect(lv10.cooldownSec).toBe(Math.max(3, kaelS2.cooldownSec - 2));

    for (let lv = 1; lv < MAX_SKILL_LEVEL; lv++) {
      const cost = getSkillUpgradeCost(lv);
      const prevGold = state.gold;
      const prevBooks = state.skillBooks;
      const res = upgradeHeroSkillPure(state, 'kael', 1);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.newLevel).toBe(lv + 1);
        expect(res.state.gold).toBe(prevGold - cost.gold);
        expect(res.state.skillBooks).toBe(prevBooks - cost.books);
        state = res.state;
      }
    }

    // Cannot upgrade past Lv.10
    const maxed = upgradeHeroSkillPure(state, 'kael', 1);
    expect(maxed.ok).toBe(false);

    // Rejects when Skill Books are insufficient
    const poorState = { ...createInitialState(), gold: 99_999, skillBooks: 0 };
    const noBooks = upgradeHeroSkillPure(poorState, 'kael', 0);
    expect(noBooks.ok).toBe(false);
  });

  it('computes global Sect Legion bonuses across all 12 Heroes at ★3 and ★5', () => {
    const baseState = createInitialState();
    const emptyLegion = calcSectLegionBonus(baseState);
    expect(emptyLegion.activeHeroes).toBe(0);
    expect(emptyLegion.hpPct).toBe(0);
    expect(emptyLegion.finalDmgPct).toBe(0);

    const upgraded = {
      ...baseState,
      heroAwakening: {
        ...baseState.heroAwakening,
        kael: { stars: 3, shards: 0 }, // tank ★3: +5% HP, +2% Reduksi
        vex: { stars: 5, shards: 0 }, // assassin ★5: +35% CritDMG, +5% CRIT
        aurelia: { stars: 5, shards: 0 }, // breaker ★5: +12% Final DMG, +6% Pen
        lyra: { stars: 3, shards: 0 }, // support ★3: +8% QiGain, +4% HP
        qing_yun: { stars: 5, shards: 0 }, // controller ★5: +18% QiGain, +10% Acc
      },
    };
    const legion = calcSectLegionBonus(upgraded);
    expect(legion.activeHeroes).toBe(5);
    expect(legion.hpPct).toBe(9);
    expect(legion.dmgRedPct).toBe(2);
    expect(legion.critDmgPct).toBe(35);
    expect(legion.critPct).toBe(5);
    expect(legion.finalDmgPct).toBe(12);
    expect(legion.armorPenPct).toBe(6);
    expect(legion.qiGainPct).toBe(26);
    expect(legion.accPct).toBe(10);
  });

  it('runs deterministic battleSim with identical output for identical seeds and triggers Qi Reactions', () => {
    const state = createInitialState();
    // Squad 1 has Bara (kael), Bayangan (vex), Guntur (aurelia), Langit (lyra) -> triggers Guntur Murka, Api Neraka, Resonansi Giok!
    const heroIds = ['kael', 'vex', 'aurelia', 'lyra'];
    const formation = evaluateSquadFormation(heroIds);
    const input = {
      mode: 'boss' as const,
      title: 'Uji Coba Deterministik Tian Mo',
      state,
      heroIds,
      heroStatsMap: buildStatsMap(state, heroIds),
      formationName: formation.name,
      formationHpPct: formation.hpPct,
      formationAtkPct: formation.atkPct,
      formationCritDmgPct: formation.critDmgPct,
      formationDmgRedPct: formation.dmgRedPct,
      formationAntiHealResistPct: formation.antiHealResistPct,
      formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
      matchupMult: 1.0,
      enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: 1 }),
      waves: [{ label: 'World Boss', enemyName: 'Tian Mo', hp: 500_000, atk: 60, isBoss: true }],
      seed: 20260417,
      maxDurationSec: 30,
    };

    const runA = runBattleSimulation(input);
    const runB = runBattleSimulation(input);

    expect(runA).toEqual(runB);
    expect(runA.totalDamage).toBeGreaterThan(0);
    expect(runA.reactionsTriggered).toBeGreaterThan(0);
    expect(runA.heroSummaries).toHaveLength(4);
    expect(runA.timelineEvents.length).toBeGreaterThan(0);
    expect(runA.mvpHeroId).toBeTruthy();

    // Upgrading skills + Sect Legion increases deterministic damage output under the same seed
    const boostedState = {
      ...state,
      heroSkillLevels: {
        ...state.heroSkillLevels,
        aurelia: [10, 10, 10] as [number, number, number],
        vex: [10, 10, 10] as [number, number, number],
      },
      heroAwakening: {
        ...state.heroAwakening,
        aurelia: { stars: 5, shards: 0 },
        vex: { stars: 5, shards: 0 },
      },
    };
    const runBoosted = runBattleSimulation({
      ...input,
      state: boostedState,
      heroStatsMap: buildStatsMap(boostedState, heroIds),
    });
    expect(runBoosted.totalDamage).toBeGreaterThan(runA.totalDamage);
  });

  it('triggers Uap Meleleh (shatters shield) and Pecah Zirah in Bara+Embun+Guntur squad', () => {
    const state = createInitialState();
    // Squad 2 has Bara (tie_shan), Guntur (shen_lei), Embun (yue_ying, qing_yun)
    const heroIds = ['tie_shan', 'shen_lei', 'yue_ying', 'qing_yun'];
    const formation = evaluateSquadFormation(heroIds);
    const report = runBattleSimulation({
      mode: 'abyss',
      title: 'Uji Reaksi Uap & Pecah Zirah',
      state,
      heroIds,
      heroStatsMap: buildStatsMap(state, heroIds),
      formationName: formation.name,
      formationHpPct: formation.hpPct,
      formationAtkPct: formation.atkPct,
      formationCritDmgPct: formation.critDmgPct,
      formationDmgRedPct: formation.dmgRedPct,
      formationAntiHealResistPct: formation.antiHealResistPct,
      formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
      matchupMult: 1.0,
      enemyResistances: getEnemyResistances({ kind: 'abyss', floor: 25 }),
      waves: [{ label: 'Boss Lantai 25', enemyName: 'Jade Golem', hp: 80_000, atk: 35, shield: 10_000, isBoss: true }],
      seed: 4242,
      maxDurationSec: 30,
    });

    expect(report.reactionsTriggered).toBeGreaterThan(0);
    const totalSpecial =
      (report.reactionBreakdown.uap_meleleh ?? 0) +
      (report.reactionBreakdown.pecah_zirah ?? 0) +
      (report.reactionBreakdown.guntur_murka ?? 0);
    expect(totalSpecial).toBeGreaterThan(0);
  });

  it('v3.4.4 World Boss Unlimited HP never dies at 0 HP, stacks barsBroken/maxEnragePhase over 60s, tracks damageTaken, and Opsi A keeps Best Record', () => {
    const state = createInitialState();
    const heroIds = ['kael', 'vex', 'aurelia', 'lyra'];
    const formation = evaluateSquadFormation(heroIds);
    const smallBarHp = 10_000;

    // 1) Survivable boss ATK: squad fights all 60.0s, breaks multiple bars, never terminates early!
    const reportFull = runBattleSimulation({
      mode: 'boss',
      title: 'Tian Mo Unlimited 60d',
      state,
      heroIds,
      heroStatsMap: buildStatsMap(state, heroIds),
      formationName: formation.name,
      formationHpPct: formation.hpPct,
      formationAtkPct: formation.atkPct,
      formationCritDmgPct: formation.critDmgPct,
      formationDmgRedPct: formation.dmgRedPct,
      formationAntiHealResistPct: formation.antiHealResistPct,
      formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
      matchupMult: 1.0,
      enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: 1 }),
      waves: [{ label: 'World Boss Unlimited', enemyName: 'Tian Mo', hp: smallBarHp, atk: 20, isBoss: true }],
      unlimitedHp: true,
      barHp: smallBarHp,
      seed: 7777,
      maxDurationSec: 60,
    });

    expect(reportFull.unlimitedHp).toBe(true);
    expect(reportFull.durationSec).toBe(60);
    expect(reportFull.survived).toBe(true);
    expect(reportFull.totalDamage).toBeGreaterThan(smallBarHp * 2);
    expect(reportFull.barsBroken ?? 0).toBeGreaterThanOrEqual(2);
    expect(reportFull.maxEnragePhase ?? 0).toBe(reportFull.barsBroken);
    expect(reportFull.heroSummaries.reduce((s, h) => s + h.damageTaken, 0)).toBeGreaterThan(0);

    // 2) Lethal boss ATK: ends early when all 4 Heroes KO
    const reportWipe = runBattleSimulation({
      mode: 'boss',
      title: 'Tian Mo Lethal',
      state,
      heroIds,
      heroStatsMap: buildStatsMap(state, heroIds),
      formationName: formation.name,
      formationHpPct: formation.hpPct,
      formationAtkPct: formation.atkPct,
      formationCritDmgPct: formation.critDmgPct,
      formationDmgRedPct: formation.dmgRedPct,
      formationAntiHealResistPct: formation.antiHealResistPct,
      formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
      matchupMult: 1.0,
      enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: 1 }),
      waves: [{ label: 'World Boss Lethal', enemyName: 'Tian Mo', hp: smallBarHp, atk: 99_999, isBoss: true }],
      unlimitedHp: true,
      barHp: smallBarHp,
      seed: 7777,
      maxDurationSec: 60,
    });
    expect(reportWipe.survived).toBe(false);
    expect(reportWipe.durationSec).toBeLessThan(60);

    // 3) Opsi A (Best Record across 3 attacks): bestDamage retains max(attempt1, attempt2, attempt3), never killed
    let boss = state.worldBoss;
    const atk1 = localWorldBossService.submitDamage(boss, state.workshopName, 250_000, { barsBroken: 6, maxEnragePhase: 6 });
    expect(atk1.killed).toBe(false);
    expect(atk1.isNewRecord).toBe(true);
    expect(atk1.boss.bestDamage).toBe(250_000);
    expect(atk1.boss.attacksLeft).toBe(2);
    expect(atk1.boss.currentHp).toBeGreaterThan(0);

    const atk2 = localWorldBossService.submitDamage(atk1.boss, state.workshopName, 180_000, { barsBroken: 4, maxEnragePhase: 4 });
    expect(atk2.isNewRecord).toBe(false);
    expect(atk2.boss.bestDamage).toBe(250_000); // Lower attempt does NOT overwrite best record!
    expect(atk2.boss.attacksLeft).toBe(1);

    const atk3 = localWorldBossService.submitDamage(atk2.boss, state.workshopName, 410_000, { barsBroken: 10, maxEnragePhase: 10 });
    expect(atk3.isNewRecord).toBe(true);
    expect(atk3.boss.bestDamage).toBe(410_000);
    expect(atk3.boss.maxEnragePhase).toBe(10);
    expect(atk3.boss.attacksLeft).toBe(0);
    expect(atk3.boss.currentHp).toBeGreaterThan(0);
  });

  it('v3.4.5 [A2]: battleSim.ts is the real victory source of truth for Dungeon & Abyss (Skill Lv.10 + Pusaka + Qi Pill)', () => {
    const base = createInitialState();
    const squad = ['kael', 'vex', 'aurelia', 'lyra'];

    // Dungeon victory & battleReport.victory are ALWAYS 100% synchronized
    // Dungeon victory & battleReport.victory are ALWAYS 100% synchronized
    const expStarter = resolveExpedition(base, buildExpedition(base, 'crypt_iron', squad));
    expect(expStarter.battleReport).toBeDefined();
    expect(expStarter.won).toBe(expStarter.battleReport!.victory);
    expect(expStarter.won).toBe(true);

    // Naked starter squad (CP ~8.8k < 12k) cannot luck-win T4 Dragon Sanctum anymore
    const expWeak = resolveExpedition(base, buildExpedition(base, 'dragon_sanctum', squad));
    expect(expWeak.battleReport).toBeDefined();
    expect(expWeak.won).toBe(expWeak.battleReport!.victory);
    expect(expWeak.won).toBe(false);

    // Abyss victory & battleReport.victory are ALWAYS 100% synchronized
    const abyssLow = runAbyssBattle(base, 1, squad, false);
    expect(abyssLow.won).toBe(abyssLow.battleReport.victory);

    // Boosting Skill Levels Lv.10 + Squad Artifact Lv.10 + Qi Pill clears faster & pushes higher Abyss floors in real battleSim
    const boosted = {
      ...base,
      heroSkillLevels: {
        ...base.heroSkillLevels,
        kael: [10, 10, 10] as [number, number, number],
        vex: [10, 10, 10] as [number, number, number],
        aurelia: [10, 10, 10] as [number, number, number],
        lyra: [10, 10, 10] as [number, number, number],
      },
      artifacts: {
        levels: { furnace_dragon: 10, jade_bell: 1, sky_mirror: 0, thunder_banner: 0, asura_chalice: 0 },
        equippedBySquad: { 1: 'furnace_dragon', 2: null, 3: null },
      },
    };
    const abyssBase15 = runAbyssBattle(base, 15, squad, false);
    const abyssBoosted15 = runAbyssBattle(boosted, 15, squad, true);
    expect(abyssBoosted15.won).toBe(true);
    expect(abyssBoosted15.battleReport.durationSec).toBeLessThan(abyssBase15.battleReport.durationSec);
    expect(abyssBoosted15.won).toBe(abyssBoosted15.battleReport.victory);

    // On a tough floor (Lt.45) where base squad fails, boosted Skill Lv.10 + Pusaka + Qi Pill deals far more damage
    const abyssBase45 = runAbyssBattle(base, 45, squad, false);
    const abyssBoosted45 = runAbyssBattle(boosted, 45, squad, true);
    expect(abyssBase45.won).toBe(false);
    expect(abyssBoosted45.battleReport.totalDamage).toBeGreaterThan(abyssBase45.battleReport.totalDamage);
    expect(abyssBoosted45.won).toBe(abyssBoosted45.battleReport.victory);
  });
});
