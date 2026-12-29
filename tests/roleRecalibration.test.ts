import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  BLUEPRINT_MAP,
  HEROES,
  SETS,
  STAT_HARD_CAPS,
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
  getHeroRequiredWeaponClass,
  getItemPowerScore,
  runBattleSimulation,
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
    item.gems = [createGem('ruby', gemTier, gemStars), createGem('onyx', gemTier, gemStars)];
    state.inventory.push(item);
    loadout[slot] = item.id;
  });
  state.heroLoadouts[heroId] = loadout;
}

describe('v3.5.5 Part 1: Grand Stat Recalibration, Hard Caps, 6 Weapon Classes & Role Identity', () => {
  it('enforces strict Hard Caps even on maxed T5 +90 ★5 Mythic gear + T5 ★5 Gems + ★5 Awakening', () => {
    const state = createInitialState();
    // Max out all 12 heroes to ★5 and equip maxed T5 +90 ★5 gear on Kael (tank), Vex (assassin), Aurelia (breaker), Lyra (support), Shen Lei (fighter)
    HEROES.forEach((h) => {
      state.heroAwakening[h.id] = { stars: 5, shards: 0 };
      state.heroMeridians[h.id] = 30;
      state.heroPillsConsumed[h.id] = { blade_pill: 30, dragon_blood_pill: 30, jade_armor_pill: 30 };
    });

    const testedHeroes = ['kael', 'vex', 'aurelia', 'lyra', 'shen_lei', 'qing_yun'];
    testedHeroes.forEach((hid) => equipFullSetForHero(state, hid, 'ps', 90, 5, 5, 5));

    // Also verify NO universal set bonus grants lifestealPct anymore!
    SETS.forEach((setDef) => {
      setDef.bonuses.forEach((b) => {
        expect(b.lifestealPct ?? 0).toBe(0);
      });
    });

    testedHeroes.forEach((hid) => {
      const st = computeHeroStats(state, hid);
      expect(st.crit).toBeLessThanOrEqual(STAT_HARD_CAPS.crit);
      expect(st.critDmg).toBeGreaterThanOrEqual(STAT_HARD_CAPS.critDmgMin);
      expect(st.critDmg).toBeLessThanOrEqual(STAT_HARD_CAPS.critDmgMax);
      expect(st.dmgRed).toBeLessThanOrEqual(STAT_HARD_CAPS.dmgRed);
      expect(st.eva).toBeLessThanOrEqual(STAT_HARD_CAPS.eva);
      expect(st.lifesteal).toBeLessThanOrEqual(STAT_HARD_CAPS.lifesteal);
      expect(st.blockPct).toBeLessThanOrEqual(STAT_HARD_CAPS.blockPct);
      expect(st.armorPen).toBeLessThanOrEqual(STAT_HARD_CAPS.armorPen);
      expect(st.skillDmgPct).toBeLessThanOrEqual(STAT_HARD_CAPS.skillDmgPct);
      expect(st.healingPowerPct).toBeLessThanOrEqual(STAT_HARD_CAPS.healingPowerPct);
    });

    // Tank (Kael) has drastically higher HP & DEF than glass-cannon Assassin (Vex) & Breaker (Aurelia) on equal gear!
    const kaelSt = computeHeroStats(state, 'kael');
    const vexSt = computeHeroStats(state, 'vex');
    const aureliaSt = computeHeroStats(state, 'aurelia');
    expect(kaelSt.def).toBeGreaterThan(vexSt.def * 2.0);
    expect(kaelSt.hp).toBeGreaterThan(vexSt.hp * 2.0);
    expect(kaelSt.def).toBeGreaterThan(aureliaSt.def * 1.8);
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
