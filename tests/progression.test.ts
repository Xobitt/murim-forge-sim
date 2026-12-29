import { describe, expect, it } from 'vitest';
import {
  ARTIFACTS,
  BLUEPRINT_MAP,
  MAX_MERIDIAN_NODE,
  MAX_PERMANENT_PILLS_PER_HERO,
  claimAllCodexPure,
  computeHeroStats,
  consumePermanentPillPure,
  convertOverShardsPure,
  craftPermanentPillBatchPure,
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

  it('v3.5.5p2 convertOverShardsPure allows ONLY ★10 Heroes, rejects <★10, and converts 2:1 Skill Books & 3:1 Target Shards', () => {
    const base = createInitialState();
    let state = {
      ...base,
      gold: 50_000,
      abyssCoins: 400,
      skillBooks: 5,
      materials: { ...base.materials, demon_core: 60, dragon_scale: 60, jade_crystal: 60, phoenix_ingot: 60, iron_ore: 100 },
      heroAwakening: {
        ...base.heroAwakening,
        kael: { stars: 10, shards: 11 }, // ★10 max with 11 over-shards
        vex: { stars: 5, shards: 20 },   // ★5 (NOT max anymore — MUST be rejected!)
        lyra: { stars: 2, shards: 3 },   // Target Hero < ★10
      },
    };

    // Rejects ★4 Hero strictly
    const rejStar4 = convertOverShardsPure(state, {
      sourceHeroId: 'vex',
      targetKind: 'skill_book',
      count: 1,
    });
    expect(rejStar4.ok).toBe(false);

    // Rejects converting into another ★5 Hero
    const rejTarget5 = convertOverShardsPure(state, {
      sourceHeroId: 'kael',
      targetKind: 'hero_shard',
      targetHeroId: 'kael',
      count: 1,
    });
    expect(rejTarget5.ok).toBe(false);

    // 2:1 Skill Books: 2x (= 4 over-shards -> +2 Kitab Jurus, 7 shards left)
    const convBooks = convertOverShardsPure(state, {
      sourceHeroId: 'kael',
      targetKind: 'skill_book',
      count: 2,
    });
    expect(convBooks.ok).toBe(true);
    if (!convBooks.ok) return;
    expect(convBooks.shardsSpent).toBe(4);
    expect(convBooks.rewardQty).toBe(2);
    expect(convBooks.state.skillBooks).toBe(7);
    expect(convBooks.state.heroAwakening.kael.shards).toBe(7);
    state = convBooks.state;

    // 3:1 Target Hero Shard 'max': 7 shards -> floor(7/3)=2 conversions (6 spent, 1 left), Lyra +2 shards
    const convShard = convertOverShardsPure(state, {
      sourceHeroId: 'kael',
      targetKind: 'hero_shard',
      targetHeroId: 'lyra',
      count: 'max',
    });
    expect(convShard.ok).toBe(true);
    if (!convShard.ok) return;
    expect(convShard.shardsSpent).toBe(6);
    expect(convShard.rewardQty).toBe(2);
    expect(convShard.state.heroAwakening.kael.shards).toBe(1);
    expect(convShard.state.heroAwakening.lyra.shards).toBe(5);

    // Batch Permanent Pill crafting (10x / max)
    const batchPill = craftPermanentPillBatchPure(convShard.state, 'blade_pill', 10);
    expect(batchPill.ok).toBe(true);
    if (batchPill.ok) {
      expect(batchPill.crafted).toBe(10);
      expect(batchPill.state.permanentPills.blade_pill).toBe((convShard.state.permanentPills.blade_pill ?? 0) + 10);
    }

    // v3.5.1 manual count consumePermanentPillPure safely caps at 30/Hero
    const stocked = {
      ...convShard.state,
      permanentPills: { ...convShard.state.permanentPills, blade_pill: 50 },
      heroPillsConsumed: {
        ...convShard.state.heroPillsConsumed,
        kael: { blade_pill: 24, dragon_blood_pill: 0, jade_armor_pill: 0 },
      },
    };
    const manualDrink = consumePermanentPillPure(stocked, 'kael', 'blade_pill', 15);
    expect(manualDrink.ok).toBe(true);
    if (manualDrink.ok) {
      expect(manualDrink.consumed).toBe(6); // 24 + 6 = 30 cap!
      expect(manualDrink.totalForHero).toBe(30);
      expect(manualDrink.state.permanentPills.blade_pill).toBe(44);
    }
  });
});
