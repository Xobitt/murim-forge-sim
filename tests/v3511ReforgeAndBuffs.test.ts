import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  HEROES,
  HERO_MAP,
  MAX_DUPLICATE_SUBSTATS_PER_ITEM,
  SKILL_KITS,
  SUBSTAT_GRADE_META,
  computeHeroStats,
  createCraftedItem,
  createInitialState,
  evaluateSquadFormation,
  executeAutoReforgeUntilTargetPure,
  getGachaReforgeCost,
  getHeroAwakeningInfo,
  getSkillScaleLabel,
  runBattleSimulation,
  validateAutoReforgeTargetPure,
} from '../src/core/engine';
import type { CraftedItem, GameState, HeroComputedStats } from '../src/core/types';

function makeRng(seed = 2026): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeTestMythicState(essence = 10_000, stones = 0, gold = 0): GameState {
  const st = createInitialState();
  const bp = Object.values(BLUEPRINT_MAP).find((b) => b.tier === 5 && b.weaponClass === 'shieldblade')!;
  const item: CraftedItem = {
    ...createCraftedItem(bp, 96, 5, 'mythic'),
    id: 'test_v3511_shieldblade',
    subStats: [
      { key: 'defPct', label: 'DEF', value: 4, suffix: '%', grade: 'B', locked: false },
      { key: 'hpPct', label: 'HP', value: 4, suffix: '%', grade: 'B', locked: false },
      { key: 'blockPct', label: 'Blokir', value: 3, suffix: '%', grade: 'B', locked: false },
      { key: 'pDefPct', label: 'P.DEF', value: 4, suffix: '%', grade: 'B', locked: false },
    ],
  };
  return {
    ...st,
    gold,
    materials: { ...st.materials, enhance_stone: stones },
    consumables: { ...st.consumables, reforgeCrystal: essence },
    inventory: [item],
  };
}

describe('v3.5.11 Auto-Lock 4/4 Reforge Engine & Anti-Loop Validation', () => {
  it('rejects impossible target sets under the max 2x duplicate rule (validateAutoReforgeTargetPure)', () => {
    const st = makeTestMythicState(500);
    const item = st.inventory[0];

    // 1) 4 open slots + only 1 target key -> maxFillable = 2 < 4 -> MUST reject!
    const badOneKey = validateAutoReforgeTargetPure(item, {
      targetKeys: ['vitPct'],
      minMatchCount: 1,
      autoLockMatched: true,
    });
    expect(badOneKey.valid).toBe(false);
    if (!badOneKey.valid) {
      expect(badOneKey.error).toContain('Maks 2×');
    }

    // 2) 2 target keys for 4 open slots -> maxFillable = 4 >= 4 -> valid!
    const okTwoKeys = validateAutoReforgeTargetPure(item, {
      targetKeys: ['vitPct', 'dmgRed'],
      minMatchCount: 1,
      autoLockMatched: true,
    });
    expect(okTwoKeys.valid).toBe(true);

    // 3) 2x vitPct ALREADY locked + 2 open slots + only vitPct selected -> maxFillable = 0 < 2 -> MUST reject!
    const twoVitLocked: CraftedItem = {
      ...item,
      subStats: [
        { key: 'vitPct', label: 'VIT', value: 14, suffix: '%', grade: 'SS', locked: true },
        { key: 'vitPct', label: 'VIT', value: 14, suffix: '%', grade: 'SS', locked: true },
        { key: 'defPct', label: 'DEF', value: 4, suffix: '%', grade: 'B', locked: false },
        { key: 'hpPct', label: 'HP', value: 4, suffix: '%', grade: 'B', locked: false },
      ],
    };
    const badAlreadyCapped = validateAutoReforgeTargetPure(twoVitLocked, {
      targetKeys: ['vitPct'],
      minMatchCount: 1,
      autoLockMatched: true,
    });
    expect(badAlreadyCapped.valid).toBe(false);

    // 4) All 4/4 locked -> MUST reject cleanly!
    const allLocked: CraftedItem = {
      ...item,
      subStats: item.subStats.map((l) => ({ ...l, locked: true })),
    };
    expect(
      validateAutoReforgeTargetPure(allLocked, {
        targetKeys: ['vitPct', 'dmgRed'],
        minMatchCount: 1,
        autoLockMatched: true,
      }).valid,
    ).toBe(false);
  });

  it('auto-locks matched lines progressively up to 4/4, scales lock cost dynamically, and obeys max 2x duplicate rule', () => {
    const st = makeTestMythicState(50_000, 0, 0);
    const targets: ('vitPct' | 'dmgRed' | 'healingReceivedPct' | 'pDefPct')[] = [
      'vitPct',
      'dmgRed',
      'healingReceivedPct',
      'pDefPct',
    ];
    const rng = makeRng(351101);

    // Simulate chunked unlimited execution (150 rolls per chunk, like time-sliced UI)
    let cur = st;
    let totalRolls = 0;
    let totalEssence = 0;
    let lastReason: string = '';

    for (let chunk = 0; chunk < 40; chunk++) {
      const res = executeAutoReforgeUntilTargetPure(
        cur,
        'test_v3511_shieldblade',
        {
          targetKeys: targets,
          minGrade: 'A',
          minMatchCount: 1,
          maxRolls: 150,
          autoLockMatched: true,
        },
        rng,
      );
      expect(res.ok).toBe(true);
      if (!res.ok) break;
      cur = res.state;
      totalRolls += res.rollsUsed;
      totalEssence += res.totalEssence;
      lastReason = res.stopReason;
      if (res.stopReason === 'all_slots_completed' || res.stopReason === 'insufficient_resources') {
        break;
      }
    }

    expect(lastReason).toBe('all_slots_completed');
    const finalItem = cur.inventory[0];
    expect(finalItem.subStats).toHaveLength(4);
    expect(finalItem.subStats.every((l) => l.locked)).toBe(true);

    // Every line matches targetKeys & >= A, and no key appears > 2 times!
    const counts = new Map<string, number>();
    for (const l of finalItem.subStats) {
      expect(targets).toContain(l.key);
      expect(SUBSTAT_GRADE_META[l.grade ?? 'B'].rank).toBeGreaterThanOrEqual(SUBSTAT_GRADE_META.A.rank);
      counts.set(l.key, (counts.get(l.key) ?? 0) + 1);
    }
    counts.forEach((c) => expect(c).toBeLessThanOrEqual(MAX_DUPLICATE_SUBSTATS_PER_ITEM));

    // Exact essence accounting & dynamic cost scaling (when locking 3 -> 4, cost per roll rises above 1x!)
    expect(cur.consumables.reforgeCrystal).toBe(50_000 - totalEssence);
    expect(totalEssence).toBeGreaterThan(totalRolls * getGachaReforgeCost(0).essenceCost);
  });

  it('stops safely on insufficient_resources mid-way through 4/4 auto-lock without negative balances', () => {
    const st = makeTestMythicState(12, 0, 0); // Tiny budget -> will run out before 4x SSS
    const res = executeAutoReforgeUntilTargetPure(
      st,
      'test_v3511_shieldblade',
      {
        targetKeys: ['vitPct', 'dmgRed', 'healingReceivedPct'],
        minGrade: 'SSS',
        minMatchCount: 1,
        maxRolls: 200,
        autoLockMatched: true,
      },
      makeRng(9911),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.stopReason).toBe('insufficient_resources');
    expect(res.state.consumables.reforgeCrystal).toBeGreaterThanOrEqual(0);
    expect(res.state.gold).toBeGreaterThanOrEqual(0);
    expect(res.state.materials.enhance_stone).toBeGreaterThanOrEqual(0);
  });
});

describe('v3.5.11 Universal Buffs & Explicit Skill Scale Label Sync', () => {
  it('applies Squad ★4 ATK% & DEF% Auras universally to BOTH Physical (P.ATK/P.DEF) and Magic/Qi (M.ATK/M.DEF)', () => {
    const base = createInitialState();
    base.squads = base.squads.map((sq) =>
      sq.id === 1
        ? { ...sq, unlocked: true, heroIds: ['kael', 'shen_lei', 'vex', 'mo_yan'], slots: ['kael', 'shen_lei', 'vex', 'mo_yan'] }
        : sq,
    );
    base.heroAwakening.kael = { stars: 1, shards: 0 };
    base.heroAwakening.shen_lei = { stars: 1, shards: 0 };
    base.heroAwakening.vex = { stars: 1, shards: 0 };
    base.heroAwakening.mo_yan = { stars: 1, shards: 0 };

    const vexBefore = computeHeroStats(base, 'vex');
    const moBefore = computeHeroStats(base, 'mo_yan');

    // Raise Tank (kael) & Fighter (shen_lei) to ★4 to activate Squad Auras (+8% P/M.DEF & +8% P/M.ATK)
    const withAuras: GameState = {
      ...base,
      heroAwakening: {
        ...base.heroAwakening,
        kael: { stars: 4, shards: 0 },
        shen_lei: { stars: 4, shards: 0 },
      },
    };
    const vexAfter = computeHeroStats(withAuras, 'vex');
    const moAfter = computeHeroStats(withAuras, 'mo_yan');

    // Fighter ★4 Aura boosts BOTH Vex P.ATK and Mo Yan M.ATK!
    expect(vexAfter.pAtk).toBeGreaterThan(vexBefore.pAtk);
    expect(vexAfter.mAtk).toBeGreaterThan(vexBefore.mAtk);
    expect(moAfter.mAtk).toBeGreaterThan(moBefore.mAtk);
    expect(moAfter.pAtk).toBeGreaterThan(moBefore.pAtk);

    // Tank ★4 Aura boosts BOTH P.DEF and M.DEF on every squadmate!
    expect(vexAfter.pDef).toBeGreaterThan(vexBefore.pDef);
    expect(vexAfter.mDef).toBeGreaterThan(vexBefore.mDef);
    expect(moAfter.pDef).toBeGreaterThan(moBefore.pDef);
    expect(moAfter.mDef).toBeGreaterThan(moBefore.mDef);

    // Aura labels explicitly state P.DEF & M.DEF and P.ATK & M.ATK
    expect(getHeroAwakeningInfo(withAuras, 'kael').squadAuraLabel).toContain('P.DEF & M.DEF');
    expect(getHeroAwakeningInfo(withAuras, 'shen_lei').squadAuraLabel).toContain('P.ATK & M.ATK');
  });

  it('proves Bing Xin universal ATK buff lifts BOTH Physical DPS (Vex) and Magic/Qi DPS (Mo Yan) in battleSim', () => {
    const st = createInitialState();
    for (const h of HEROES) {
      st.heroAwakening[h.id] = { stars: 3, shards: 0 };
      st.heroSkillLevels[h.id] = [5, 5, 5];
    }
    const statsMap: Record<string, HeroComputedStats> = {
      vex: computeHeroStats(st, 'vex'),
      mo_yan: computeHeroStats(st, 'mo_yan'),
      bing_xin: computeHeroStats(st, 'bing_xin'),
    };

    const run = (team: string[]) => {
      const form = evaluateSquadFormation(team);
      return runBattleSimulation({
        mode: 'boss',
        title: team.join('+'),
        state: st,
        heroIds: team,
        heroStatsMap: statsMap,
        formationName: form.name,
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Dummy', hp: 50_000_000, atk: 10, pDefBias: 1, mDefBias: 1, isBoss: true }],
        unlimitedHp: true,
        barHp: 50_000_000,
        seed: 351109,
        maxDurationSec: 30,
      });
    };

    const soloVex = run(['vex']).heroSummaries[0].totalDamage;
    const soloMo = run(['mo_yan']).heroSummaries[0].totalDamage;
    const buffVex = run(['vex', 'bing_xin']).heroSummaries.find((h) => h.heroId === 'vex')!.totalDamage;
    const buffMo = run(['mo_yan', 'bing_xin']).heroSummaries.find((h) => h.heroId === 'mo_yan')!.totalDamage;

    expect(buffVex).toBeGreaterThan(soloVex * 1.15);
    expect(buffMo).toBeGreaterThan(soloMo * 1.15);
  });

  it('produces explicit, battleSim-synced Skala labels across all 18 Heroes (72 skills)', () => {
    const allowed = new Set(['P.ATK', 'M.ATK', 'P.DEF', 'M.DEF', 'P.DEF+M.DEF', 'SPI']);
    expect(SKILL_KITS).toHaveLength(18);

    for (const kit of SKILL_KITS) {
      const hero = HERO_MAP[kit.heroId];
      expect(hero).toBeDefined();
      for (const sk of kit.skills) {
        const lbl = getSkillScaleLabel(kit.heroId, sk);
        expect(allowed.has(lbl), `${kit.heroId}.${sk.slot} -> ${lbl}`).toBe(true);
      }
    }

    // Spot-check role-specific explicit labels (v3.5.12b: all 3 Tanks unified to balanced P.DEF+M.DEF)
    const kitOf = (id: string) => SKILL_KITS.find((k) => k.heroId === id)!.skills[2];
    expect(getSkillScaleLabel('kael', kitOf('kael'))).toBe('P.DEF+M.DEF');
    expect(getSkillScaleLabel('tie_shan', kitOf('tie_shan'))).toBe('P.DEF+M.DEF');
    expect(getSkillScaleLabel('zhen_wu', kitOf('zhen_wu'))).toBe('P.DEF+M.DEF');
    expect(getSkillScaleLabel('vex', kitOf('vex'))).toBe('P.ATK');
    expect(getSkillScaleLabel('long_di', kitOf('long_di'))).toBe('P.ATK');
    expect(getSkillScaleLabel('mei_zhu', kitOf('mei_zhu'))).toBe('P.ATK');
    expect(getSkillScaleLabel('mo_yan', kitOf('mo_yan'))).toBe('M.ATK');
    expect(getSkillScaleLabel('yue_ying', kitOf('yue_ying'))).toBe('M.ATK');
    expect(getSkillScaleLabel('lei_gang', kitOf('lei_gang'))).toBe('M.ATK');
    expect(getSkillScaleLabel('qing_yun', kitOf('qing_yun'))).toBe('M.ATK');
    expect(getSkillScaleLabel('lyra', kitOf('lyra'))).toBe('SPI');
    expect(getSkillScaleLabel('bing_xin', kitOf('bing_xin'))).toBe('SPI');
    expect(getSkillScaleLabel('hua_ling', kitOf('hua_ling'))).toBe('SPI');
  });
});
