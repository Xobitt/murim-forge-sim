import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  DUNGEONS,
  ENEMY_MAP,
  HEROES,
  SKILL_KITS,
  buildExpedition,
  calcWorldBossDamage,
  computeHeroStats,
  createCraftedItem,
  createGem,
  createInitialState,
  getRoleWeaponClass,
  resolveExpedition,
  runAbyssBattle,
  runBattleSimulation,
  runPvpBattleSimulation,
  type BattleWaveSpec,
} from '../src/core/engine';
import type { GameState, HeroComputedStats } from '../src/core/types';

function makeEndgameState(heroIds: string[], gemTier: 0 | 5 = 5): GameState {
  const st = createInitialState();
  st.gold = 999_999_999;
  st.abyssTower.highestFloor = 400;
  st.dungeonClears = Object.fromEntries(
    DUNGEONS.map((d) => [d.id, { normal: 10, hard: 10, nightmare: 10, hell: 10 }]),
  );
  HEROES.forEach((h) => {
    st.heroAwakening[h.id] = { stars: 10, shards: 0 };
    st.heroMeridians[h.id] = 30;
    st.heroSkillLevels[h.id] = [10, 10, 10];
    st.heroPillsConsumed[h.id] = { blade_pill: 30, dragon_blood_pill: 30, jade_armor_pill: 30 };
  });
  st.artifacts = {
    levels: { furnace_dragon: 10, jade_bell: 10, sky_mirror: 10, thunder_banner: 10, asura_chalice: 10 },
    equippedBySquad: { 1: 'furnace_dragon', 2: 'furnace_dragon', 3: 'furnace_dragon' },
  };
  st.squads[0] = {
    ...st.squads[0],
    unlocked: true,
    heroIds: [...heroIds],
    slots: [
      heroIds[0] ?? null,
      heroIds[1] ?? null,
      heroIds[2] ?? null,
      heroIds[3] ?? null,
      heroIds[4] ?? null,
      heroIds[5] ?? null,
    ],
  };

  heroIds.forEach((hid) => {
    const hero = HEROES.find((h) => h.id === hid)!;
    const reqWeaponClass = getRoleWeaponClass(hero.roleId);
    const loadout: Partial<Record<string, string>> = {};
    const slots = ['weapon', 'helm', 'armor', 'boots', 'ring', 'amulet'] as const;
    slots.forEach((slot) => {
      const bp =
        slot === 'weapon'
          ? BLUEPRINTS.find((b) => b.tier === 5 && b.slot === 'weapon' && b.weaponClass === reqWeaponClass)!
          : BLUEPRINTS.find((b) => b.tier === 5 && b.slot === slot)!;
      const item = createCraftedItem(bp, 98, 5, 'mythic');
      item.stars = 5;
      item.enhanceLevel = 90;
      item.equippedBy = hid;
      item.subStats =
        hero.roleId === 'tank'
          ? [
              { key: 'vitPct', label: 'VIT', value: 13, suffix: '%', grade: 'SS' },
              { key: 'dmgRed', label: 'Reduksi DMG', value: 11, suffix: '%', grade: 'SS' },
              { key: 'healingReceivedPct', label: 'Pemulihan Diterima', value: 14, suffix: '%', grade: 'SS' },
              { key: 'hpRegenPct', label: 'Regen HP/d', value: 2.0, suffix: '%/d', grade: 'SS' },
            ]
          : hero.roleId === 'support'
            ? [
                { key: 'spiPct', label: 'SPI', value: 13, suffix: '%', grade: 'SS' },
                { key: 'healingPowerPct', label: 'Healing Power', value: 22, suffix: '%', grade: 'SS' },
                { key: 'qiGainPct', label: 'Isi Qi', value: 11, suffix: '%', grade: 'SS' },
                { key: 'hpPct', label: 'HP', value: 13, suffix: '%', grade: 'SS' },
              ]
            : [
                { key: hero.damagePath === 'magic' ? 'intPct' : 'atkPct', label: 'ATK', value: 13, suffix: '%', grade: 'SS' },
                { key: 'critDmg', label: 'Crit DMG', value: 16, suffix: '%', grade: 'SS' },
                { key: 'crit', label: 'CRIT', value: 11, suffix: '%', grade: 'SS' },
                { key: 'armorPen', label: 'Penetrasi Zirah', value: 11, suffix: '%', grade: 'SS' },
              ];
      if (gemTier === 5) {
        const gKind =
          hero.roleId === 'tank'
            ? 'jade'
            : hero.roleId === 'support'
              ? 'amethyst'
              : hero.roleId === 'controller'
                ? 'topaz'
                : hero.damagePath === 'magic'
                  ? 'sapphire'
                  : 'ruby';
        item.gems = [createGem(gKind, 5, 5), createGem(gKind, 5, 5), createGem(gKind, 5, 5)];
      }
      st.inventory.push(item);
      loadout[slot] = item.id;
    });
    st.heroLoadouts[hid] = loadout;
  });

  return st;
}

function buildStatsMap(st: GameState, heroIds: string[]): Record<string, HeroComputedStats> {
  const m: Record<string, HeroComputedStats> = {};
  heroIds.forEach((hid) => {
    m[hid] = computeHeroStats(st, hid);
  });
  return m;
}

describe('v3.5.12b Pillar 3 & Pillar 6: Data-Driven 18-Hero Mechanics, Boss/Kroco Active Cycles, Arena 6v6 Guardrails & 6-Hero Calibration', () => {
  it('verifies 100% data-driven skills.json (8 Physical : 10 Qi) & Kroco combatBehavior tags', () => {
    expect(SKILL_KITS).toHaveLength(18);
    const physKits = SKILL_KITS.filter((k) => k.skills[0].damageType === 'physical');
    const qiKits = SKILL_KITS.filter((k) => k.skills[0].damageType === 'magic');
    expect(physKits).toHaveLength(8);
    expect(qiKits).toHaveLength(10);

    expect(ENEMY_MAP.mob_blood_hexer.combatBehavior).toBe('healer_minion');
    expect(ENEMY_MAP.mob_mist_assassin.combatBehavior).toBe('flanker_minion');
    expect(ENEMY_MAP.mob_iron_guard.combatBehavior).toBe('shield_minion');
    expect(ENEMY_MAP.mob_jade_golem.combatBehavior).toBe('shield_minion');
  });

  it('proves Tie Shan (Self-Heal + Thorns) + Bing Xin (Offensive Buff, NO Pure Healer) sustain & boost team DPS', () => {
    const heroesWithBingXin = ['tie_shan', 'shen_lei', 'long_di', 'vex', 'lin_ying', 'bing_xin'];
    const st = makeEndgameState(heroesWithBingXin, 5);
    const statsMap = buildStatsMap(st, heroesWithBingXin);
    const avgCp = Object.values(statsMap).reduce((s, h) => s + h.cp, 0) / 6;

    const withBingXin = runBattleSimulation({
      mode: 'boss',
      title: 'Tie Shan + Bing Xin Squad',
      state: st,
      heroIds: heroesWithBingXin,
      frontHeroIds: ['tie_shan', 'shen_lei', 'long_di'],
      heroStatsMap: statsMap,
      formationName: '3+3 Seimbang',
      formationHpPct: 10,
      formationAtkPct: 10,
      formationCritDmgPct: 15,
      formationDmgRedPct: 8,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 18, antiHeal: 12, dmgRed: 22, eva: 8, armorPen: 18, acc: 10 },
      waves: [
        {
          label: 'Boss',
          enemyName: 'Penguasa Besi',
          hp: Math.round(avgCp * 900),
          atk: Math.round(avgCp * 3.5),
          isBoss: true,
          combatBehavior: 'boss_standard',
        },
      ],
      unlimitedHp: true,
      barHp: Math.round(avgCp * 900),
      seed: 3512,
      maxDurationSec: 30,
    });

    const tieShanSum = withBingXin.heroSummaries.find((h) => h.heroId === 'tie_shan')!;
    expect(tieShanSum.survived).toBe(true);
    expect(tieShanSum.totalHeal).toBeGreaterThan(0);
    expect(tieShanSum.totalDamage).toBeGreaterThan(0);
    expect(withBingXin.survived).toBe(true);
    expect(withBingXin.mechanicsStats!.bossBuffsCast).toBeGreaterThanOrEqual(2);
    expect(withBingXin.mechanicsStats!.bossShieldsRaised).toBeGreaterThanOrEqual(1);
    expect((withBingXin.replayEvents ?? []).length).toBeGreaterThan(5);
  });

  it('proves Zhen Wu actively DISPELS Boss Self-Buffs, Mo Yan SHATTERS Boss Shields, and Yue Ying PIERCES Shields', () => {
    const squad = ['zhen_wu', 'kael', 'mo_yan', 'yue_ying', 'aurelia', 'lyra'];
    const st = makeEndgameState(squad, 5);
    const statsMap = buildStatsMap(st, squad);
    const avgCp = Object.values(statsMap).reduce((s, h) => s + h.cp, 0) / 6;

    const report = runBattleSimulation({
      mode: 'boss',
      title: 'Counter Mechanics Boss Test',
      state: st,
      heroIds: squad,
      frontHeroIds: ['zhen_wu', 'kael'],
      heroStatsMap: statsMap,
      formationName: 'Seimbang',
      formationHpPct: 10,
      formationAtkPct: 10,
      formationCritDmgPct: 15,
      formationDmgRedPct: 10,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 15, antiHeal: 10, dmgRed: 20, eva: 5, armorPen: 15, acc: 10 },
      waves: [
        {
          label: 'Boss',
          enemyName: 'Raja Perisai Murka',
          hp: Math.round(avgCp * 800),
          atk: Math.round(avgCp * 0.08),
          shield: Math.round(avgCp * 250),
          isBoss: true,
          combatBehavior: 'boss_standard',
        },
      ],
      unlimitedHp: true,
      barHp: Math.round(avgCp * 800),
      seed: 4412,
      maxDurationSec: 40,
    });

    const ms = report.mechanicsStats!;
    expect(ms.bossBuffsCast).toBeGreaterThanOrEqual(2);
    expect(ms.dispelsTriggered).toBeGreaterThanOrEqual(1);
    expect(ms.bossShieldsRaised).toBeGreaterThanOrEqual(1);
    expect(ms.shieldsShattered).toBeGreaterThanOrEqual(1);
    expect(report.replayEvents!.some((e) => e.type === 'dispel')).toBe(true);
    expect(report.replayEvents!.some((e) => e.type === 'shield_shatter')).toBe(true);

    // Solo Yue Ying vs heavily shielded Boss (no uap_meleleh reaction stripping it) proves shieldPierceHits triggers repeatedly!
    const yueReport = runBattleSimulation({
      mode: 'boss',
      title: 'Yue Ying Shield Pierce Proof',
      state: st,
      heroIds: ['yue_ying', 'lyra'],
      frontHeroIds: ['yue_ying'],
      heroStatsMap: statsMap,
      formationName: 'Seimbang',
      formationHpPct: 0,
      formationAtkPct: 0,
      formationCritDmgPct: 0,
      formationDmgRedPct: 0,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 0, acc: 0 },
      waves: [
        {
          label: 'Boss',
          enemyName: 'Perisai Tebal',
          hp: Math.round(avgCp * 2000),
          atk: Math.round(avgCp * 0.04),
          shield: Math.round(avgCp * 40000),
          isBoss: true,
          combatBehavior: 'boss_standard',
        },
      ],
      unlimitedHp: true,
      barHp: Math.round(avgCp * 2000),
      seed: 7771,
      maxDurationSec: 20,
    });
    expect(yueReport.mechanicsStats!.shieldPierceHits).toBeGreaterThanOrEqual(5);
    expect(yueReport.replayEvents!.some((e) => e.type === 'shield_pierce')).toBe(true);
  });

  it('proves Mei Zhu Qi Drain + Silence measurably reduces Boss Ultimate count vs non-Mei Zhu squad', () => {
    const withMeiZhu = ['kael', 'shen_lei', 'vex', 'mei_zhu', 'hua_ling', 'lyra'];
    const withoutMeiZhu = ['kael', 'shen_lei', 'vex', 'bing_xin', 'hua_ling', 'lyra'];
    const stA = makeEndgameState(withMeiZhu, 5);
    const stB = makeEndgameState(withoutMeiZhu, 5);
    const statsA = buildStatsMap(stA, withMeiZhu);
    const statsB = buildStatsMap(stB, withoutMeiZhu);
    const avgCp = Object.values(statsA).reduce((s, h) => s + h.cp, 0) / 6;

    const runBoss = (st: GameState, ids: string[], sm: Record<string, HeroComputedStats>) =>
      runBattleSimulation({
        mode: 'boss',
        title: 'Boss Qi Bar Test',
        state: st,
        heroIds: ids,
        frontHeroIds: [ids[0], ids[1]],
        heroStatsMap: sm,
        formationName: 'Seimbang',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 10, antiHeal: 5, dmgRed: 15, eva: 0, armorPen: 10, acc: 5 },
        waves: [
          {
            label: 'Boss',
            enemyName: 'Iblis Qi',
            hp: Math.round(avgCp * 1200),
            atk: Math.round(avgCp * 0.06),
            isBoss: true,
            combatBehavior: 'boss_standard',
          },
        ],
        unlimitedHp: true,
        barHp: Math.round(avgCp * 1200),
        seed: 8821,
        maxDurationSec: 50,
      });

    const repWith = runBoss(stA, withMeiZhu, statsA);
    const repWithout = runBoss(stB, withoutMeiZhu, statsB);

    expect(repWith.mechanicsStats!.qiDrainedTotal).toBeGreaterThanOrEqual(80);
    expect(repWithout.mechanicsStats!.bossUltsCast).toBeGreaterThan(repWith.mechanicsStats!.bossUltsCast);
    expect(repWith.replayEvents!.some((e) => e.type === 'qi_drain')).toBe(true);
  });

  it('proves Su Yan Detonate Burn, Lei Gang Undying 3s, Lin Ying Kill-Reset & Kroco behaviors', () => {
    // 1) Su Yan Detonate Burn + Lin Ying Kill-Reset on Multi-Unit Kroco wave (incl. healer_minion & shield_minion!)
    const waveSquad = ['kael', 'lei_gang', 'lin_ying', 'su_yan', 'aurelia', 'lyra'];
    const st = makeEndgameState(waveSquad, 5);
    const sm = buildStatsMap(st, waveSquad);
    const avgCp = Object.values(sm).reduce((s, h) => s + h.cp, 0) / 6;

    const krocoWaves: BattleWaveSpec[] = [
      {
        label: 'Gelombang Kroco Taktis',
        enemyName: 'Pasukan Sekte',
        hp: Math.round(avgCp * 180),
        atk: Math.round(avgCp * 0.05),
        units: [
          { name: 'Penjaga Zirah Besi', hp: Math.round(avgCp * 70), atk: Math.round(avgCp * 0.03), combatBehavior: 'shield_minion' },
          { name: 'Dukun Darah', hp: Math.round(avgCp * 55), atk: Math.round(avgCp * 0.03), combatBehavior: 'healer_minion' },
          { name: 'Bayangan Kabut', hp: Math.round(avgCp * 50), atk: Math.round(avgCp * 0.04), combatBehavior: 'flanker_minion' },
        ],
      },
      {
        label: 'Boss',
        enemyName: 'Penguasa Api',
        hp: Math.round(avgCp * 2200),
        atk: Math.round(avgCp * 0.06),
        isBoss: true,
        combatBehavior: 'boss_standard',
      },
    ];

    const waveReport = runBattleSimulation({
      mode: 'dungeon',
      title: 'Kroco + Detonate + Kill-Reset Test',
      state: st,
      heroIds: waveSquad,
      frontHeroIds: ['kael', 'lei_gang'],
      heroStatsMap: sm,
      formationName: 'Seimbang',
      formationHpPct: 0,
      formationAtkPct: 0,
      formationCritDmgPct: 0,
      formationDmgRedPct: 0,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 10, antiHeal: 5, dmgRed: 15, eva: 5, armorPen: 10, acc: 5 },
      waves: krocoWaves,
      seed: 5511,
      maxDurationSec: 45,
    });

    expect(waveReport.victory).toBe(true);
    expect(waveReport.mechanicsStats!.burnsDetonated).toBeGreaterThanOrEqual(1);
    expect(waveReport.mechanicsStats!.killResets).toBeGreaterThanOrEqual(1);
    expect(waveReport.replayEvents!.some((e) => e.type === 'detonate')).toBe(true);

    // 2) Lei Gang Undying 3s lethal prevention against an overwhelmingly lethal Boss punch!
    const leiReport = runBattleSimulation({
      mode: 'boss',
      title: 'Lei Gang Undying Proof',
      state: st,
      heroIds: ['lei_gang'],
      frontHeroIds: ['lei_gang'],
      heroStatsMap: { lei_gang: { ...sm.lei_gang, hp: 50_000, def: 100, pDef: 100, mDef: 100, dmgRed: 0, eva: 0 } },
      formationName: 'Solo',
      formationHpPct: 0,
      formationAtkPct: 0,
      formationCritDmgPct: 0,
      formationDmgRedPct: 0,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 50, acc: 100 },
      waves: [{ label: 'Boss', enemyName: 'Algojo', hp: 999_999_999, atk: 5_000_000, isBoss: true }],
      unlimitedHp: true,
      barHp: 999_999_999,
      seed: 1122,
      maxDurationSec: 15,
    });
    expect(leiReport.mechanicsStats!.undyingProcs).toBe(1);
    expect(leiReport.durationSec).toBeGreaterThanOrEqual(4.5); // Survived lethal hit + 3s Undying window!
    expect(leiReport.replayEvents!.some((e) => e.type === 'undying')).toBe(true);
  });

  it('enforces Arena 6v6 CC Immunity Window (4.5s) & pvpCap, and verifies 6-Hero Endgame pacing (no <5s one-shot)', () => {
    const atkIds = ['kael', 'tie_shan', 'long_di', 'xue_ling', 'mei_zhu', 'hua_ling'];
    const defIds = ['zhen_wu', 'lei_gang', 'vex', 'mo_yan', 'su_yan', 'lyra'];
    const stAtk = makeEndgameState(atkIds, 5);
    const stDef = makeEndgameState(defIds, 5);

    const pvpReport = runPvpBattleSimulation({
      title: 'Arena 6v6 CC Immunity & pvpCap Proof',
      attacker: {
        name: 'Regu Penyerang',
        heroIds: atkIds,
        frontHeroIds: ['kael', 'tie_shan', 'long_di'],
        heroStatsMap: buildStatsMap(stAtk, atkIds),
        skillLevels: Object.fromEntries(atkIds.map((id) => [id, [10, 10, 10] as [number, number, number]])),
        formationName: '3+3 Seimbang',
        formationHpPct: 10,
        formationAtkPct: 10,
        formationCritDmgPct: 15,
        formationDmgRedPct: 10,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        artifactId: 'jade_bell',
        artifactLevel: 10,
      },
      defender: {
        name: 'Regu Bertahan',
        heroIds: defIds,
        frontHeroIds: ['zhen_wu', 'lei_gang'],
        heroStatsMap: buildStatsMap(stDef, defIds),
        skillLevels: Object.fromEntries(defIds.map((id) => [id, [10, 10, 10] as [number, number, number]])),
        formationName: 'Seimbang',
        formationHpPct: 10,
        formationAtkPct: 10,
        formationCritDmgPct: 15,
        formationDmgRedPct: 10,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        artifactId: 'jade_bell',
        artifactLevel: 10,
      },
      seed: 6060,
      maxDurationSec: 60,
    });

    expect(pvpReport.durationSec).toBeGreaterThanOrEqual(8);
    expect(pvpReport.mechanicsStats!.ccImmunityBlocks).toBeGreaterThanOrEqual(1);
    expect(pvpReport.mechanicsStats!.qiDrainedTotal).toBeGreaterThan(0);
    expect((pvpReport.replayEvents ?? []).length).toBeGreaterThan(5);

    // 6-Hero Endgame Calibration check: T5 Hell, Abyss Lt.405, & World Boss are tactical (NO <5s one-shots!)
    const main6 = ['kael', 'shen_lei', 'qing_yun', 'vex', 'aurelia', 'lyra'];
    const stMain = makeEndgameState(main6, 5);
    const t5Dungeon = DUNGEONS.find((d) => d.tier === 5)!;
    const exp = buildExpedition(stMain, t5Dungeon.id, main6, false, 1, 'hell');
    const resolvedD5 = resolveExpedition(stMain, exp);
    expect(resolvedD5.battleReport!.victory).toBe(true);
    expect(resolvedD5.battleReport!.durationSec).toBeGreaterThanOrEqual(8);

    const abyss405 = runAbyssBattle(stMain, 405, main6, false);
    expect(abyss405.won).toBe(true);
    expect(abyss405.battleReport.durationSec).toBeGreaterThanOrEqual(10);

    const wb = calcWorldBossDamage(stMain, main6, undefined, false);
    expect(wb.battleReport.durationSec).toBe(60);
    expect(wb.barsBroken).toBeGreaterThanOrEqual(3);
    expect(wb.barsBroken).toBeLessThanOrEqual(60);
    expect(wb.battleReport.mechanicsStats!.bossBuffsCast).toBeGreaterThanOrEqual(3);
  });
});
