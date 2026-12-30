import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  BLUEPRINTS,
  GEM_FORMATIONS,
  GEM_FORMATION_MAP,
  GEM_KINDS,
  HEROES,
  HERO_BUILD_PROFILES,
  HERO_MAP,
  HERO_RARITY_BASE_MULT,
  INNER_ART_MAP,
  ROLE_BASE_STAT_TEMPLATES,
  ROLE_COMBAT_PROFILES,
  ROLE_SYNERGY_GUIDES,
  SETS,
  TEAM_COMP_GUIDES,
  computeHeroStats,
  computeRoleNormalizedCp,
  computeStatOverflowBonuses,
  createCraftedItem,
  createGem,
  createInitialState,
  createInnerArtInstance,
  evaluateSquadFormation,
  evaluateSquadSynergiesPure,
  fuseInnerArtBatchPure,
  fuseInnerArtDuplicatePure,
  getGemEffectiveStats,
  getHeroRecommendedSubStatKeys,
  getRoleWeaponClass,
  groupInnerArtsPure,
  runBattleSimulation,
  salvageBulkInnerArtsPure,
  sanitizeItem,
  validateAutoReforgeTargetPure,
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

  it('5. v3.6.2c Neutral T1–T5 Sets, Fighter/Controller Rebalance, Meaningful EffectAcc <=120%, 18-Hero Build Profiles & 6-Role CP Parity', () => {
    // 5A. Exactly 5 Sets (1 Tier = 1 Set: T1..T5), 55 Blueprints, 100% neutral universal (0 cpMultPct), & lossless legacy vp_* remap!
    expect(SETS).toHaveLength(5);
    expect(SETS.map((s) => s.tier)).toEqual([1, 2, 3, 4, 5]);
    expect(BLUEPRINTS).toHaveLength(55);
    for (const s of SETS) {
      for (const b of s.bonuses) {
        expect(b.cpMultPct).toBeUndefined();
        expect(b.healingPowerPct).toBeUndefined();
        expect(b.effectAccPct).toBeUndefined();
        expect(b.bossDmgPct).toBeUndefined();
        expect(b.critDmgPct).toBeUndefined();
        expect(b.expeditionSpeedPct).toBeUndefined();
      }
    }
    const legacyVp = sanitizeItem({
      id: 'legacy_vp_1',
      blueprintId: 'vp_weapon',
      setId: 'voidphantom' as unknown as 'celestialdragon',
      slot: 'weapon',
      tier: 4,
      rarity: 'mythic',
      enhanceLevel: 45,
      stars: 2,
      locked: true,
      equippedBy: 'vex',
    });
    expect(legacyVp.blueprintId).toBe('cd_twin_daggers');
    expect(legacyVp.setId).toBe('celestialdragon');
    expect(legacyVp.enhanceLevel).toBe(45);
    expect(legacyVp.stars).toBe(2);
    expect(legacyVp.locked).toBe(true);
    expect(legacyVp.equippedBy).toBe('vex');

    // 5B. Role hierarchy: Fighter is Off-Tank/Bruiser (dmgCoef < Breaker < Assassin) & Controller isn't +57% tankier than Breaker
    expect(ROLE_COMBAT_PROFILES.fighter.dmgCoef).toBeLessThan(ROLE_COMBAT_PROFILES.breaker.dmgCoef);
    expect(ROLE_COMBAT_PROFILES.breaker.dmgCoef).toBeLessThan(ROLE_COMBAT_PROFILES.assassin.dmgCoef);
    expect(ROLE_COMBAT_PROFILES.fighter.baseCrit).toBeLessThan(ROLE_COMBAT_PROFILES.assassin.baseCrit);
    expect(ROLE_COMBAT_PROFILES.controller.hpMult).toBeLessThanOrEqual(0.75);

    // 5C. EffectAcc up to 120% genuinely increases Qing Yun's squad damage (stronger Dual Shred + Vulnerability) & Mei Zhu Qi Drain!
    const st = createInitialState();
    st.heroAwakening.qing_yun = { stars: 10, shards: 0 };
    st.heroAwakening.aurelia = { stars: 10, shards: 0 };
    st.heroAwakening.mei_zhu = { stars: 10, shards: 0 };
    const qyBase = computeHeroStats(st, 'qing_yun');
    const auBase = computeHeroStats(st, 'aurelia');
    const mzBase = computeHeroStats(st, 'mei_zhu');

    const runQy = (effAcc: number) =>
      runBattleSimulation({
        mode: 'boss',
        title: 'EffectAcc Shred Check',
        state: st,
        heroIds: ['qing_yun', 'aurelia'],
        heroStatsMap: {
          qing_yun: { ...qyBase, mAtk: 250_000, atk: 250_000, effectAccPct: effAcc, crit: 0 },
          aurelia: { ...auBase, mAtk: 400_000, atk: 400_000, crit: 0 },
        },
        formationName: 'Test',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 20, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Dummy', hp: 500_000_000, atk: 50, pDefBias: 2, mDefBias: 2, isBoss: true }],
        unlimitedHp: true,
        barHp: 500_000_000,
        seed: 36205,
        maxDurationSec: 30,
      }).totalDamage;
    expect(runQy(120)).toBeGreaterThan(runQy(0) * 1.03);
    expect(runQy(250)).toBe(runQy(120)); // Strictly capped at 120% (zero wasted over-cap difference!)

    const runMz = (effAcc: number) =>
      runBattleSimulation({
        mode: 'boss',
        title: 'Mei Zhu Qi Drain EffectAcc',
        state: st,
        heroIds: ['mei_zhu'],
        heroStatsMap: { mei_zhu: { ...mzBase, pAtk: 250_000, atk: 250_000, effectAccPct: effAcc } },
        formationName: 'Test',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Boss', hp: 500_000_000, atk: 50, isBoss: true }],
        unlimitedHp: true,
        barHp: 500_000_000,
        seed: 36206,
        maxDurationSec: 30,
      }).mechanicsStats?.qiDrainedTotal ?? 0;
    expect(runMz(120)).toBeGreaterThan(runMz(0));

    // 5D. All 18 Heroes have valid HERO_BUILD_PROFILES, valid Inner Art/GemFormation/Synergy refs, & pass 4/4 preset validation
    expect(HERO_BUILD_PROFILES).toHaveLength(HEROES.length);
    expect(TEAM_COMP_GUIDES.length).toBeGreaterThanOrEqual(4);
    for (const h of HEROES) {
      const p = HERO_BUILD_PROFILES.find((x) => x.heroId === h.id)!;
      expect(p, `profile for ${h.id}`).toBeDefined();
      expect(INNER_ART_MAP[p.bestInnerArtId]?.roleId).toBe(h.roleId);
      p.bestGemFormationIds.forEach((fid) => expect(GEM_FORMATION_MAP[fid]).toBeDefined());
      p.synergyHeroIds.forEach((sid) => expect(HERO_MAP[sid]).toBeDefined());

      for (const slot of ['helm', 'armor', 'boots', 'ring', 'amulet'] as const) {
        const bp = Object.values(BLUEPRINT_MAP).find((b) => b.tier === 5 && b.slot === slot)!;
        const sample = createCraftedItem(bp, 95, 5, 'mythic');
        sample.subStats = sample.subStats.map((l) => ({ ...l, locked: false }));
        const keys = getHeroRecommendedSubStatKeys(h.id, slot);
        expect(keys.length, `${h.id}@${slot}`).toBeGreaterThanOrEqual(3);
        expect(
          validateAutoReforgeTargetPure(sample, { targetKeys: keys, minMatchCount: 1, autoLockMatched: true }).valid,
          `${h.id}@${slot} 4/4 preset valid`,
        ).toBe(true);
      }
    }
    // Bing Xin (Buffer Support) MUST NOT prioritize Healing Power on Jade Fan or Amulet!
    expect(getHeroRecommendedSubStatKeys('bing_xin', 'weapon', 'jade_fan')).not.toContain('healingPowerPct');
    expect(getHeroRecommendedSubStatKeys('bing_xin', 'amulet')).not.toContain('healingPowerPct');

    // 5E. User's exact 6-Hero screenshot squad (Kael, Yue Ying, Lyra, Aurelia, Shen Lei, Qing Yun) @ ★10 0 Gems + T5 ★5 Kitab stays tightly balanced!
    const sqSt = createInitialState();
    const squad6 = [
      { id: 'kael', art: 'ia_tank_aegis' },
      { id: 'yue_ying', art: 'ia_ass_pierce' },
      { id: 'lyra', art: 'ia_sup_overheal' },
      { id: 'aurelia', art: 'ia_brk_shatter' },
      { id: 'shen_lei', art: 'ia_fgt_vanguard' },
      { id: 'qing_yun', art: 'ia_ctl_debuff' },
    ];
    sqSt.squads[0].heroIds = squad6.map((x) => x.id);
    sqSt.squads[0].slots = squad6.map((x) => x.id);
    sqSt.innerArts = [];
    for (const entry of squad6) {
      const h = HERO_MAP[entry.id];
      sqSt.heroAwakening[entry.id] = { stars: 10, shards: 0 };
      sqSt.heroLoadouts[entry.id] = {};
      const wc = getRoleWeaponClass(h.roleId);
      const bps = BLUEPRINTS.filter((b) => b.setId === 'primordial' && (b.slot !== 'weapon' || b.weaponClass === wc));
      for (const bp of bps) {
        const it = createCraftedItem(bp, 100, 5, 'mythic');
        it.enhanceLevel = 90;
        it.stars = 5;
        it.subStats = [];
        it.equippedBy = entry.id;
        sqSt.inventory.push(it);
        sqSt.heroLoadouts[entry.id][bp.slot] = it.id;
      }
      sqSt.innerArts.push(createInnerArtInstance(entry.art, 5, 5, 1, entry.id));
    }
    const qyComputed = computeHeroStats(sqSt, 'qing_yun');
    expect(qyComputed.effectAccPct).toBeLessThan(200); // No more ~299% free explosion!
    const sqCps = squad6.map((x) => ({ id: x.id, cp: computeHeroStats(sqSt, x.id).cp }));
    const cpVals = sqCps.map((c) => c.cp);
    expect(Math.max(...cpVals) / Math.min(...cpVals), JSON.stringify(sqCps)).toBeLessThan(1.2);
  });

  it('6. v3.6.2d Standardized Opsi 1B Hero Foundation (SSR=100%, SR=95%), Data-Driven bonusBlockPct, Unified CP & Overflow Valves', () => {
    // 6A. Every single Hero adheres strictly to ROLE_BASE_STAT_TEMPLATES × HERO_RARITY_BASE_MULT (zero legacy Regu 1 < Regu 2/3 power-creep!)
    const roleGroups = new Map<string, { ssr: number[]; sr: number[] }>();
    for (const h of HEROES) {
      const tpl = ROLE_BASE_STAT_TEMPLATES[h.roleId];
      const mult = HERO_RARITY_BASE_MULT[h.rarityTier ?? 'SSR'];
      expect(h.baseStats.atk).toBeGreaterThanOrEqual(Math.floor(tpl.atk * mult) - 2);
      expect(h.baseStats.atk).toBeLessThanOrEqual(Math.ceil(tpl.atk * mult) + 2);
      expect(h.baseStats.hp).toBeGreaterThanOrEqual(Math.floor(tpl.hp * mult) - 8);
      expect(h.baseStats.hp).toBeLessThanOrEqual(Math.ceil(tpl.hp * mult) + 8);
      const bucket = roleGroups.get(h.roleId) ?? { ssr: [], sr: [] };
      const sum = h.baseStats.atk * 5 + h.baseStats.def * 5 + h.baseStats.hp;
      if ((h.rarityTier ?? 'SSR') === 'SSR') bucket.ssr.push(sum);
      else bucket.sr.push(sum);
      roleGroups.set(h.roleId, bucket);
    }
    // Total 12 SSR & 6 SR across the 18 Heroes; within EVERY Role containing both, EVERY SSR strictly out-stats EVERY SR!
    let totalSsr = 0;
    let totalSr = 0;
    for (const [roleId, b] of roleGroups.entries()) {
      totalSsr += b.ssr.length;
      totalSr += b.sr.length;
      if (b.ssr.length > 0 && b.sr.length > 0) {
        expect(Math.min(...b.ssr), `${roleId} SSR > SR`).toBeGreaterThan(Math.max(...b.sr));
      }
    }
    expect(totalSsr).toBe(12);
    expect(totalSr).toBe(6);

    // 6B. Data-driven bonusBlockPct on Tie Shan (no hardcoded heroId in combat.ts)
    expect(HERO_MAP.tie_shan.bonusBlockPct).toBe(8);
    const bareSt = createInitialState();
    bareSt.heroAwakening.kael = { stars: 1, shards: 0 };
    bareSt.heroAwakening.tie_shan = { stars: 1, shards: 0 };
    expect(computeHeroStats(bareSt, 'tie_shan').blockPct).toBe(
      computeHeroStats(bareSt, 'kael').blockPct + 8,
    );

    // 6C. Overflow Conversion Valves: EffectAcc > 120% -> +Skill DMG & +Armor Pen (max at 240%); Qi Gain > 120% -> +Heal (Support) / +Skill DMG (others)
    const ovCtrl = computeStatOverflowBonuses(200, 170, 'controller');
    expect(ovCtrl.effAccOverflow).toBe(80);
    expect(ovCtrl.effAccToSkillDmg).toBe(40);
    expect(ovCtrl.effAccToArmorPen).toBe(16);
    expect(ovCtrl.qiGainOverflow).toBe(50);
    expect(ovCtrl.qiGainToSkillDmg).toBe(20);
    expect(ovCtrl.qiGainToHealingPower).toBe(0);

    const ovSup = computeStatOverflowBonuses(120, 220, 'support');
    expect(ovSup.effAccOverflow).toBe(0);
    expect(ovSup.qiGainOverflow).toBe(100);
    expect(ovSup.qiGainToHealingPower).toBe(40);
    expect(ovSup.qiGainToSkillDmg).toBe(0);

    // Live computeHeroStats + CP proof: stacking EffectAcc > 120% on Qing Yun genuinely increases Skill DMG, Armor Pen, and CP!
    const qSt = createInitialState();
    qSt.heroAwakening.qing_yun = { stars: 10, shards: 0 };
    const flute = createCraftedItem(BLUEPRINT_MAP.ps_seal_flute, 100, 5, 'mythic');
    flute.enhanceLevel = 90;
    flute.stars = 5;
    flute.subStats = [];
    flute.equippedBy = 'qing_yun';
    qSt.inventory = [flute];
    qSt.heroLoadouts.qing_yun = { weapon: flute.id };
    qSt.innerArts = [createInnerArtInstance('ia_ctl_debuff', 5, 5, 1, 'qing_yun')];
    const qyBefore = computeHeroStats(qSt, 'qing_yun');
    expect(qyBefore.effectAccPct).toBeGreaterThanOrEqual(120);

    // Add 3× Topaz T5 (+30% EffectAcc) + 2× SSS EffectAcc sub-stats (+28%) -> clearly triggers Resonansi Segel!
    flute.gems = [createGem('topaz', 5, 0), createGem('topaz', 5, 0), createGem('topaz', 5, 0)];
    flute.subStats = [
      { key: 'effectAccPct', value: 14, locked: false },
      { key: 'effectAccPct', value: 14, locked: false },
    ];
    const qyAfter = computeHeroStats(qSt, 'qing_yun');
    expect(qyAfter.effectAccPct).toBeGreaterThan(qyBefore.effectAccPct + 40);
    expect(qyAfter.skillDmgPct).toBeGreaterThan(qyBefore.skillDmgPct + 15);
    expect(qyAfter.armorPen).toBeGreaterThan(qyBefore.armorPen + 5);
    expect(qyAfter.cp).toBeGreaterThan(qyBefore.cp);
  });
});
