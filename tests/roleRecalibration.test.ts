import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  BLUEPRINT_MAP,
  COMBAT_EFFECTIVE_CAPS,
  HEROES,
  SETS,
  SUBSTAT_POOL,
  WEAPON_CLASS_ORDER,
  autoEquipHeroPure,
  canHeroEquipItem,
  computeDefMitigation,
  computeHeroStats,
  createCraftedItem,
  createGem,
  createInitialState,
  evaluateSquadFormation,
  findWeaponBlueprintForSetAndClass,
  getEnemyResistances,
  getGemEffectiveStats,
  getHeroRequiredWeaponClass,
  getItemEffectiveStats,
  getItemPowerScore,
  runBattleSimulation,
  sanitizeItem,
} from '../src/core/engine';
import type { GameState, HeroComputedStats, SlotId } from '../src/core/types';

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
    expect(effItem.vitPct).toBe(16); // Exact 1.0x sub-stat (NO +90 ★5 multiplier!)

    const jadeT5 = getGemEffectiveStats('jade', 5, 0);
    expect(jadeT5.vitPct).toBeGreaterThanOrEqual(10);
    expect(jadeT5.defPct).toBeGreaterThanOrEqual(10);
    expect(jadeT5.blockPct).toBeGreaterThanOrEqual(4);
    const rubyT5 = getGemEffectiveStats('ruby', 5, 0);
    expect(rubyT5.strPct).toBeGreaterThanOrEqual(10);
    expect(rubyT5.atkPct).toBeGreaterThanOrEqual(10);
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

    // All 66 blueprints exist and are valid
    expect(BLUEPRINTS.length).toBe(66);
  });
});
