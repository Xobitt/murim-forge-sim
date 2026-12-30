import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  BLUEPRINT_MAP,
  CURRENT_SCHEMA_VERSION,
  FACTIONS,
  GEM_KINDS,
  HEROES,
  HERO_MAP,
  SLOT_SUBSTAT_KEYS,
  SUBSTAT_POOL,
  WEAPON_CLASS_SUBSTAT_KEYS,
  buildSquadSnapshotPure,
  calcSquadAwakeningAura,
  computeHeroStats,
  createCraftedItem,
  createGem,
  createInitialState,
  evaluateSquadSynergiesPure,
  fightArenaOpponentPure,
  generateArenaOpponentsPure,
  getEquipmentRecommendationPure,
  getGemEffectiveStats,
  getGemRecommendationPure,
  getHeroAwakeningInfo,
  getHeroDamagePath,
  grantRewardsPure,
  normalizeLegacySubStatsPure,
  runWeeklyRaidRelayPure,
} from '../src/core/engine';
import { migrateSaveData } from '../src/core/saveMigration';
import type { SubStat } from '../src/core/types';

describe('v3.5.12a Foundation: Fixed-vs-Adaptive Paths, Universal Armor/Reforge, Clean 6 Gems, 1x6 Squad Synergies, 6v6 Arena Snapshot & v17 Migration', () => {
  it('1. 18-Hero Data-Driven Plug-and-Play Contract (8 Physical / 10 Qi, 3 Factions × 6 Roles, JSON passiveAwk, .webp paths)', () => {
    expect(HEROES).toHaveLength(18);
    expect(FACTIONS).toHaveLength(3);

    const physCount = HEROES.filter((h) => h.damageType === 'physical').length;
    const qiCount = HEROES.filter((h) => h.damageType === 'qi').length;
    expect(physCount).toBe(8);
    expect(qiCount).toBe(10);

    // Every Faction has exactly 6 Heroes covering all 6 distinct Roles!
    for (const f of FACTIONS) {
      const members = HEROES.filter((h) => h.faction === f.id);
      expect(members).toHaveLength(6);
      expect(new Set(members.map((m) => m.roleId)).size).toBe(6);
    }

    const base = createInitialState();
    for (const h of HEROES) {
      expect(h.portrait).toMatch(/^\/assets\/heroes\/hero_[a-z_]+\.webp$/);
      expect(h.specialtyTag.length).toBeGreaterThan(3);
      expect(['single', 'cleave', 'aoe', 'team']).toContain(h.targetStyle);
      expect(h.passiveAwk).toBeDefined();
      expect(h.modelKey).toBeTruthy();
      expect(h.defaultSkinId).toBeTruthy();
      expect(getHeroAwakeningInfo(base, h.id).passiveLabel).not.toBe('—');
    }
  });

  it('2. Adaptive Weapon Proof: identical Belati Kembar +90 powers P.ATK on Physical Vex AND M.ATK on Qi Yue Ying', () => {
    expect(getHeroDamagePath('vex')).toBe('physical');
    expect(getHeroDamagePath('yue_ying')).toBe('magic');

    const dagger = createCraftedItem(BLUEPRINT_MAP.ps_twin_daggers, 96, 5, 'mythic');
    dagger.enhanceLevel = 90;
    dagger.stars = 5;
    dagger.subStats = [
      { key: 'atkPct', label: 'ATK', value: 14, suffix: '%', grade: 'SS' },
      { key: 'agiPct', label: 'AGI', value: 14, suffix: '%', grade: 'SS' },
    ];
    dagger.gems = [];

    const base = createInitialState();
    const bareVex = computeHeroStats(base, 'vex');
    const bareYue = computeHeroStats(base, 'yue_ying');

    const stateVex = {
      ...base,
      inventory: [{ ...dagger, equippedBy: 'vex' }],
      heroLoadouts: { ...base.heroLoadouts, vex: { weapon: dagger.id } },
    };
    const stateYue = {
      ...base,
      inventory: [{ ...dagger, equippedBy: 'yue_ying' }],
      heroLoadouts: { ...base.heroLoadouts, yue_ying: { weapon: dagger.id } },
    };

    const gearedVex = computeHeroStats(stateVex, 'vex');
    const gearedYue = computeHeroStats(stateYue, 'yue_ying');

    // Same adaptive Belati Kembar massively boosts P.ATK on Physical Vex AND M.ATK on Qi Yue Ying!
    expect(gearedVex.pAtk).toBeGreaterThan(bareVex.pAtk * 20);
    expect(gearedVex.atk).toBe(gearedVex.pAtk);
    expect(gearedYue.mAtk).toBeGreaterThan(bareYue.mAtk * 20);
    expect(gearedYue.atk).toBe(gearedYue.mAtk);
  });

  it('3. Universal Reforge Pool (0 pAtkPct/mAtkPct/pDefPct/mDefPct), Universal 5 Non-Weapon Slots & Clean 6 Spirit Gems (0 dead Primary Attrs)', () => {
    const bannedSubKeys = new Set(['pAtkPct', 'mAtkPct', 'pDefPct', 'mDefPct']);
    for (const entry of SUBSTAT_POOL) {
      expect(bannedSubKeys.has(entry.key)).toBe(false);
    }
    Object.values(WEAPON_CLASS_SUBSTAT_KEYS).forEach((list) => {
      list.forEach((k) => expect(bannedSubKeys.has(k)).toBe(false));
    });
    Object.values(SLOT_SUBSTAT_KEYS).forEach((list) => {
      list.forEach((k) => expect(bannedSubKeys.has(k)).toBe(false));
    });

    // Armor/Helm/Boots/Ring/Amulet = Equipment Universal; Weapons = Exclusive Role
    const armor = createCraftedItem(BLUEPRINTS.find((b) => b.slot === 'armor' && b.tier === 5)!, 95, 5, 'mythic');
    const armorRec = getEquipmentRecommendationPure(armor);
    expect(armorRec.isExclusiveWeapon).toBe(false);
    expect(armorRec.isUniversalEquipment).toBe(true);
    expect(armorRec.shortLabel).toContain('Equipment Universal');

    const wpn = createCraftedItem(BLUEPRINT_MAP.ps_shieldblade, 95, 5, 'mythic');
    const wpnRec = getEquipmentRecommendationPure(wpn);
    expect(wpnRec.isExclusiveWeapon).toBe(true);
    expect(wpnRec.isUniversalEquipment).toBe(false);

    // Zero dead strPct/agiPct/intPct/vitPct/spiPct on ANY of the 6 Spirit Gems
    for (const kind of GEM_KINDS) {
      const st = getGemEffectiveStats(kind, 5, 5);
      expect(st.strPct).toBeUndefined();
      expect(st.agiPct).toBeUndefined();
      expect(st.intPct).toBeUndefined();
      expect(st.vitPct).toBeUndefined();
      expect(st.spiPct).toBeUndefined();
    }

    // v3.6.2 Function-Based Adaptive Gem Recommendations: Ruby (Burst/Crit) covers BOTH Physical Vex & Qi Yue Ying!
    expect(getGemRecommendationPure('ruby').heroNames).toContain('Vex');
    expect(getGemRecommendationPure('ruby').heroNames).toContain('Yue Ying');
    expect(getGemRecommendationPure('sapphire').heroNames).toContain('Aurelia');
  });

  it('4. 6-Slot Role Synergies (Harmoni Enam Jalan + Non-Stacking Double Role), 3-Faction 2/4/6 Synergies, & Deduplicated ★4 Aura', () => {
    // Harmoni Enam Jalan + 6pc Naga Kaisar
    const fullNaga = HEROES.filter((h) => h.faction === 'naga_kaisar').map((h) => h.id);
    const synNaga = evaluateSquadSynergiesPure(fullNaga);
    expect(synNaga.roleSynergies.some((r) => r.id === 'harmoni_enam_jalan')).toBe(true);
    expect(synNaga.factionSynergies).toHaveLength(1);
    expect(synNaga.factionSynergies[0]).toMatchObject({ factionId: 'naga_kaisar', tier: 6 });
    expect(synNaga.statTotals.atkPct).toBe(30); // 10% Harmoni + 20% Naga 6pc
    expect(synNaga.combatBonus.startShieldPct).toBe(14);

    // Non-Stacking Proof: 3 Tanks activates Benteng Ganda ONCE (same as 2 Tanks, NEVER double-stacked!)
    const twoTanks = evaluateSquadSynergiesPure(['kael', 'tie_shan', 'vex', 'aurelia', 'lyra', 'qing_yun']);
    const threeTanks = evaluateSquadSynergiesPure(['kael', 'tie_shan', 'zhen_wu', 'vex', 'aurelia', 'lyra']);
    expect(twoTanks.roleSynergies.filter((r) => r.id === 'benteng_ganda')).toHaveLength(1);
    expect(threeTanks.roleSynergies.filter((r) => r.id === 'benteng_ganda')).toHaveLength(1);
    expect(twoTanks.statTotals.defPct).toBe(10);
    expect(threeTanks.statTotals.defPct).toBe(10);

    // Deduplicated ★4 Squad Aura: 2 Tanks at ★4 apply Tank Aura max 1x (+6% DEF, +3% DmgRed)!
    const base = createInitialState();
    const twoStar4Tanks = {
      ...base,
      heroAwakening: {
        ...base.heroAwakening,
        kael: { stars: 4, shards: 0 },
        tie_shan: { stars: 4, shards: 0 },
      },
    };
    const aura = calcSquadAwakeningAura(twoStar4Tanks, ['kael', 'tie_shan', 'vex', 'aurelia', 'lyra', 'qing_yun']);
    expect(aura.defPct).toBe(6);
    expect(aura.dmgRedPct).toBe(3);

    // Balanced Tank P.DEF/M.DEF parity across Kael, Tie Shan, and Zhen Wu
    const bareKael = computeHeroStats(base, 'kael');
    const bareTie = computeHeroStats(base, 'tie_shan');
    const bareZhen = computeHeroStats(base, 'zhen_wu');
    expect(Math.abs(bareKael.pDef - bareKael.mDef) / bareKael.pDef).toBeLessThan(0.15);
    expect(Math.abs(bareTie.pDef - bareTie.mDef) / bareTie.pDef).toBeLessThan(0.15);
    expect(Math.abs(bareZhen.pDef - bareZhen.mDef) / bareZhen.pDef).toBeLessThan(0.15);
  });

  it('5. Lossless v16 -> v17 Save Migration: legacy sub-stats deduplicated preserving SSS Grade + 4-slot -> 6-slot expansion + Presets padded', () => {
    const legacySubs: SubStat[] = [
      { key: 'pAtkPct', label: 'P.ATK', value: 14, suffix: '%', grade: 'SSS', locked: true },
      { key: 'mAtkPct', label: 'M.ATK', value: 13, suffix: '%', grade: 'SS', locked: true },
      { key: 'atkPct', label: 'ATK', value: 12, suffix: '%', grade: 'SSS', locked: false },
      { key: 'pDefPct', label: 'P.DEF', value: 11, suffix: '%', grade: 'S', locked: false },
    ];
    const normalized = normalizeLegacySubStatsPure(legacySubs, 'ring', 5);
    expect(normalized).toHaveLength(4);
    expect(normalized.filter((s) => s.key === 'atkPct')).toHaveLength(2); // Capped safely at 2x!
    expect(normalized[2].key).not.toBe('atkPct'); // 3rd duplicate safely converted!
    expect(normalized[2].grade).toBe('SSS'); // Player's exact SSS Grade preserved 100%!
    expect(normalized[3].key).toBe('defPct'); // pDefPct -> defPct!

    const fresh = createInitialState();
    const ring = createCraftedItem(BLUEPRINT_MAP.ps_ring, 95, 5, 'mythic');
    ring.subStats = legacySubs;
    const legacyV16 = {
      ...fresh,
      schemaVersion: 16,
      gold: 555_555,
      inventory: [ring],
      squads: [
        {
          id: 1,
          name: 'Regu 1',
          unlocked: true,
          heroIds: ['kael', 'vex', 'lyra', 'aurelia'],
          slots: ['kael', 'vex', 'lyra', 'aurelia'],
          autoRaid: true,
          autoRaidDungeonId: 'jade_pagoda',
        },
        {
          id: 2,
          name: 'Regu 2',
          unlocked: true,
          heroIds: ['shen_lei', 'yue_ying', 'qing_yun', 'tie_shan'],
          slots: ['shen_lei', 'yue_ying', 'qing_yun', 'tie_shan'],
          autoRaid: false,
          autoRaidDungeonId: 'jade_pagoda',
        },
      ],
      squadPresets: [
        { id: 'boss', name: 'Preset Boss', slots: ['kael', 'vex', 'lyra', 'aurelia'], artifactId: 'furnace_dragon' },
        { id: 'abyss', name: 'Preset Abyss', slots: ['kael', 'vex', 'lyra', 'aurelia'], artifactId: 'jade_bell' },
        { id: 'arena', name: 'Preset Arena', slots: ['kael', 'vex', 'lyra', 'aurelia'], artifactId: 'furnace_dragon' },
      ],
    };

    const migrated = migrateSaveData(legacyV16);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.gold).toBe(555_555);
    expect(migrated.squads).toHaveLength(1);
    expect(migrated.squads[0].slots).toHaveLength(6);
    expect(migrated.squads[0].slots?.slice(0, 4)).toEqual(['kael', 'vex', 'lyra', 'aurelia']);
    expect(migrated.squads[0].heroIds).toHaveLength(6); // Auto-filled 2 unlocked heroes!
    expect(migrated.squads[0].autoRaid).toBe(true);
    expect(migrated.squadPresets?.[0].slots).toHaveLength(6);
    expect(migrated.inventory[0].subStats.filter((s) => s.key === 'atkPct')).toHaveLength(2);
    expect(migrated.inventory[0].subStats.some((s) => s.key === 'pAtkPct' || s.key === 'mAtkPct')).toBe(false);
  });

  it('6. SquadSnapshotV1, Arena 6v6, Weekly 3-Phase Raid (1 Main 6-Slot Squad), & One-Door grantRewardsPure', () => {
    const base = createInitialState();
    const snap = buildSquadSnapshotPure(base, 1, undefined, 1700000000000);
    expect(snap.version).toBe(1);
    expect(snap.slots).toHaveLength(6);
    expect(snap.heroes).toHaveLength(6);
    expect(snap.totalCp).toBeGreaterThan(0);
    expect(snap.synergies.roleIds).toContain('harmoni_enam_jalan');
    expect(snap.synergies.factions.some((f) => f.factionId === 'naga_kaisar' && f.tier === 4)).toBe(true);

    // Arena 6v6
    const opps = generateArenaOpponentsPure(base.arena.rating, snap.totalCp, 42);
    expect(opps).toHaveLength(3);
    expect(opps[0].heroIds).toHaveLength(6);
    const duel = fightArenaOpponentPure(base, opps[0], '2026-06-01', '2026-W23', 3512);
    expect(duel.ok).toBe(true);
    if (duel.ok) {
      expect(duel.report.heroSummaries).toHaveLength(6);
    }

    // Weekly Raid 3 Phases ALL run cleanly using the 1 Main 6-Slot Squad!
    const relay = runWeeklyRaidRelayPure(base, '2026-06-01', '2026-W23', 8888);
    expect(relay.ok).toBe(true);
    if (relay.ok) {
      expect(relay.phaseDamages[1]).toBeGreaterThan(0);
      expect(relay.phaseDamages[2]).toBeGreaterThan(0);
      expect(relay.phaseDamages[3]).toBeGreaterThan(0);
    }

    // One-Door grantRewardsPure
    const rewarded = grantRewardsPure(base, {
      gold: 5000,
      jadeCurrency: 120,
      abyssCoins: 40,
      bossMedals: 15,
      arenaCoins: 60,
      skillBooks: 4,
      transferScrolls: 2,
      relicTickets: 5,
      starSeal: 1,
      materials: { dragon_scale: 10 },
      shards: [{ heroId: 'lin_ying', amount: 15 }],
      gems: [createGem('sapphire', 4, 0)],
    });
    expect(rewarded.gold).toBe(base.gold + 5000);
    expect(rewarded.jadeCurrency).toBe(base.jadeCurrency + 120);
    expect(rewarded.abyssCoins).toBe(40);
    expect(rewarded.bossMedals).toBe(15);
    expect(rewarded.arenaCoins).toBe(60);
    expect(rewarded.skillBooks).toBe(4);
    expect(rewarded.transferScrolls).toBe(base.transferScrolls + 2);
    expect(rewarded.relicChest.tickets).toBe(base.relicChest.tickets + 5);
    expect(rewarded.consumables.starSeal).toBe(base.consumables.starSeal + 1);
    expect(rewarded.materials.dragon_scale).toBe(10);
    expect(rewarded.heroAwakening.lin_ying.shards).toBe(base.heroAwakening.lin_ying.shards + 15);
    expect(rewarded.gems.length).toBe(base.gems.length + 1);
    expect(HERO_MAP.lin_ying.faction).toBe('naga_kaisar');
  });
});
