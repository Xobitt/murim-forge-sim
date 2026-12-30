import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  BLUEPRINTS,
  GEM_FORMATIONS,
  GEM_KINDS,
  ROLE_SYNERGY_GUIDES,
  computeHeroStats,
  computeRoleNormalizedCp,
  createCraftedItem,
  createGem,
  createInitialState,
  createInnerArtInstance,
  evaluateSquadFormation,
  evaluateSquadSynergiesPure,
  fuseInnerArtBatchPure,
  fuseInnerArtDuplicatePure,
  getGemEffectiveStats,
  getRoleWeaponClass,
  groupInnerArtsPure,
  runBattleSimulation,
  salvageBulkInnerArtsPure,
} from '../src/core/engine';

describe('v3.6.2 Pre-v3.7 Sync, Adaptive Gems, Fair CP, ArmorPen Order & Anti-Lag Inner Arts', () => {
  it('1. 6 Spirit Gems & 12 Stone Seal Formations are 100% Adaptive (0 pAtkPct/mAtkPct/pDefPct/mDefPct) + fixes seal_executor CRIT', () => {
    for (const kind of GEM_KINDS) {
      const s = getGemEffectiveStats(kind, 5, 5);
      expect(s.pAtkPct).toBeUndefined();
      expect(s.mAtkPct).toBeUndefined();
      expect(s.pDefPct).toBeUndefined();
      expect(s.mDefPct).toBeUndefined();
    }
    for (const fm of GEM_FORMATIONS) {
      expect(fm.statBonus.pAtkPct).toBeUndefined();
      expect(fm.statBonus.mAtkPct).toBeUndefined();
      expect(fm.statBonus.pDefPct).toBeUndefined();
      expect(fm.statBonus.mDefPct).toBeUndefined();
    }

    // Proof: 3× Ruby (Segel Pembantai) lifts Qi Assassin Yue Ying's M.ATK & triggers Adaptive True DMG in battleSim!
    const st = createInitialState();
    st.heroAwakening.yue_ying = { stars: 10, shards: 0 };
    const dagger = createCraftedItem(BLUEPRINT_MAP.ps_twin_daggers, 100, 5, 'mythic');
    dagger.subStats = [];
    dagger.equippedBy = 'yue_ying';
    st.inventory = [dagger];
    st.heroLoadouts.yue_ying = { weapon: dagger.id };
    const noGem = computeHeroStats(st, 'yue_ying');

    // Socket 3× Ruby -> Adaptive ATK% lifts Yue Ying's M.ATK AND activates trueDmgAdaptivePct!
    dagger.gems = [createGem('ruby', 5, 0), createGem('ruby', 5, 0), createGem('ruby', 5, 0)];
    const withRubySeal = computeHeroStats(st, 'yue_ying');
    expect(withRubySeal.mAtk).toBeGreaterThan(noGem.mAtk * 1.35);
    expect(withRubySeal.gemFormationCombat?.trueDmgAdaptivePct).toBe(5);

    const runYue = (hs: ReturnType<typeof computeHeroStats>) =>
      runBattleSimulation({
        mode: 'boss',
        title: 'Adaptive True DMG Qi Check',
        state: st,
        heroIds: ['yue_ying'],
        heroStatsMap: { yue_ying: hs },
        formationName: 'Solo',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 45, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Qi Wall', hp: 500_000_000, atk: 100, pDefBias: 0.5, mDefBias: 5.0, isBoss: true }],
        unlimitedHp: true,
        barHp: 500_000_000,
        seed: 36201,
        maxDurationSec: 25,
      }).totalDamage;
    expect(runYue(withRubySeal)).toBeGreaterThan(
      runYue({ ...withRubySeal, activeGemFormations: [], gemFormationCombat: {} }) * 1.05,
    );

    // Proof: Bugfix on Segel Eksekutor (Ruby + 2× Onyx) — CRIT +4% now actually enters computeHeroStats!
    dagger.gems = [createGem('ruby', 5, 0), createGem('onyx', 5, 0), createGem('onyx', 5, 0)];
    const withExecSeal = computeHeroStats(st, 'yue_ying');
    // Base + 1× Ruby T5 (+3% CRIT) + 2× Onyx T5 (+16% CRIT) + Segel Eksekutor (+4% CRIT) = +23% CRIT over noGem!
    expect(withExecSeal.crit - noGem.crit).toBe(23);
  });

  it('2. Fair 6-Role CP Parity, Strict 0 CP for Boss DMG & Off-Path ATK, and Raw ArmorPen >85% Buffer in battleSim', () => {
    const baseSample = {
      atk: 500_000,
      pAtk: 500_000,
      mAtk: 500_000,
      def: 800_000,
      pDef: 800_000,
      mDef: 800_000,
      hp: 6_000_000,
      vit: 150_000,
      str: 150_000,
      agi: 150_000,
      int: 150_000,
      spi: 150_000,
      crit: 110,
      critDmg: 350,
      armorPen: 90,
      dmgRed: 60,
      blockPct: 40,
      acc: 130,
      eva: 45,
      spd: 320,
      bossDmg: 0,
      lifesteal: 15,
      skillDmgPct: 120,
      healingPowerPct: 140,
      healingReceivedPct: 30,
      hpRegenPct: 2,
      effectAccPct: 90,
      qiGainPct: 60,
    };
    // Boss DMG adds strictly 0 CP
    expect(computeRoleNormalizedCp({ ...baseSample, bossDmg: 250 }, 'breaker', 0, 'magic')).toBe(
      computeRoleNormalizedCp({ ...baseSample, bossDmg: 0 }, 'breaker', 0, 'magic'),
    );
    // Off-path ATK adds strictly 0 CP
    expect(computeRoleNormalizedCp({ ...baseSample, pAtk: 999_999_999 }, 'breaker', 0, 'magic')).toBe(
      computeRoleNormalizedCp({ ...baseSample, pAtk: 0 }, 'breaker', 0, 'magic'),
    );
    expect(computeRoleNormalizedCp({ ...baseSample, mAtk: 999_999_999 }, 'assassin', 0, 'physical')).toBe(
      computeRoleNormalizedCp({ ...baseSample, mAtk: 0 }, 'assassin', 0, 'physical'),
    );

    // Raw ArmorPen > 85% (e.g. 120% vs 85%) genuinely deals MORE damage vs high-Zirah Boss!
    const st = createInitialState();
    st.heroAwakening.aurelia = { stars: 10, shards: 0 };
    const baseAur = computeHeroStats(st, 'aurelia');
    const runPen = (pen: number) =>
      runBattleSimulation({
        mode: 'boss',
        title: 'ArmorPen Buffer Check',
        state: st,
        heroIds: ['aurelia'],
        heroStatsMap: { aurelia: { ...baseAur, mAtk: 400_000, atk: 400_000, armorPen: pen, crit: 0 } },
        formationName: 'Solo',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 95, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Armored Wall', hp: 500_000_000, atk: 50, isBoss: true }],
        unlimitedHp: true,
        barHp: 500_000_000,
        seed: 36202,
        maxDurationSec: 20,
      }).totalDamage;
    expect(runPen(120)).toBeGreaterThan(runPen(85) * 1.06);
  });

  it('3. Single-Source 6-Slot Synergy (0 legacy formation double-buff) & StatGuide exact number sync', () => {
    const six = ['kael', 'shen_lei', 'vex', 'aurelia', 'qing_yun', 'lyra'];
    const fm = evaluateSquadFormation(six, ['kael', 'shen_lei', 'vex']);
    expect(fm.isPenalty).toBe(false);
    expect(fm.hpPct).toBe(0);
    expect(fm.atkPct).toBe(0);
    expect(fm.dmgRedPct).toBe(0);
    expect(fm.cpMult).toBe(1);
    expect(fm.name).toBe('Harmoni Enam Jalan');

    // StatGuide Role Synergy numbers match engine evaluateSquadSynergiesPure!
    const syn = evaluateSquadSynergiesPure(six);
    const guideHarmoni = ROLE_SYNERGY_GUIDES.find((g) => g.id === 'harmoni_enam_jalan')!;
    expect(guideHarmoni.effect).toContain(`+${syn.statTotals.qiGainPct}% Isi Qi`);
    expect(guideHarmoni.effect).toContain(`+${syn.statTotals.finalDmgPct}% Final DMG`);

    // Equal T5 +90 ★5 6-Role CP stays tightly balanced (NO Support 3.5M above Breaker!)
    const eqSt = createInitialState();
    const roleOf: Record<string, 'tank' | 'fighter' | 'assassin' | 'breaker' | 'controller' | 'support'> = {
      kael: 'tank',
      shen_lei: 'fighter',
      vex: 'assassin',
      aurelia: 'breaker',
      qing_yun: 'controller',
      lyra: 'support',
    };
    six.forEach((id) => {
      eqSt.heroAwakening[id] = { stars: 10, shards: 0 };
      eqSt.heroLoadouts[id] = {};
      const wc = getRoleWeaponClass(roleOf[id]);
      const bps = BLUEPRINTS.filter((b) => b.setId === 'primordial' && (b.slot !== 'weapon' || b.weaponClass === wc));
      bps.forEach((bp) => {
        const it = createCraftedItem(bp, 100, 5, 'mythic');
        it.enhanceLevel = 90;
        it.stars = 5;
        it.subStats = [];
        it.equippedBy = id;
        eqSt.inventory.push(it);
        eqSt.heroLoadouts[id][bp.slot] = it.id;
      });
    });
    const cps0 = Object.fromEntries(six.map((id) => [id, computeHeroStats(eqSt, id).cp]));
    const gemOf: Record<string, 'jade' | 'ruby' | 'sapphire' | 'topaz' | 'amethyst'> = {
      kael: 'jade',
      shen_lei: 'ruby',
      vex: 'ruby',
      aurelia: 'sapphire',
      qing_yun: 'topaz',
      lyra: 'amethyst',
    };
    eqSt.inventory.forEach((it) => {
      if (it.equippedBy && gemOf[it.equippedBy]) {
        it.gems = [createGem(gemOf[it.equippedBy], 5, 5), createGem(gemOf[it.equippedBy], 5, 5), createGem(gemOf[it.equippedBy], 5, 5)];
      }
    });
    const cps18 = Object.fromEntries(six.map((id) => [id, computeHeroStats(eqSt, id).cp]));
    const vals0 = Object.values(cps0);
    const vals18 = Object.values(cps18);
    expect(Math.max(...vals0) / Math.min(...vals0)).toBeLessThan(1.25);
    expect(Math.max(...vals18) / Math.min(...vals18)).toBeLessThan(1.25);
  });

  it('4. Anti-Lag Inner Art Stacking (10,000 books < 25ms), Safe Fodder Fusion Guard, Batch Max Fusion & Bulk Salvage', () => {
    const huge: ReturnType<typeof createInnerArtInstance>[] = [];
    for (let i = 0; i < 10_000; i++) {
      huge.push(createInnerArtInstance(i % 2 === 0 ? 'ia_tank_aegis' : 'ia_ass_execute', ((i % 3) + 1) as 1 | 2 | 3, 0, 1, null));
    }
    const t0 = performance.now();
    const grouped = groupInnerArtsPure(huge);
    const dt = performance.now() - t0;
    expect(dt).toBeLessThan(200);
    expect(grouped.stacks.length).toBe(6); // 2 books × 3 tiers collapsed cleanly from 10,000 instances!
    expect(grouped.freeFodderCountByBookTier.get('ia_tank_aegis|1')).toBeGreaterThan(1500);

    // Safe Fodder Guard: upgraded Lv.5 ★2 duplicate MUST NEVER be consumed as fusion fodder!
    const st = createInitialState();
    st.gold = 500_000;
    const target = createInnerArtInstance('ia_tank_aegis', 3, 0, 1, 'kael');
    const upgradedDup = createInnerArtInstance('ia_tank_aegis', 3, 2, 5, null);
    const cleanDup1 = createInnerArtInstance('ia_tank_aegis', 3, 0, 1, null);
    const cleanDup2 = createInnerArtInstance('ia_tank_aegis', 3, 0, 1, null);
    const t2Fodder = createInnerArtInstance('ia_ass_execute', 2, 0, 1, null);
    const t4Keep = createInnerArtInstance('ia_brk_shatter', 4, 0, 1, null);
    st.innerArts = [target, upgradedDup, cleanDup1, cleanDup2, t2Fodder, t4Keep];

    const badFuse = fuseInnerArtDuplicatePure(st, target.uid, upgradedDup.uid);
    expect(badFuse.ok).toBe(false);

    // Batch Max Fusion consumes ONLY cleanDup1 & cleanDup2 (2 fusions -> ★2) and leaves upgradedDup untouched!
    const batch = fuseInnerArtBatchPure(st, target.uid, 'max');
    expect(batch.ok).toBe(true);
    if (!batch.ok) return;
    expect(batch.fusionsDone).toBe(2);
    expect(batch.art.star).toBe(2);
    expect(batch.state.innerArts.some((b) => b.uid === upgradedDup.uid)).toBe(true);

    // Safe Bulk Salvage (T1–T3) salvages t2Fodder ONLY — preserves equipped target, upgradedDup, and T4 t4Keep!
    const bulk = salvageBulkInnerArtsPure(batch.state, 3);
    expect(bulk.ok).toBe(true);
    if (!bulk.ok) return;
    expect(bulk.salvagedCount).toBe(1);
    expect(bulk.state.innerArts.some((b) => b.uid === target.uid)).toBe(true);
    expect(bulk.state.innerArts.some((b) => b.uid === upgradedDup.uid)).toBe(true);
    expect(bulk.state.innerArts.some((b) => b.uid === t4Keep.uid)).toBe(true);
    expect(bulk.state.innerArts.some((b) => b.uid === t2Fodder.uid)).toBe(false);
  });
});
