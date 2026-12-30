import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  GEM_FORMATIONS,
  GEM_KINDS,
  GEM_META,
  HEROES,
  HERO_MAP,
  SKILL_KITS,
  SUBSTAT_GRADE_META,
  SUBSTAT_POOL_MAP,
  computeHeroStats,
  createCraftedItem,
  createGem,
  createInitialState,
  createSeededRng,
  evaluateSquadFormation,
  extractSpiritGemsPure,
  findWeaponBlueprintForSetAndClass,
  getItemGemFormationHints,
  getItemMaxSockets,
  getRoleWeaponClass,
  getSubStatTierMultiplier,
  resolveItemGemFormation,
  runBattleSimulation,
  transmuteSpiritGemsPure,
} from '../src/core/engine';
import type {
  CraftedItem,
  GameState,
  GemKind,
  HeroComputedStats,
  HeroRoleId,
  SlotId,
  SubStat,
} from '../src/core/types';

function makeSub(key: SubStat['key']): SubStat {
  const def = SUBSTAT_POOL_MAP[key];
  const raw = def.max * getSubStatTierMultiplier(5) * SUBSTAT_GRADE_META.SS.mult;
  return {
    key,
    label: def.label,
    value: key === 'hpRegenPct' ? Math.round(raw * 10) / 10 : Math.max(1, Math.round(raw)),
    suffix: def.suffix,
    grade: 'SS',
  };
}

function buildHeroGearedState(
  heroIds: string[],
  opts?: {
    with18Gems?: boolean;
    customGemsByHero?: Record<string, [GemKind, GemKind, GemKind]>;
    stars?: number;
  },
): GameState {
  const st = createInitialState();
  const inv: CraftedItem[] = [];
  const loadouts: GameState['heroLoadouts'] = { ...st.heroLoadouts };
  const slots: SlotId[] = ['weapon', 'helm', 'armor', 'boots', 'ring', 'amulet'];
  const stars = opts?.stars ?? 10;

  for (const h of HEROES) {
    st.heroAwakening[h.id] = { stars, shards: 0 };
    st.heroSkillLevels[h.id] = [10, 10, 10];
    st.heroMeridians[h.id] = 30;
    st.heroPillsConsumed[h.id] = { blade_pill: 30, dragon_blood_pill: 30, jade_armor_pill: 30 };
  }

  const defaultGems: Record<HeroRoleId, [GemKind, GemKind, GemKind]> = {
    tank: ['jade', 'jade', 'amethyst'],
    assassin: ['ruby', 'onyx', 'onyx'],
    breaker: ['sapphire', 'sapphire', 'topaz'],
    support: ['amethyst', 'amethyst', 'topaz'],
    fighter: ['ruby', 'ruby', 'ruby'],
    controller: ['sapphire', 'topaz', 'onyx'],
  };

  const defaultSubs: Record<HeroRoleId, SubStat['key'][]> = {
    tank: ['vitPct', 'hpPct', 'defPct', 'dmgRed'],
    assassin: ['agiPct', 'atkPct', 'crit', 'critDmg'],
    breaker: ['intPct', 'atkPct', 'skillDmgPct', 'critDmg'],
    support: ['spiPct', 'healingPowerPct', 'defPct', 'qiGainPct'],
    fighter: ['strPct', 'atkPct', 'crit', 'lifesteal'],
    controller: ['intPct', 'atkPct', 'effectAccPct', 'qiGainPct'],
  };

  for (const hid of heroIds) {
    const roleId = HERO_MAP[hid].roleId;
    const lo: Partial<Record<SlotId, string>> = {};
    for (const sl of slots) {
      const bp =
        sl === 'weapon'
          ? findWeaponBlueprintForSetAndClass('primordial', getRoleWeaponClass(roleId))!
          : BLUEPRINTS.find((b) => b.setId === 'primordial' && b.slot === sl)!;
      const it = createCraftedItem(bp, 96, 5, 'mythic');
      it.id = `v3510_${hid}_${sl}`;
      it.enhanceLevel = 90;
      it.stars = 5;
      it.equippedBy = hid;
      it.subStats = defaultSubs[roleId].map((k) => makeSub(k));
      if (opts?.with18Gems) {
        const isQiAssassin = hid === 'yue_ying';
        const trio =
          opts.customGemsByHero?.[hid] ??
          (isQiAssassin ? (['sapphire', 'onyx', 'onyx'] as [GemKind, GemKind, GemKind]) : defaultGems[roleId]);
        it.gems = trio.map((kind) => createGem(kind, 5, 5));
      } else {
        it.gems = [];
      }
      inv.push(it);
      lo[sl] = it.id;
    }
    loadouts[hid] = lo;
  }

  st.inventory = inv;
  st.heroLoadouts = loadouts;
  st.artifacts.equippedBySquad = { 1: null, 2: null, 3: null };
  return st;
}

describe('v3.5.10 Physical vs Qi Split, Multi-Unit Targeting, 18 Archetypes & 6 Spirit Gems / 3-Socket Formations', () => {
  it('Invariant 1: maintains tight 6-Role CP parity (~±12% of median) on BOTH 0-Gem and 18-Gem BiS without re-inflation', () => {
    const six = ['kael', 'vex', 'aurelia', 'lyra', 'shen_lei', 'qing_yun'];

    for (const with18Gems of [false, true]) {
      const st = buildHeroGearedState(six, { with18Gems });
      const cpMap = Object.fromEntries(six.map((id) => [id, computeHeroStats(st, id).cp]));
      const sorted = Object.values(cpMap).sort((a, b) => a - b);
      const median = (sorted[2] + sorted[3]) / 2;

      for (const id of six) {
        expect(cpMap[id], `${id} (18gems=${with18Gems}) CP=${cpMap[id]} vs med=${median}`).toBeGreaterThan(median * 0.85);
        expect(cpMap[id], `${id} (18gems=${with18Gems}) CP=${cpMap[id]} vs med=${median}`).toBeLessThan(median * 1.15);
      }
    }

    // Verify v3.5.12a balanced Tank P.DEF/M.DEF parity + Physical vs Qi DPS path separation!
    const tankState = buildHeroGearedState(['kael', 'tie_shan', 'zhen_wu', 'vex', 'mo_yan'], { with18Gems: true });
    const tieSt = computeHeroStats(tankState, 'tie_shan');
    const zhenSt = computeHeroStats(tankState, 'zhen_wu');
    const vexSt = computeHeroStats(tankState, 'vex');
    const moSt = computeHeroStats(tankState, 'mo_yan');
    expect(Math.abs(tieSt.pDef - zhenSt.pDef) / Math.max(tieSt.pDef, zhenSt.pDef)).toBeLessThan(0.15);
    expect(Math.abs(tieSt.mDef - zhenSt.mDef) / Math.max(tieSt.mDef, zhenSt.mDef)).toBeLessThan(0.15);
    expect(vexSt.pAtk).toBeGreaterThan(vexSt.mAtk * 1.1);
    expect(moSt.mAtk).toBeGreaterThan(moSt.pAtk * 1.1);
  });

  it('Invariant 2A: Physical vs Qi Boss proof — Iron Brute (high P.DEF) favors Mo Yan & Aurelia; Qi Barrier (high M.DEF) favors Vex & Long Di; Balanced stays tight', () => {
    const heroes = ['vex', 'long_di', 'mo_yan', 'aurelia'];
    const st = buildHeroGearedState(heroes, { with18Gems: true });
    const statsMap: Record<string, HeroComputedStats> = Object.fromEntries(
      heroes.map((id) => [id, computeHeroStats(st, id)]),
    );

    const testSoloBoss = (heroId: string, pDefBias: number, mDefBias: number) =>
      runBattleSimulation({
        mode: 'boss',
        title: `${heroId} vs (${pDefBias}/${mDefBias})`,
        state: st,
        heroIds: [heroId],
        heroStatsMap: { [heroId]: statsMap[heroId] },
        formationName: 'Solo',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 20, antiHeal: 0, dmgRed: 15, eva: 0, armorPen: 0, acc: 0 },
        waves: [
          {
            label: 'Boss',
            enemyName: 'Test Boss',
            hp: 500_000_000,
            atk: 100,
            pDefBias,
            mDefBias,
            isBoss: true,
          },
        ],
        unlimitedHp: true,
        barHp: 500_000_000,
        seed: 351001,
        maxDurationSec: 45,
      }).totalDamage;

    // 1) Iron Brute Boss (High P.DEF 4.2, Low M.DEF 0.2): Mo Yan & Aurelia MUST beat Vex decisively!
    const bruteVex = testSoloBoss('vex', 4.2, 0.2);
    const bruteMoYan = testSoloBoss('mo_yan', 4.2, 0.2);
    const bruteAurelia = testSoloBoss('aurelia', 4.2, 0.2);
    expect(bruteMoYan).toBeGreaterThan(bruteVex * 1.45);
    expect(bruteAurelia).toBeGreaterThan(bruteVex * 1.2);

    // 2) Qi Barrier Boss (Low P.DEF 0.2, High M.DEF 4.2): Vex & Long Di MUST beat Aurelia & Mo Yan decisively!
    const qiVex = testSoloBoss('vex', 0.2, 4.2);
    const qiLongDi = testSoloBoss('long_di', 0.2, 4.2);
    const qiAurelia = testSoloBoss('aurelia', 0.2, 4.2);
    const qiMoYan = testSoloBoss('mo_yan', 0.2, 4.2);
    expect(qiVex).toBeGreaterThan(qiAurelia * 1.4);
    expect(qiVex).toBeGreaterThan(qiMoYan * 1.25);
    expect(qiLongDi).toBeGreaterThan(qiAurelia * 1.3);

    // 3) Balanced Single Boss (P.DEF === M.DEF): Vex and Mo Yan / Aurelia compete tightly (NO 3:1 gap!)
    const balVex = testSoloBoss('vex', 1.1, 1.1);
    const balMoYan = testSoloBoss('mo_yan', 1.1, 1.1);
    const balAurelia = testSoloBoss('aurelia', 1.1, 1.1);
    expect(balMoYan / balVex).toBeGreaterThan(0.7);
    expect(balMoYan / balVex).toBeLessThan(1.45);
    expect(balAurelia / balVex).toBeGreaterThan(0.65);
    expect(balAurelia / balVex).toBeLessThan(1.4);
  });

  it('Invariant 2B: Multi-Unit Wave (4 enemies) — AoE specialists (Aurelia & Yue Ying) decisively outperform Single-Target specialists', () => {
    const heroes = ['aurelia', 'yue_ying', 'vex', 'mo_yan'];
    const st = buildHeroGearedState(heroes, { with18Gems: true });
    const statsMap: Record<string, HeroComputedStats> = Object.fromEntries(
      heroes.map((id) => [id, computeHeroStats(st, id)]),
    );

    const runMultiWave = (heroId: string, unitHp = 25_000_000_000) =>
      runBattleSimulation({
        mode: 'dungeon',
        title: `${heroId} vs 4 Mobs`,
        state: st,
        heroIds: [heroId],
        heroStatsMap: { [heroId]: statsMap[heroId] },
        formationName: 'Solo',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 15, antiHeal: 0, dmgRed: 15, eva: 0, armorPen: 0, acc: 0 },
        waves: [
          {
            label: 'Wave 4 Musuh',
            enemyName: 'Pasukan 4 Musuh',
            hp: unitHp * 4,
            atk: 100,
            units: [1, 2, 3, 4].map((n) => ({
              name: `Pengawal #${n}`,
              hp: unitHp,
              atk: 100,
              pDefBias: 1.0,
              mDefBias: 1.0,
              attackType: 'hybrid',
            })),
          },
        ],
        seed: 351002,
        maxDurationSec: 30,
      });

    // 1) High-HP 4-Enemy Wave DPS over 30s: AoE specialists (Aurelia & Yue Ying) smash ST specialists!
    const aoeAurelia = runMultiWave('aurelia').totalDamage;
    const aoeYueYing = runMultiWave('yue_ying').totalDamage;
    const stVex = runMultiWave('vex').totalDamage;
    const stMoYan = runMultiWave('mo_yan').totalDamage;

    expect(aoeAurelia).toBeGreaterThan(stVex * 1.8);
    expect(aoeAurelia).toBeGreaterThan(stMoYan * 1.6);
    expect(aoeYueYing).toBeGreaterThan(stVex * 1.6);

    // 2) Killable 4-Enemy Wave Clear Speed: AoE clears MUCH faster than ST!
    const aoeClear = runMultiWave('aurelia', 1_500_000_000);
    const stClear = runMultiWave('vex', 1_500_000_000);
    expect(aoeClear.victory).toBe(true);
    expect(aoeClear.durationSec).toBeLessThan(stClear.durationSec);
  });

  it('Invariant 2C: Anti-Phys Tank (Tie Shan) vs Anti-Qi Tank (Zhen Wu), Support Heal/Qi Battery, & Qing Yun Dual-Shred (-P.DEF & -M.DEF)', () => {
    const heroes = ['tie_shan', 'zhen_wu', 'kael', 'vex', 'mo_yan', 'lyra', 'hua_ling', 'qing_yun'];
    const st = buildHeroGearedState(heroes, {
      with18Gems: true,
      customGemsByHero: {
        tie_shan: ['jade', 'jade', 'jade'],
        zhen_wu: ['amethyst', 'amethyst', 'amethyst'],
      },
    });
    const statsMap: Record<string, HeroComputedStats> = Object.fromEntries(
      heroes.map((id) => [id, computeHeroStats(st, id)]),
    );

    // Anti-Phys vs Anti-Qi Tank proof
    const testTankTaken = (tankId: string, attackType: 'physical' | 'magic') =>
      runBattleSimulation({
        mode: 'boss',
        title: `${tankId} vs ${attackType}`,
        state: st,
        heroIds: [tankId],
        frontHeroIds: [tankId],
        heroStatsMap: { [tankId]: { ...statsMap[tankId], dmgRed: 40, blockPct: tankId === 'tie_shan' ? 40 : 25 } },
        formationName: 'Solo',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 10, acc: 100 },
        waves: [{ label: 'Boss', enemyName: 'Tester', hp: 500_000_000, atk: 200_000, attackType, isBoss: true }],
        unlimitedHp: true,
        barHp: 500_000_000,
        seed: 351003,
        maxDurationSec: 25,
      }).heroSummaries[0].damageTaken;

    // v3.6.2 Balanced Tank Triad + Adaptive Jade/Amethyst: BOTH Tie Shan and Zhen Wu survive Physical & Magic bosses cleanly!
    const tiePhys = testTankTaken('tie_shan', 'physical');
    const tieMagic = testTankTaken('tie_shan', 'magic');
    const zhenPhys = testTankTaken('zhen_wu', 'physical');
    const zhenMagic = testTankTaken('zhen_wu', 'magic');
    expect(tiePhys).toBeGreaterThan(0);
    expect(tieMagic).toBeGreaterThan(0);
    expect(zhenPhys).toBeGreaterThan(0);
    expect(zhenMagic).toBeGreaterThan(0);
    // Balanced Tanks never collapse on either damage type (within 1.5x parity!)
    expect(Math.max(tiePhys, tieMagic) / Math.min(tiePhys, tieMagic)).toBeLessThan(1.5);
    expect(Math.max(zhenPhys, zhenMagic) / Math.min(zhenPhys, zhenMagic)).toBeLessThan(1.5);

    // Qing Yun Dual-Shred (-P.DEF & -M.DEF) lifts BOTH Vex (Physical) and Mo Yan (Magic) DPS!
    const runDpsCheck = (team: string[]) => {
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
        enemyResistances: { critRes: 15, antiHeal: 0, dmgRed: 30, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Armored Boss', hp: 900_000_000, atk: 500, pDefBias: 2.2, mDefBias: 2.2, isBoss: true }],
        unlimitedHp: true,
        barHp: 900_000_000,
        seed: 351004,
        maxDurationSec: 40,
      });
    };
    const withoutShred = runDpsCheck(['vex', 'mo_yan']);
    const withQingYun = runDpsCheck(['vex', 'mo_yan', 'qing_yun']);
    const vexSolo = withoutShred.heroSummaries.find((h) => h.heroId === 'vex')!.totalDamage;
    const moSolo = withoutShred.heroSummaries.find((h) => h.heroId === 'mo_yan')!.totalDamage;
    const vexWithQy = withQingYun.heroSummaries.find((h) => h.heroId === 'vex')!.totalDamage;
    const moWithQy = withQingYun.heroSummaries.find((h) => h.heroId === 'mo_yan')!.totalDamage;
    expect(vexWithQy).toBeGreaterThan(vexSolo * 1.12);
    expect(moWithQy).toBeGreaterThan(moSolo * 1.12);

    // All 18 Heroes have 4 skills with explicit damageType & targetPattern
    expect(SKILL_KITS).toHaveLength(18);
    SKILL_KITS.forEach((kit) => {
      expect(kit.skills).toHaveLength(4);
      kit.skills.forEach((sk) => {
        expect(['physical', 'magic', 'true']).toContain(sk.damageType);
        expect(['single', 'cleave', 'aoe']).toContain(sk.targetPattern);
      });
    });
  });

  it('Invariant 3: 6 Spirit Gems, 3-Socket Tier scaling, 12 Stone Seal Formations active in battleSim, & safe Extraction/Transmutation', () => {
    expect(GEM_KINDS).toEqual(['ruby', 'sapphire', 'jade', 'onyx', 'amethyst', 'topaz']);
    GEM_KINDS.forEach((k) => {
      expect(GEM_META[k].icon).toMatch(/^\/assets\/icons\/gems\/gem_[a-z]+\.webp$/);
    });
    expect(GEM_FORMATIONS).toHaveLength(12);

    // Socket caps scale cleanly by Tier & Rarity
    expect(getItemMaxSockets('common', 5)).toBe(0);
    expect(getItemMaxSockets('epic', 2)).toBe(1);
    expect(getItemMaxSockets('epic', 5)).toBe(2);
    expect(getItemMaxSockets('mythic', 2)).toBe(1);
    expect(getItemMaxSockets('mythic', 3)).toBe(2);
    expect(getItemMaxSockets('mythic', 4)).toBe(3);
    expect(getItemMaxSockets('mythic', 5)).toBe(3);

    // Formation ONLY activates at 3/3 matching gems (2/3 returns null + live candidate hints!)
    const twoRuby = [createGem('ruby', 5), createGem('ruby', 5)];
    expect(resolveItemGemFormation(twoRuby)).toBeNull();
    const hints = getItemGemFormationHints(twoRuby);
    expect(hints.active).toBeNull();
    expect(hints.candidates.some((c) => c.formation.id === 'seal_slaughter' && c.missingKinds[0] === 'ruby')).toBe(true);

    const threeRuby = [...twoRuby, createGem('ruby', 5)];
    expect(resolveItemGemFormation(threeRuby)?.id).toBe('seal_slaughter');
    expect(resolveItemGemFormation([createGem('ruby', 5), createGem('onyx', 5), createGem('onyx', 5)])?.id).toBe('seal_executor');
    expect(resolveItemGemFormation([createGem('sapphire', 5), createGem('sapphire', 5), createGem('topaz', 5)])?.id).toBe('seal_torrent');
    expect(resolveItemGemFormation([createGem('jade', 5), createGem('jade', 5), createGem('amethyst', 5)])?.id).toBe('seal_equilibrium');
    expect(resolveItemGemFormation([createGem('amethyst', 5), createGem('amethyst', 5), createGem('topaz', 5)])?.id).toBe('seal_immortal_healer');

    // BattleSim proof: 3× Ruby (Segel Pembantai -> True DMG) beats same-stat Vex without Seal against ultra-high P.DEF Boss!
    const stSeal = buildHeroGearedState(['vex'], {
      with18Gems: true,
      customGemsByHero: { vex: ['ruby', 'ruby', 'ruby'] },
    });
    const vexWithSeal = computeHeroStats(stSeal, 'vex');
    const vexWithoutSeal: HeroComputedStats = {
      ...vexWithSeal,
      activeGemFormations: [],
      gemFormationCombat: {},
    };
    const runVexBoss = (hs: HeroComputedStats) =>
      runBattleSimulation({
        mode: 'boss',
        title: 'Seal True DMG Check',
        state: stSeal,
        heroIds: ['vex'],
        heroStatsMap: { vex: hs },
        formationName: 'Solo',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 45, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Iron Wall', hp: 500_000_000, atk: 100, pDefBias: 5.0, mDefBias: 0.5, isBoss: true }],
        unlimitedHp: true,
        barHp: 500_000_000,
        seed: 351005,
        maxDurationSec: 30,
      }).totalDamage;
    expect(vexWithSeal.gemFormationCombat?.trueDmgAdaptivePct).toBeGreaterThan(0);
    expect(runVexBoss(vexWithSeal)).toBeGreaterThan(runVexBoss(vexWithoutSeal) * 1.15);

    // Extraction (1x & 10x Gold + Abyss Coins) & Transmutation (3->1) keep strict non-negative balances!
    const econState = createInitialState();
    econState.gold = 25_000;
    econState.abyssCoins = 300;
    econState.gems = [createGem('ruby', 3), createGem('ruby', 3), createGem('ruby', 3), createGem('ruby', 3)];

    const extGold = extractSpiritGemsPure(econState, 10, 'amethyst', 'gold', createSeededRng(101));
    expect(extGold.ok).toBe(true);
    if (!extGold.ok) return;
    expect(extGold.gemsGained).toHaveLength(10);
    expect(extGold.highestTier).toBeGreaterThanOrEqual(3); // 10x Gold guarantees T3+
    expect(extGold.state.gold).toBe(25_000 - 10_800);
    expect(extGold.state.gold).toBeGreaterThanOrEqual(0);

    const extAbyss = extractSpiritGemsPure(extGold.state, 10, 'topaz', 'abyssCoins', createSeededRng(202));
    expect(extAbyss.ok).toBe(true);
    if (!extAbyss.ok) return;
    expect(extAbyss.highestTier).toBe(3); // v3.6 aligned: Workshop Extraction strictly T1-T3 (10x guarantees T3)
    expect(extAbyss.gemsGained.every((g) => g.tier >= 1 && g.tier <= 3)).toBe(true);
    expect(extAbyss.state.abyssCoins).toBe(300 - 225);

    const tooPoor = extractSpiritGemsPure({ ...econState, gold: 500 }, 1, 'all', 'gold');
    expect(tooPoor.ok).toBe(false);

    const tmx = transmuteSpiritGemsPure(econState, 3, 'ruby', 'amethyst', 1, createSeededRng(303));
    expect(tmx.ok).toBe(true);
    if (!tmx.ok) return;
    expect(tmx.consumedCount).toBe(3);
    expect(tmx.gemsCreated).toHaveLength(1);
    expect(tmx.gemsCreated[0].kind).toBe('amethyst');
    expect(tmx.gemsCreated[0].tier).toBe(3);
    expect(tmx.state.gems.filter((g) => g.kind === 'ruby' && g.tier === 3)).toHaveLength(1);
    expect(tmx.state.gold).toBeGreaterThanOrEqual(0);

    const badSameColor = transmuteSpiritGemsPure(econState, 3, 'ruby', 'ruby', 1);
    expect(badSameColor.ok).toBe(false);
  });
});
