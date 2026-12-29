import { describe, expect, it } from 'vitest';
import {
  ARTIFACTS,
  BLUEPRINT_MAP,
  MAX_MERIDIAN_NODE,
  MAX_PERMANENT_PILLS_PER_HERO,
  claimAllCodexPure,
  computeHeroStats,
  consumePermanentPillPure,
  craftPermanentPillPure,
  createCraftedItem,
  createInitialState,
  equipSquadArtifactPure,
  evaluateSquadFormation,
  getActiveSmithTitle,
  getCodexGlobalBonus,
  getEnemyResistances,
  getHeroMeridianInfo,
  runBattleSimulation,
  upgradeArtifactPure,
  upgradeHeroMeridianPure,
} from '../src/core/engine';

describe('v3.4.2 Part 2: Codex, Meridian Cultivation, Permanent Pills & Squad Artifacts', () => {
  it('Kitab Koleksi unlocks retroactively, claims global stat bonuses for all 12 Heroes, and upgrades Smith Title', () => {
    const base = createInitialState();
    const psW = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 96, 5, 'mythic');
    const cdW = createCraftedItem(BLUEPRINT_MAP.cd_weapon, 95, 4, 'mythic');
    const state = {
      ...base,
      inventory: [...base.inventory, psW, cdW],
      clearedDungeons: { crypt_iron: 2, jade_pagoda: 1, asura_abyss: 1 },
      abyssTower: { ...base.abyssTower, highestFloor: 25 },
    };

    const beforeCp = computeHeroStats(state, 'kael').cp;
    const beforeBonus = getCodexGlobalBonus(state);
    expect(beforeBonus.claimableCount).toBeGreaterThanOrEqual(8);

    const claimed = claimAllCodexPure(state);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;

    const afterBonus = getCodexGlobalBonus(claimed.state);
    expect(afterBonus.claimableCount).toBe(0);
    expect(afterBonus.totalPoints).toBeGreaterThanOrEqual(20);
    expect(afterBonus.atkPct).toBeGreaterThan(0);
    expect(afterBonus.critDmgPct).toBeGreaterThan(0);

    // Smith title advances beyond Pandai Besi Pemula once >= 20 points
    const smith = getActiveSmithTitle(claimed.state);
    expect(smith.current.id).not.toBe('novice_smith');

    // Global bonus increases CP across Heroes
    const afterCp = computeHeroStats(claimed.state, 'kael').cp;
    expect(afterCp).toBeGreaterThan(beforeCp);
  });

  it('Kultivasi Meridian advances across 6 Realms × 5 Nodes (30 max) with Realm Breakthrough CritDMG & Final DMG', () => {
    let state = {
      ...createInitialState(),
      gold: 500_000,
      abyssCoins: 2000,
      materials: {
        iron_ore: 999,
        jade_crystal: 999,
        demon_core: 999,
        enhance_stone: 999,
        blueprint_scroll: 999,
        phoenix_ingot: 999,
        dragon_scale: 999,
        celestial_essence: 999,
      },
    };

    const startStats = computeHeroStats(state, 'kael');
    for (let i = 1; i <= 5; i++) {
      const res = upgradeHeroMeridianPure(state, 'kael', 'material');
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.newNode).toBe(i);
        expect(res.breakthrough).toBe(i === 5);
        state = res.state;
      }
    }

    const mer5 = getHeroMeridianInfo(state, 'kael');
    expect(mer5.breakthroughs).toBe(1);
    expect(mer5.bonus.critDmg).toBe(14);
    expect(mer5.bonus.finalDmgPct).toBe(3);

    const stats5 = computeHeroStats(state, 'kael');
    expect(stats5.atk).toBeGreaterThan(startStats.atk);
    expect(stats5.critDmg).toBe(startStats.critDmg + 14);
    expect(stats5.finalDmgPct).toBe(startStats.finalDmgPct + 3);

    // Max out to node 30 and confirm node 31 is rejected
    for (let i = 6; i <= MAX_MERIDIAN_NODE; i++) {
      const res = upgradeHeroMeridianPure(state, 'kael', 'abyss');
      expect(res.ok).toBe(true);
      if (res.ok) state = res.state;
    }
    expect(upgradeHeroMeridianPure(state, 'kael', 'abyss').ok).toBe(false);
  });

  it('Permanent Alchemy Pills craft cleanly and enforce strict 30-pill limit per Hero', () => {
    let state = {
      ...createInitialState(),
      gold: 100_000,
      materials: {
        ...createInitialState().materials,
        iron_ore: 500,
        demon_core: 100,
      },
    };

    // Craft 35 Blade Pills
    for (let i = 0; i < 35; i++) {
      const c = craftPermanentPillPure(state, 'blade_pill');
      expect(c.ok).toBe(true);
      if (c.ok) state = c.state;
    }
    expect(state.permanentPills.blade_pill).toBe(35);

    const before = computeHeroStats(state, 'vex');
    // Consume 'max' must stop strictly at 30 pills, leaving 5 in bag!
    const drink = consumePermanentPillPure(state, 'vex', 'blade_pill', 'max');
    expect(drink.ok).toBe(true);
    if (!drink.ok) return;
    expect(drink.consumed).toBe(MAX_PERMANENT_PILLS_PER_HERO);
    expect(drink.totalForHero).toBe(30);
    expect(drink.state.permanentPills.blade_pill).toBe(5);

    // 31st pill for the same Hero MUST be rejected
    expect(consumePermanentPillPure(drink.state, 'vex', 'blade_pill', 1).ok).toBe(false);

    const after = computeHeroStats(drink.state, 'vex');
    expect(after.atk).toBeGreaterThan(before.atk);
    expect(after.critDmg).toBe(before.critDmg + 30 * 4);
  });

  it('Squad Artifacts unlock, upgrade Lv.1..10, boost Squad stats, and trigger active effects in battleSim', () => {
    expect(ARTIFACTS).toHaveLength(5);
    let state = {
      ...createInitialState(),
      gold: 500_000,
      abyssCoins: 500,
      bossMedals: 500,
    };

    // Unlock sky_mirror (Lv.0 -> Lv.1) and upgrade furnace_dragon (Lv.1 -> Lv.5)
    const unlockMirror = upgradeArtifactPure(state, 'sky_mirror');
    expect(unlockMirror.ok).toBe(true);
    if (!unlockMirror.ok) return;
    expect(unlockMirror.newLevel).toBe(1);
    state = unlockMirror.state;

    for (let i = 0; i < 4; i++) {
      const up = upgradeArtifactPure(state, 'furnace_dragon');
      expect(up.ok).toBe(true);
      if (up.ok) state = up.state;
    }
    expect(state.artifacts.levels.furnace_dragon).toBe(5);

    // Equip furnace_dragon on Squad 1 and run 30s battleSim -> triggers AoE fire burst at 12s & 24s!
    const eqRes = equipSquadArtifactPure(state, 1, 'furnace_dragon');
    expect(eqRes.ok).toBe(true);
    if (!eqRes.ok) return;
    state = eqRes.state;

    const heroIds = ['kael', 'vex', 'aurelia', 'lyra'];
    const formation = evaluateSquadFormation(heroIds);
    const heroStatsMap = Object.fromEntries(heroIds.map((id) => [id, computeHeroStats(state, id)]));

    const reportDragon = runBattleSimulation({
      mode: 'boss',
      title: 'Uji Pusaka Tungku Naga',
      state,
      heroIds,
      heroStatsMap,
      formationName: formation.name,
      formationHpPct: formation.hpPct,
      formationAtkPct: formation.atkPct,
      formationCritDmgPct: formation.critDmgPct,
      formationDmgRedPct: formation.dmgRedPct,
      formationAntiHealResistPct: formation.antiHealResistPct,
      formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
      matchupMult: 1,
      enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: 1 }),
      waves: [{ label: 'Boss', enemyName: 'Tian Mo', hp: 500_000, atk: 50, isBoss: true }],
      seed: 9999,
      maxDurationSec: 30,
    });

    const dragonEvents = reportDragon.timelineEvents.filter((ev) => ev.text.includes('Tungku Naga Purba'));
    expect(dragonEvents.length).toBeGreaterThanOrEqual(2);

    // Equip sky_mirror on Squad 1 -> triggers Retak Zirah at t=5s and t=20s!
    const eqMirror = equipSquadArtifactPure(state, 1, 'sky_mirror');
    expect(eqMirror.ok).toBe(true);
    if (!eqMirror.ok) return;
    const mirrorHeroStats = Object.fromEntries(heroIds.map((id) => [id, computeHeroStats(eqMirror.state, id)]));
    const reportMirror = runBattleSimulation({
      mode: 'boss',
      title: 'Uji Pusaka Cermin Langit',
      state: eqMirror.state,
      heroIds,
      heroStatsMap: mirrorHeroStats,
      formationName: formation.name,
      formationHpPct: formation.hpPct,
      formationAtkPct: formation.atkPct,
      formationCritDmgPct: formation.critDmgPct,
      formationDmgRedPct: formation.dmgRedPct,
      formationAntiHealResistPct: formation.antiHealResistPct,
      formationDmgTakenPenaltyPct: formation.dmgTakenPenaltyPct,
      matchupMult: 1,
      enemyResistances: getEnemyResistances({ kind: 'boss', cycleId: 1 }),
      waves: [{ label: 'Boss', enemyName: 'Tian Mo', hp: 500_000, atk: 50, isBoss: true }],
      seed: 9999,
      maxDurationSec: 30,
    });
    const mirrorEvents = reportMirror.timelineEvents.filter((ev) => ev.text.includes('Cermin Pemecah Langit'));
    expect(mirrorEvents.length).toBeGreaterThanOrEqual(2);
  });
});
