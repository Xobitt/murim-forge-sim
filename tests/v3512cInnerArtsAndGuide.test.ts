import { describe, expect, it } from 'vitest';
import {
  ARCHITECTURE_CONTRACTS,
  COMBAT_MECHANIC_GLOSSARY,
  INNER_ARTS,
  ROLE_SYNERGY_GUIDES,
  ROLES,
  buildSquadSnapshotPure,
  canHeroEquipInnerArt,
  computeHeroStats,
  createInitialState,
  createInnerArtInstance,
  equipInnerArtPure,
  extractInnerArtsPure,
  fuseInnerArtDuplicatePure,
  getInnerArtComputedValues,
  resolveStatGuideTarget,
  runBattleSimulation,
  salvageInnerArtPure,
  unequipInnerArtPure,
  upgradeInnerArtLevelPure,
} from '../src/core/engine';
import { migrateSaveData } from '../src/core/saveMigration';

describe('v3.5.12c Pillar 4 & 5: Adaptive Kitab Seni Dalam (Nei Gong T1-T5) & Updated StatGuide', () => {
  it('defines 18 data-driven Kitab Seni Dalam (3 per Role) and enforces strict Role compatibility', () => {
    expect(INNER_ARTS).toHaveLength(18);
    for (const r of ROLES) {
      const booksForRole = INNER_ARTS.filter((a) => a.roleId === r.id);
      expect(booksForRole, `role ${r.id}`).toHaveLength(3);
    }

    const assBook = createInnerArtInstance('ia_ass_execute', 3, 1, 5);
    expect(canHeroEquipInnerArt('vex', assBook)).toBe(true);
    expect(canHeroEquipInnerArt('yue_ying', assBook)).toBe(true);
    expect(canHeroEquipInnerArt('kael', assBook)).toBe(false);

    // Same Assassin book resolves Physical on Vex & Qi on Yue Ying!
    const onVex = getInnerArtComputedValues(assBook, 'vex');
    const onYue = getInnerArtComputedValues(assBook, 'yue_ying');
    expect(onVex.resolvedPathLabel).toBe('Fisik · P.ATK');
    expect(onYue.resolvedPathLabel).toBe('Qi · M.ATK');
    expect(onVex.resolvedDesc).toContain('Fisik · P.ATK');
    expect(onYue.resolvedDesc).toContain('Qi · M.ATK');
  });

  it('proves 1 identical Fighter Kitab Seni Dalam triggers Physical hit on Shen Lei & Qi hit on Lei Gang in battleSim', () => {
    const runWithFighterBook = (heroId: 'shen_lei' | 'lei_gang') => {
      const st = createInitialState();
      const book = createInnerArtInstance('ia_fgt_crush', 4, 2, 5);
      st.innerArts = [book];
      const eq = equipInnerArtPure(st, heroId, book.uid);
      expect(eq.ok).toBe(true);
      const nextSt = eq.ok ? eq.state : st;
      const stats = computeHeroStats(nextSt, heroId);
      expect(stats.innerArtPassive?.bookId).toBe('ia_fgt_crush');

      return runBattleSimulation({
        mode: 'boss',
        title: `Adaptive Kitab Test (${heroId})`,
        state: nextSt,
        heroIds: [heroId],
        frontHeroIds: [heroId],
        heroStatsMap: { [heroId]: { ...stats, hp: 500_000, def: 10_000, pDef: 10_000, mDef: 10_000 } },
        formationName: 'Solo',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Boneka Uji', hp: 50_000_000, atk: 50, isBoss: true }],
        unlimitedHp: true,
        barHp: 50_000_000,
        seed: 7123,
        maxDurationSec: 20,
      });
    };

    const repShen = runWithFighterBook('shen_lei');
    const repLei = runWithFighterBook('lei_gang');

    expect(repShen.mechanicsStats!.innerArtProcs ?? 0).toBeGreaterThanOrEqual(2);
    expect(repLei.mechanicsStats!.innerArtProcs ?? 0).toBeGreaterThanOrEqual(2);
    const shenProcEvents = (repShen.replayEvents ?? []).filter((e) => e.tag?.startsWith('Kitab Adaptif'));
    const leiProcEvents = (repLei.replayEvents ?? []).filter((e) => e.tag?.startsWith('Kitab Adaptif'));
    expect(shenProcEvents.length).toBeGreaterThanOrEqual(1);
    expect(leiProcEvents.length).toBeGreaterThanOrEqual(1);
    expect(shenProcEvents.every((e) => e.damageType === 'physical')).toBe(true);
    expect(leiProcEvents.every((e) => e.damageType === 'magic')).toBe(true);
  });

  it('triggers real Emergency Shield (<40% HP), Ult Shield Pierce on Vex, & Ult Qi Battery in battleSim + SquadSnapshotV1', () => {
    const st = createInitialState();
    const tankBook = createInnerArtInstance('ia_tank_aegis', 4, 0, 5);
    const vexBook = createInnerArtInstance('ia_ass_pierce', 4, 0, 5);
    const lyraBook = createInnerArtInstance('ia_sup_battery', 4, 0, 5);
    st.innerArts = [tankBook, vexBook, lyraBook];

    let cur = equipInnerArtPure(st, 'kael', tankBook.uid);
    expect(cur.ok).toBe(true);
    if (!cur.ok) return;
    cur = equipInnerArtPure(cur.state, 'vex', vexBook.uid);
    expect(cur.ok).toBe(true);
    if (!cur.ok) return;
    cur = equipInnerArtPure(cur.state, 'lyra', lyraBook.uid);
    expect(cur.ok).toBe(true);
    if (!cur.ok) return;

    const wiredState = cur.state;
    const snap = buildSquadSnapshotPure(wiredState, 1);
    const snapKael = snap.heroes.find((h) => h.heroId === 'kael')!;
    expect(snapKael.innerArt).toEqual({ bookId: 'ia_tank_aegis', tier: 4, level: 5, star: 0 });

    const kSt = computeHeroStats(wiredState, 'kael');
    const vSt = computeHeroStats(wiredState, 'vex');
    const lSt = computeHeroStats(wiredState, 'lyra');

    const rep = runBattleSimulation({
      mode: 'boss',
      title: 'Kitab Procs Verification',
      state: wiredState,
      heroIds: ['kael', 'vex', 'lyra'],
      frontHeroIds: ['kael'],
      heroStatsMap: {
        kael: { ...kSt, hp: 60_000, def: 400, pDef: 400, mDef: 400, dmgRed: 0, blockPct: 0, eva: 0 },
        vex: { ...vSt, hp: 100_000, def: 5000, pDef: 5000, mDef: 5000 },
        lyra: { ...lSt, hp: 100_000, def: 5000, pDef: 5000, mDef: 5000 },
      },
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
          enemyName: 'Perisai Raksasa',
          hp: 90_000_000,
          atk: 72_000,
          shield: 20_000_000,
          isBoss: true,
        },
      ],
      unlimitedHp: true,
      barHp: 90_000_000,
      seed: 9123,
      maxDurationSec: 25,
    });

    expect(rep.mechanicsStats!.innerArtProcs ?? 0).toBeGreaterThanOrEqual(3);
    // Vex has 0 innate shieldPiercePct — so shieldPierceHits > 0 PROVES ia_ass_pierce worked!
    expect(rep.mechanicsStats!.shieldPierceHits).toBeGreaterThanOrEqual(1);
    expect((rep.replayEvents ?? []).some((e) => e.type === 'shield' && e.tag?.startsWith('Kitab:'))).toBe(true);
  });

  it('supports Upgrade, Duplicate Fusion (★0->★5 & T1->T2), Salvage, 10x Extraction T3+ Pity, & lossless legacy save migration', () => {
    // 1) Legacy save without innerArts receives 6 starter books + 120 Dust automatically
    const legacy = {
      schemaVersion: 16,
      gold: 50_000,
      abyssCoins: 400,
      reputation: 120,
      inventory: [],
      gems: [],
    };
    const migrated = migrateSaveData(legacy);
    expect(migrated.gold).toBe(50_000);
    expect(migrated.innerArts).toHaveLength(6);
    expect(migrated.innerArtDust).toBe(120);

    // 2) Upgrade + Unequip + Salvage
    let st = migrated;
    const targetBook = st.innerArts[0];
    const up = upgradeInnerArtLevelPure(st, targetBook.uid, 'dust');
    expect(up.ok).toBe(true);
    if (!up.ok) return;
    expect(up.art.level).toBe(2);
    st = up.state;

    const eq = equipInnerArtPure(st, 'kael', targetBook.uid);
    expect(eq.ok).toBe(true);
    if (!eq.ok) return;
    // Cannot salvage while equipped
    expect(salvageInnerArtPure(eq.state, targetBook.uid).ok).toBe(false);
    const uneq = unequipInnerArtPure(eq.state, 'kael');
    expect(uneq.ok).toBe(true);
    if (!uneq.ok) return;
    const salv = salvageInnerArtPure(uneq.state, targetBook.uid);
    expect(salv.ok).toBe(true);
    if (!salv.ok) return;
    expect(salv.dustGained).toBeGreaterThan(0);

    // 3) Duplicate Fusion: ★0 -> ★1 and ★5 T1 -> ★0 T2 Promotion!
    const bMain = createInnerArtInstance('ia_ass_execute', 1, 5, 4);
    const bDup = createInnerArtInstance('ia_ass_execute', 1, 0, 1);
    st = { ...salv.state, gold: 100_000, innerArts: [bMain, bDup] };
    const fused = fuseInnerArtDuplicatePure(st, bMain.uid, bDup.uid);
    expect(fused.ok).toBe(true);
    if (!fused.ok) return;
    expect(fused.promotedTier).toBe(true);
    expect(fused.art.tier).toBe(2);
    expect(fused.art.star).toBe(0);
    expect(fused.art.level).toBe(4);
    expect(fused.state.innerArts).toHaveLength(1);

    // 4) 10x Extraction guarantees >= 1 T3+ book
    const ext = extractInnerArtsPure(fused.state, 10, 'assassin', 'gold', 2026);
    expect(ext.ok).toBe(true);
    if (!ext.ok) return;
    expect(ext.summary.obtained).toHaveLength(10);
    expect(ext.summary.obtained.some((b) => b.tier >= 3)).toBe(true);
  });

  it('exposes complete v3.5.12 StatGuide contracts, 6-slot synergies, & 10-entry combat mechanics glossary', () => {
    expect(ARCHITECTURE_CONTRACTS).toHaveLength(5);
    expect(ROLE_SYNERGY_GUIDES).toHaveLength(7);
    expect(COMBAT_MECHANIC_GLOSSARY.length).toBeGreaterThanOrEqual(10);
    const ids = new Set(COMBAT_MECHANIC_GLOSSARY.map((m) => m.id));
    expect(ids.has('dispel')).toBe(true);
    expect(ids.has('shield_shatter')).toBe(true);
    expect(ids.has('shield_pierce')).toBe(true);
    expect(ids.has('qi_drain')).toBe(true);
    expect(ids.has('detonate_burn')).toBe(true);
    expect(ids.has('undying')).toBe(true);
    expect(ids.has('vulnerability')).toBe(true);
    expect(ids.has('cc_immunity')).toBe(true);
    expect(resolveStatGuideTarget().tab).toBe('contracts');
    expect(resolveStatGuideTarget('vit').tab).toBe('primary');
    expect(resolveStatGuideTarget('crit').tab).toBe('combat');
    expect(resolveStatGuideTarget('builds').tab).toBe('builds');
  });
});
