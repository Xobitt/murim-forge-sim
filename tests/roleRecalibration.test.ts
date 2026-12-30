import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  BLUEPRINT_MAP,
  COMBAT_EFFECTIVE_CAPS,
  DUNGEON_MAP,
  HEROES,
  MAX_DUPLICATE_SUBSTATS_PER_ITEM,
  SETS,
  SLOT_SUBSTAT_KEYS,
  SUBSTAT_GRADE_META,
  SUBSTAT_POOL,
  SUBSTAT_POOL_MAP,
  WEAPON_CLASS_ORDER,
  WEAPON_CLASS_SUBSTAT_KEYS,
  autoEquipHeroPure,
  buildExpedition,
  calcWorldBossDamage,
  canHeroEquipItem,
  computeDefMitigation,
  computeHeroStats,
  createCraftedItem,
  createGem,
  createInitialState,
  createInitialWorldBoss,
  evaluateSquadFormation,
  findWeaponBlueprintForSetAndClass,
  generateArenaOpponentsPure,
  getEnemyResistances,
  getGemEffectiveStats,
  getHeroRequiredWeaponClass,
  getItemEffectiveStats,
  getItemPowerScore,
  getSubStatTierMultiplier,
  resolveExpedition,
  rollGachaSubStatsPure,
  rollSubStats,
  runBattleSimulation,
  runPvpBattleSimulation,
  sanitizeItem,
} from '../src/core/engine';
import type { GameState, HeroComputedStats, SlotId, SubStat, SubStatGrade } from '../src/core/types';

function equipFullSetForHero(
  state: GameState,
  heroId: string,
  setPrefix: 'iw' | 'ca' | 'ps',
  enhanceLv: number,
  stars: number,
  gemTier = 5,
  gemStars = 5,
) {
  const reqWc = getHeroRequiredWeaponClass(heroId);
  const setId = setPrefix === 'iw' ? 'ironwolf' : setPrefix === 'ca' ? 'crimsonasura' : 'primordial';
  const weaponBp = findWeaponBlueprintForSetAndClass(setId, reqWc)!;
  const slots: { slot: SlotId; bpId: string }[] = [
    { slot: 'weapon', bpId: weaponBp.id },
    { slot: 'helm', bpId: `${setPrefix}_helm` },
    { slot: 'armor', bpId: `${setPrefix}_armor` },
    { slot: 'boots', bpId: `${setPrefix}_boots` },
    { slot: 'ring', bpId: `${setPrefix}_ring` },
    { slot: 'amulet', bpId: `${setPrefix}_amulet` },
  ];

  const loadout: Partial<Record<SlotId, string>> = {};
  slots.forEach(({ slot, bpId }) => {
    const bp = BLUEPRINT_MAP[bpId];
    const item = createCraftedItem(bp, 98, 5, 'mythic');
    item.enhanceLevel = enhanceLv;
    item.stars = stars;
    item.equippedBy = heroId;
    const roleGems: Record<string, ['jade' | 'ruby' | 'sapphire' | 'onyx', 'jade' | 'ruby' | 'sapphire' | 'onyx']> = {
      kael: ['jade', 'jade'],
      vex: ['ruby', 'onyx'],
      aurelia: ['sapphire', 'ruby'],
      lyra: ['sapphire', 'jade'],
      shen_lei: ['ruby', 'onyx'],
      qing_yun: ['sapphire', 'onyx'],
    };
    const [g1, g2] = roleGems[heroId] ?? ['ruby', 'onyx'];
    item.gems = [createGem(g1, gemTier, gemStars), createGem(g2, gemTier, gemStars)];
    state.inventory.push(item);
    loadout[slot] = item.id;
  });
  state.heroLoadouts[heroId] = loadout;
}

describe('v3.5.6: 5-Attribute VIT System, Raw-vs-Counter Combat Caps, Recalibrated Sub-Stats & Gems, 6 Weapon Classes & Role Identity', () => {
  it('enforces 5 attributes (VIT), removes Tank AGI bloat, normalizes Role CP, preserves Raw Stats & enforces Raw-vs-Counter caps in battleSim', () => {
    const state = createInitialState();
    HEROES.forEach((h) => {
      state.heroAwakening[h.id] = { stars: 5, shards: 0 };
      state.heroMeridians[h.id] = 30;
      state.heroPillsConsumed[h.id] = { blade_pill: 30, dragon_blood_pill: 30, jade_armor_pill: 30 };
    });

    // Verify all 6 Boots have 0 universal AGI bloat & all 6 Shieldblades are pure Tank VIT/DEF/HP/Block/DmgRed
    BLUEPRINTS.filter((b) => b.slot === 'boots').forEach((b) => {
      expect(b.baseStats.agi ?? 0).toBe(0);
    });
    BLUEPRINTS.filter((b) => b.weaponClass === 'shieldblade').forEach((b) => {
      expect(b.baseStats.vit ?? 0).toBeGreaterThan(0);
      expect(b.baseStats.blockPct ?? 0).toBeGreaterThan(0);
      expect(b.baseStats.critDmg ?? 0).toBe(0);
    });

    // Verify NO universal set bonus grants lifestealPct & Primordial Sovereign no longer gives free Healing+/CritDMG/DmgRed
    SETS.forEach((setDef) => {
      setDef.bonuses.forEach((b) => {
        expect(b.lifestealPct ?? 0).toBe(0);
      });
    });
    const psSet = SETS.find((s) => s.id === 'primordial')!;
    psSet.bonuses.forEach((b) => {
      expect(b.healingPowerPct ?? 0).toBe(0);
      expect(b.critDmgPct ?? 0).toBe(0);
      expect(b.dmgRedPct ?? 0).toBe(0);
    });

    const testedHeroes = ['kael', 'vex', 'aurelia', 'lyra', 'shen_lei', 'qing_yun'];
    testedHeroes.forEach((hid) => equipFullSetForHero(state, hid, 'ps', 90, 5, 5, 5));

    // Hero sheet preserves uncapped Raw Stats (no dead MAX flags!) and stays in healthy realistic bands
    testedHeroes.forEach((hid) => {
      const st = computeHeroStats(state, hid);
      expect(st.cappedFlags).toBeUndefined();
      expect(st.vit).toBeGreaterThan(0);
      expect(st.critDmg).toBeGreaterThanOrEqual(150);
      expect(st.critDmg).toBeLessThan(800);
      expect(st.lifesteal).toBeLessThanOrEqual(90);
    });

    // Tank (Kael): high VIT, low AGI (no 24k AGI bloat!), >2x DEF/HP vs DPS, and Role-Normalized CP comparable to DPS!
    const kaelSt = computeHeroStats(state, 'kael');
    const vexSt = computeHeroStats(state, 'vex');
    const aureliaSt = computeHeroStats(state, 'aurelia');
    expect(kaelSt.vit).toBeGreaterThan(kaelSt.agi * 3);
    expect(kaelSt.agi).toBeLessThan(2500);
    expect(kaelSt.def).toBeGreaterThan(vexSt.def * 2.0);
    expect(kaelSt.hp).toBeGreaterThan(vexSt.hp * 2.0);
    expect(kaelSt.def).toBeGreaterThan(aureliaSt.def * 1.8);
    expect(kaelSt.cp).toBeLessThan(vexSt.cp * 1.5);
    expect(kaelSt.cp).toBeGreaterThan(vexSt.cp * 0.65);

    // Direct battleSim proof: Overstacking CRIT 140% vs 40% Enemy Anti-Crit beats CRIT 100% on the exact same seed!
    const form = evaluateSquadFormation(['vex']);
    const runCritTest = (rawCrit: number) =>
      runBattleSimulation({
        mode: 'boss',
        title: `Crit ${rawCrit}`,
        state,
        heroIds: ['vex'],
        heroStatsMap: { vex: { ...vexSt, crit: rawCrit, critDmg: 300 } },
        formationName: form.name,
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 40, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'AntiCrit Dummy', hp: 1_000_000_000, atk: 1, isBoss: true }],
        unlimitedHp: true,
        barHp: 1_000_000_000,
        seed: 777123,
        maxDurationSec: 40,
      }).totalDamage;

    expect(runCritTest(140)).toBeGreaterThan(runCritTest(100) * 1.15);

    // Direct battleSim proof: Tank with Raw dmgRed 140% still obeys COMBAT_EFFECTIVE_CAPS.dmgRed (75%) and takes >0 damage!
    const tankDmgTest = runBattleSimulation({
      mode: 'boss',
      title: 'Tank Effective Cap Check',
      state,
      heroIds: ['kael'],
      heroStatsMap: { kael: { ...kaelSt, dmgRed: 140, blockPct: 0, eva: 0, def: 100 } },
      formationName: evaluateSquadFormation(['kael']).name,
      formationHpPct: 0,
      formationAtkPct: 0,
      formationCritDmgPct: 0,
      formationDmgRedPct: 0,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0, armorPen: 20, acc: 100 },
      waves: [{ label: 'Boss', enemyName: 'Heavy Hitter', hp: 10_000_000, atk: 2000, isBoss: true }],
      unlimitedHp: true,
      barHp: 5_000_000,
      seed: 1234,
      maxDurationSec: 12,
    });
    expect(COMBAT_EFFECTIVE_CAPS.dmgRed).toBe(75);
    expect(tankDmgTest.heroSummaries[0].damageTaken).toBeGreaterThan(500);

    // Sub-Stat Gacha + Spirit Gem v3.5.6 recalibration check: NO +90 ★5 inflation on sub-stats & % Spirit Gems!
    expect(SUBSTAT_POOL.some((s) => s.key === 'vitPct')).toBe(true);
    expect(SUBSTAT_POOL.some((s) => s.key === 'blockPct')).toBe(true);

    const legacyInflated = sanitizeItem({
      ...createCraftedItem(BLUEPRINT_MAP.ps_armor, 95, 5, 'mythic'),
      enhanceLevel: 90,
      stars: 5,
      subStats: [
        { key: 'critDmg', label: 'Crit DMG', value: 140, suffix: '%', grade: 'SSS', locked: true },
        { key: 'vitPct', label: 'VIT', value: 16, suffix: '%', grade: 'SSS', locked: false },
      ],
    });
    expect(legacyInflated.subStats[0].value).toBeLessThanOrEqual(28);
    expect(legacyInflated.subStats[0].locked).toBe(true);
    expect(legacyInflated.subStats[0].grade).toBe('SSS');
    const effItem = getItemEffectiveStats({ ...legacyInflated, gems: [] });
    const expectedVitPctSum = legacyInflated.subStats
      .filter((s) => s.key === 'vitPct')
      .reduce((sum, s) => sum + s.value, 0);
    expect(effItem.vitPct).toBe(expectedVitPctSum); // Exact 1.0x sub-stat sum (NO +90 ★5 multiplier!)

    const jadeT5 = getGemEffectiveStats('jade', 5, 0);
    expect(jadeT5.vitPct).toBeUndefined();
    expect(jadeT5.hpPct).toBe(10);
    expect(jadeT5.defPct).toBe(11);
    expect(jadeT5.blockPct).toBe(5);
    const amethystT5 = getGemEffectiveStats('amethyst', 5, 0);
    expect(amethystT5.spiPct).toBeUndefined();
    expect(amethystT5.defPct).toBe(11);
    expect(amethystT5.healingPowerPct).toBe(12);
    expect(amethystT5.healingReceivedPct).toBe(6);
    const rubyT5 = getGemEffectiveStats('ruby', 5, 0);
    expect(rubyT5.strPct).toBeUndefined();
    expect(rubyT5.atkPct).toBe(13);
    expect(rubyT5.critDmg).toBe(8);
  });

  it('v3.5.7: fixes Mythic shieldblade VIT, allows max 2x duplicate sub-stats with Role-aware Weapon/Ring pools, proves HealRecv/HPRegen, normalizes 6-Role CP, and calibrates all 5 combat modes', () => {
    // 1. Bug VIT fix: ps_shieldblade Mythic q=100 gets full baseStats.vit (~727, not slashed 489!) & sanitizeItem restores legacy slashed items
    const freshShield = createCraftedItem(BLUEPRINT_MAP.ps_shieldblade, 100, 5, 'mythic');
    expect(freshShield.baseStats.vit).toBeGreaterThanOrEqual(700);
    const legacySlashed = sanitizeItem({
      ...freshShield,
      baseStats: { ...freshShield.baseStats, vit: 489 },
    });
    expect(legacySlashed.baseStats.vit).toBeGreaterThanOrEqual(700);

    // 2. Role-aware Weapon & Slot-Identity pools + Max 2x Duplicate Sub-Stat rule
    expect(MAX_DUPLICATE_SUBSTATS_PER_ITEM).toBe(2);
    expect(SLOT_SUBSTAT_KEYS.armor).toContain('vitPct');
    expect(SLOT_SUBSTAT_KEYS.armor).toContain('defPct');
    expect(SLOT_SUBSTAT_KEYS.armor).toContain('healingReceivedPct');
    expect(SLOT_SUBSTAT_KEYS.armor).toContain('hpRegenPct');
    expect(SLOT_SUBSTAT_KEYS.ring).toContain('atkPct');
    expect(SLOT_SUBSTAT_KEYS.ring).toContain('qiGainPct');

    const sbPool = new Set(WEAPON_CLASS_SUBSTAT_KEYS.shieldblade);
    for (let trial = 0; trial < 25; trial++) {
      const lines = rollSubStats(5, 'mythic', 'weapon', Math.random, 'shieldblade');
      const counts = new Map<string, number>();
      lines.forEach((l) => {
        expect(sbPool.has(l.key)).toBe(true);
        counts.set(l.key, (counts.get(l.key) ?? 0) + 1);
      });
      counts.forEach((cnt) => expect(cnt).toBeLessThanOrEqual(2));
    }

    // Locking 2 identical lines forbids rolling a 3rd copy in rollGachaSubStatsPure!
    const twoVitLocked: typeof freshShield = {
      ...freshShield,
      subStats: [
        { key: 'vitPct', label: 'VIT', value: 16, suffix: '%', grade: 'SSS', locked: true },
        { key: 'vitPct', label: 'VIT', value: 15, suffix: '%', grade: 'SSS', locked: true },
        { key: 'defPct', label: 'DEF', value: 12, suffix: '%', grade: 'SS', locked: false },
        { key: 'dmgRed', label: 'Reduksi DMG', value: 10, suffix: '%', grade: 'SS', locked: false },
      ],
    };
    for (let trial = 0; trial < 30; trial++) {
      const rolled = rollGachaSubStatsPure(twoVitLocked, [0, 1]);
      expect(rolled.filter((s) => s.key === 'vitPct').length).toBe(2);
    }

    // 3. Role-aware Auto-Equip picks Tank Ring over DPS Ring for Kael!
    const aeState = createInitialState();
    const dpsRing = createCraftedItem(BLUEPRINT_MAP.ps_ring, 95, 5, 'mythic');
    dpsRing.subStats = [
      { key: 'atkPct', label: 'ATK', value: 16, suffix: '%', grade: 'SSS' },
      { key: 'crit', label: 'CRIT', value: 14, suffix: '%', grade: 'SSS' },
      { key: 'critDmg', label: 'Crit DMG', value: 28, suffix: '%', grade: 'SSS' },
      { key: 'lifesteal', label: 'Lifesteal', value: 6, suffix: '%', grade: 'SSS' },
    ];
    const tankRing = createCraftedItem(BLUEPRINT_MAP.ps_ring, 95, 5, 'mythic');
    tankRing.subStats = [
      { key: 'vitPct', label: 'VIT', value: 16, suffix: '%', grade: 'SSS' },
      { key: 'defPct', label: 'DEF', value: 16, suffix: '%', grade: 'SSS' },
      { key: 'dmgRed', label: 'Reduksi DMG', value: 14, suffix: '%', grade: 'SSS' },
      { key: 'healingReceivedPct', label: 'Pemulihan Diterima', value: 18, suffix: '%', grade: 'SSS' },
    ];
    aeState.inventory = [dpsRing, tankRing];
    const equippedKael = autoEquipHeroPure(aeState, 'kael');
    expect(equippedKael.heroLoadouts.kael?.ring).toBe(tankRing.id);

    // 4. Healing Received% & HP Regen%/s provably work in battleSim.ts
    const sustainState = createInitialState();
    const baseKael = computeHeroStats(sustainState, 'kael');
    const baseLyra = computeHeroStats(sustainState, 'lyra');
    const runHealSim = (healRecv: number, hpRegen: number) =>
      runBattleSimulation({
        mode: 'boss',
        title: 'Sustain Test',
        state: sustainState,
        heroIds: ['kael', 'lyra'],
        heroStatsMap: {
          kael: { ...baseKael, hp: 100_000, def: 1000, lifesteal: 0, healingReceivedPct: healRecv, hpRegenPct: hpRegen },
          lyra: { ...baseLyra, hp: 80_000, def: 800, lifesteal: 0, healingPowerPct: 40, healingReceivedPct: 0, hpRegenPct: 0 },
        },
        formationName: 'Seimbang',
        formationHpPct: 0,
        formationAtkPct: 0,
        formationCritDmgPct: 0,
        formationDmgRedPct: 0,
        formationAntiHealResistPct: 0,
        formationDmgTakenPenaltyPct: 0,
        matchupMult: 1,
        enemyResistances: { critRes: 0, antiHeal: 20, dmgRed: 0, eva: 0, armorPen: 0, acc: 0 },
        waves: [{ label: 'Boss', enemyName: 'Puncher', hp: 50_000_000, atk: 78_000, isBoss: true }],
        unlimitedHp: true,
        barHp: 50_000_000,
        seed: 9991,
        maxDurationSec: 20,
      });
    const lowSustain = runHealSim(0, 0);
    const highHealRecv = runHealSim(70, 0);
    const withRegen = runHealSim(0, 4.0);
    const lyraHealLow = lowSustain.heroSummaries.find((h) => h.heroId === 'lyra')!.totalHeal;
    const lyraHealHigh = highHealRecv.heroSummaries.find((h) => h.heroId === 'lyra')!.totalHeal;
    const kaelRegenLow = lowSustain.heroSummaries.find((h) => h.heroId === 'kael')!.totalHeal;
    const kaelRegenHigh = withRegen.heroSummaries.find((h) => h.heroId === 'kael')!.totalHeal;
    expect(lyraHealHigh).toBeGreaterThan(lyraHealLow * 1.15);
    expect(kaelRegenLow).toBe(0);
    expect(kaelRegenHigh).toBeGreaterThan(15_000);

    // 5. 6-Role Normalized CP Balance (0.82x..1.18x median on BOTH 0-Gem & 12-Gem BiS) + Full-SSS > Random B-S
    const mkSub = (key: SubStat['key'], grade: SubStatGrade): SubStat => {
      const def = SUBSTAT_POOL_MAP[key];
      const raw = def.max * getSubStatTierMultiplier(5) * SUBSTAT_GRADE_META[grade].mult;
      return {
        key,
        label: def.label,
        value: key === 'hpRegenPct' ? Math.round(raw * 10) / 10 : Math.max(1, Math.round(raw)),
        suffix: def.suffix,
        grade,
      };
    };
    const cpState = createInitialState();
    HEROES.forEach((h) => {
      cpState.heroAwakening[h.id] = { stars: 10, shards: 0 };
      cpState.heroMeridians[h.id] = 30;
      cpState.heroSkillLevels[h.id] = [10, 10, 10];
    });
    cpState.artifacts.equippedBySquad = { 1: null, 2: null, 3: null };
    const sixHeroes = ['kael', 'vex', 'aurelia', 'lyra', 'shen_lei', 'qing_yun'] as const;
    const roleIdealKey: Record<string, SubStat['key'][]> = {
      kael: ['vitPct', 'defPct', 'hpPct', 'healingReceivedPct'],
      vex: ['agiPct', 'atkPct', 'crit', 'critDmg'],
      aurelia: ['intPct', 'atkPct', 'skillDmgPct', 'critDmg'],
      lyra: ['spiPct', 'hpPct', 'healingPowerPct', 'qiGainPct'],
      shen_lei: ['strPct', 'atkPct', 'hpPct', 'lifesteal'],
      qing_yun: ['intPct', 'effectAccPct', 'spd', 'qiGainPct'],
    };
    const measureSpread = (gemTier: number, grade: SubStatGrade) => {
      cpState.inventory = [];
      sixHeroes.forEach((hid) => {
        equipFullSetForHero(cpState, hid, 'ps', 90, 5, gemTier, gemTier > 0 ? 5 : 0);
        cpState.inventory
          .filter((i) => i.equippedBy === hid)
          .forEach((it) => {
            it.subStats = roleIdealKey[hid].map((k) => mkSub(k, grade));
            if (gemTier === 0) it.gems = [];
          });
      });
      return Object.fromEntries(sixHeroes.map((hid) => [hid, computeHeroStats(cpState, hid).cp]));
    };

    const cp0Gem = measureSpread(0, 'SSS');
    const cp12Gem = measureSpread(5, 'SSS');
    const cp12RandomB = measureSpread(5, 'B');
    for (const map of [cp0Gem, cp12Gem]) {
      const vals = Object.values(map).sort((a, b) => a - b);
      const median = (vals[2] + vals[3]) / 2;
      sixHeroes.forEach((hid) => {
        expect(map[hid], `${hid} CP ${map[hid]} vs median ${median}`).toBeGreaterThan(median * 0.8);
        expect(map[hid], `${hid} CP ${map[hid]} vs median ${median}`).toBeLessThan(median * 1.2);
      });
    }
    sixHeroes.forEach((hid) => {
      expect(cp12Gem[hid]).toBeGreaterThan(cp12RandomB[hid]);
    });

    // 6. Calibrated 5 Modes: World Boss Tian Mo deals real damage (>100k, not 55!), Dungeon T5 Hell & Arena Emperor >= 5s (no 0.5s one-shot!)
    const endState = cpState;
    const endSquad = ['kael', 'vex', 'aurelia', 'lyra'];
    measureSpread(5, 'SSS');
    const rosterCp = HEROES.reduce((s, h) => s + computeHeroStats(endState, h.id).cp, 0);
    endState.worldBoss = createInitialWorldBoss(1, rosterCp);
    const wbRes = calcWorldBossDamage(endState, endSquad, () => 0.45);
    const wbTaken = wbRes.battleReport.heroSummaries.reduce((s, h) => s + h.damageTaken, 0);
    expect(wbTaken).toBeGreaterThan(100_000);

    // Dungeon T5 Hell lasts > 3s (not 0.5s instant wipe!)
    endState.dungeonClears = { sovereign_void: { normal: 5, hard: 5, nightmare: 5 } };
    const t5HellExp = resolveExpedition(
      endState,
      buildExpedition(endState, DUNGEON_MAP.sovereign_void.id, endSquad, false, 1, 'hell'),
    );
    expect(t5HellExp.battleReport!.durationSec).toBeGreaterThanOrEqual(4);

    // Arena Emperor 4v4 lasts >= 8s (no 1.5s one-shot!)
    const endMap = Object.fromEntries(endSquad.map((id) => [id, computeHeroStats(endState, id)]));
    const endSkills = Object.fromEntries(endSquad.map((id) => [id, endState.heroSkillLevels[id]]));
    const endCp = endSquad.reduce((s, id) => s + endMap[id].cp, 0);
    const empOpp = generateArenaOpponentsPure(2300, endCp, 9)[1];
    const f1 = evaluateSquadFormation(endSquad);
    const f2 = evaluateSquadFormation(empOpp.heroIds);
    const empPvp = runPvpBattleSimulation({
      title: 'Emperor Test',
      attacker: {
        name: 'Player',
        heroIds: endSquad,
        heroStatsMap: endMap,
        skillLevels: endSkills,
        formationName: f1.name,
        formationHpPct: f1.hpPct,
        formationAtkPct: f1.atkPct,
        formationCritDmgPct: f1.critDmgPct,
        formationDmgRedPct: f1.dmgRedPct,
        formationAntiHealResistPct: f1.antiHealResistPct,
        formationDmgTakenPenaltyPct: f1.dmgTakenPenaltyPct,
        artifactId: 'furnace_dragon',
        artifactLevel: 10,
      },
      defender: {
        name: empOpp.sectName,
        heroIds: empOpp.heroIds,
        heroStatsMap: empOpp.heroStatsMap,
        skillLevels: empOpp.skillLevels,
        formationName: f2.name,
        formationHpPct: f2.hpPct,
        formationAtkPct: f2.atkPct,
        formationCritDmgPct: f2.critDmgPct,
        formationDmgRedPct: f2.dmgRedPct,
        formationAntiHealResistPct: f2.antiHealResistPct,
        formationDmgTakenPenaltyPct: f2.dmgTakenPenaltyPct,
        artifactId: empOpp.artifactId,
        artifactLevel: 6,
      },
      seed: 7070,
    });
    expect(empPvp.durationSec).toBeGreaterThanOrEqual(8);
  });

  it('proves 6-Role Combat Identity in 60s battleSim: Assassin & Mage out-DPS Tank, Tank mitigates far more, Healer heals significantly', () => {
    const state = createInitialState();
    const squad = ['kael', 'vex', 'aurelia', 'lyra']; // Tank, Assassin, Breaker/Mage, Support/Healer
    squad.forEach((hid) => {
      state.heroAwakening[hid] = { stars: 3, shards: 0 };
      state.heroSkillLevels[hid] = [5, 5, 5];
      equipFullSetForHero(state, hid, 'ca', 25, 1, 3, 0);
    });

    const statsMap: Record<string, HeroComputedStats> = {};
    squad.forEach((hid) => {
      statsMap[hid] = computeHeroStats(state, hid);
    });
    const form = evaluateSquadFormation(squad);

    const report = runBattleSimulation({
      mode: 'boss',
      title: 'Role Identity 60s Boss Test',
      state,
      heroIds: squad,
      heroStatsMap: statsMap,
      formationName: form.name,
      formationHpPct: form.hpPct,
      formationAtkPct: form.atkPct,
      formationCritDmgPct: form.critDmgPct,
      formationDmgRedPct: form.dmgRedPct,
      formationAntiHealResistPct: form.antiHealResistPct,
      formationDmgTakenPenaltyPct: form.dmgTakenPenaltyPct,
      matchupMult: 1.0,
      enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: 1 }),
      waves: [{ label: 'World Boss', enemyName: 'Tian Mo', hp: 180_000, atk: 1800, isBoss: true }],
      unlimitedHp: true,
      barHp: 180_000,
      seed: 20260501,
      maxDurationSec: 60,
    });

    const byId = Object.fromEntries(report.heroSummaries.map((h) => [h.heroId, h]));

    // 1. Assassin (Vex) and Mage/Breaker (Aurelia) MUST significantly out-DPS Tank (Kael) & Healer (Lyra)!
    expect(byId.vex.totalDamage).toBeGreaterThan(byId.kael.totalDamage * 1.8);
    expect(byId.aurelia.totalDamage).toBeGreaterThan(byId.kael.totalDamage * 1.8);
    expect(byId.kael.totalDamage).toBeLessThan(byId.vex.totalDamage);
    expect(byId.lyra.totalDamage).toBeLessThan(byId.vex.totalDamage);

    // 2. Healer (Lyra) produces substantial healingDone (Healing Power% + Overheal Shield!)
    expect(byId.lyra.totalHeal).toBeGreaterThan(10_000);
    expect(report.survived).toBe(true);

    // 3. RPG DEF Mitigation curve proves Tank cuts Boss damage drastically compared to squishy Mage (K = BossATK * 1.4)
    const tankMit = computeDefMitigation(statsMap.kael.def, 2520, 0);
    const mageMit = computeDefMitigation(statsMap.aurelia.def, 2520, 0);
    expect(tankMit).toBeGreaterThan(mageMit + 0.18);

    // 4. Removing Healer (Lyra) under Boss AoE pressure reduces team survivability / remaining durability
    const noHealerSquad = ['kael', 'vex', 'aurelia', 'yue_ying'];
    state.heroAwakening.yue_ying = { stars: 3, shards: 0 };
    state.heroSkillLevels.yue_ying = [5, 5, 5];
    equipFullSetForHero(state, 'yue_ying', 'ca', 25, 1, 3, 0);
    const noHealStats: Record<string, HeroComputedStats> = {};
    noHealerSquad.forEach((hid) => {
      noHealStats[hid] = computeHeroStats(state, hid);
    });
    const noHealForm = evaluateSquadFormation(noHealerSquad);

    const heavyBossAtk = 2600;
    const withHealerReport = runBattleSimulation({
      mode: 'boss',
      title: 'Heavy Boss With Healer',
      state,
      heroIds: squad,
      heroStatsMap: statsMap,
      formationName: form.name,
      formationHpPct: form.hpPct,
      formationAtkPct: form.atkPct,
      formationCritDmgPct: form.critDmgPct,
      formationDmgRedPct: form.dmgRedPct,
      formationAntiHealResistPct: form.antiHealResistPct,
      formationDmgTakenPenaltyPct: form.dmgTakenPenaltyPct,
      matchupMult: 1.0,
      enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: 1 }),
      waves: [{ label: 'Heavy Boss', enemyName: 'Tian Mo', hp: 500_000, atk: heavyBossAtk, isBoss: true }],
      unlimitedHp: true,
      barHp: 500_000,
      seed: 998877,
      maxDurationSec: 60,
    });
    const withoutHealerReport = runBattleSimulation({
      mode: 'boss',
      title: 'Heavy Boss Without Healer',
      state,
      heroIds: noHealerSquad,
      heroStatsMap: noHealStats,
      formationName: noHealForm.name,
      formationHpPct: noHealForm.hpPct,
      formationAtkPct: noHealForm.atkPct,
      formationCritDmgPct: noHealForm.critDmgPct,
      formationDmgRedPct: noHealForm.dmgRedPct,
      formationAntiHealResistPct: noHealForm.antiHealResistPct,
      formationDmgTakenPenaltyPct: noHealForm.dmgTakenPenaltyPct,
      matchupMult: 1.0,
      enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: 1 }),
      waves: [{ label: 'Heavy Boss', enemyName: 'Tian Mo', hp: 500_000, atk: heavyBossAtk, isBoss: true }],
      unlimitedHp: true,
      barHp: 500_000,
      seed: 998877,
      maxDurationSec: 60,
    });
    // With Healer survives longer or keeps more Heroes alive than without Healer!
    const aliveWith = withHealerReport.heroSummaries.filter((h) => h.survived).length;
    const aliveWithout = withoutHealerReport.heroSummaries.filter((h) => h.survived).length;
    expect(withHealerReport.durationSec >= withoutHealerReport.durationSec || aliveWith > aliveWithout).toBe(true);
  });

  it('defines all 6 Role-Bound Weapon Classes across T1–T5 and blocks cross-class weapon equipping', () => {
    // Every Set (T1–T5) has all 6 weapon classes with valid .webp icons
    SETS.forEach((s) => {
      WEAPON_CLASS_ORDER.forEach((wc) => {
        const bp = findWeaponBlueprintForSetAndClass(s.id, wc);
        expect(bp, `Missing ${wc} in set ${s.id}`).toBeDefined();
        expect(bp!.icon.endsWith('.webp')).toBe(true);
      });
    });

    // Full 6x6 matrix: EVERY Role accepts ONLY its own 1 weaponClass and rejects the other 5!
    const roleHeroPairs = [
      { heroId: 'kael', expected: 'shieldblade' },
      { heroId: 'vex', expected: 'twin_daggers' },
      { heroId: 'aurelia', expected: 'spirit_staff' },
      { heroId: 'lyra', expected: 'jade_fan' },
      { heroId: 'shen_lei', expected: 'dragon_glaive' },
      { heroId: 'qing_yun', expected: 'seal_flute' },
    ] as const;

    const allSixT5Weapons = WEAPON_CLASS_ORDER.map((wc) => {
      const bp = findWeaponBlueprintForSetAndClass('primordial', wc)!;
      const it = createCraftedItem(bp, 95, 5, 'mythic');
      it.enhanceLevel = wc === 'dragon_glaive' ? 90 : 15; // Make wrong weapon higher CP to prove Auto-Equip still rejects it!
      return it;
    });

    roleHeroPairs.forEach(({ heroId, expected }) => {
      allSixT5Weapons.forEach((wpn) => {
        expect(canHeroEquipItem(heroId, wpn)).toBe(wpn.weaponClass === expected);
      });

      // Verify autoEquipHeroPure strictly equips ONLY the Hero's Role weaponClass even when another class has higher CP (+90)!
      const st = createInitialState();
      st.inventory = allSixT5Weapons.map((w) => ({ ...w, id: `${heroId}_${w.weaponClass}`, equippedBy: null }));
      st.heroLoadouts = { ...st.heroLoadouts, [heroId]: {} };
      const afterAuto = autoEquipHeroPure(st, heroId);
      const eqId = afterAuto.heroLoadouts[heroId]?.weapon;
      const eqItem = afterAuto.inventory.find((i) => i.id === eqId);
      expect(eqItem?.weaponClass).toBe(expected);
    });

    // Armor/Accessories remain cross-role compatible!
    const armor = createCraftedItem(BLUEPRINT_MAP.ps_armor, 95, 5, 'mythic');
    expect(canHeroEquipItem('kael', armor)).toBe(true);
    expect(canHeroEquipItem('vex', armor)).toBe(true);
    expect(canHeroEquipItem('lyra', armor)).toBe(true);

    // All 55 blueprints (5 sets × 11 items: 1 Tier = 1 Set) exist and are valid
    expect(BLUEPRINTS.length).toBe(55);
  });
});
