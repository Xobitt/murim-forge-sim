import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_MAP,
  HEROES,
  MAX_DUPLICATE_SUBSTATS_PER_ITEM,
  SUBSTAT_GRADE_META,
  createCraftedItem,
  createInitialState,
  executeAutoReforgeUntilTargetPure,
  getEquipmentRecommendationPure,
  getGachaReforgeCost,
  getGemRecommendationPure,
  getRoleRecommendedSubStatKeys,
  getSubStatKeysForItem,
} from '../src/core/engine';
import type { CraftedItem, HeroRoleId, SubStat } from '../src/core/types';

function makeDeterministicRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('v3.5.8 Role & Hero Recommendation Engine', () => {
  it('recommends exact exclusive Role and all 3 Heroes for each WeaponClass', () => {
    const bp = BLUEPRINT_MAP['prim_weapon_shieldblade'] ?? Object.values(BLUEPRINT_MAP).find((b) => b.weaponClass === 'shieldblade')!;
    const item = createCraftedItem(bp, 95, 5, 'mythic');
    const rec = getEquipmentRecommendationPure(item, HEROES);

    expect(rec.isExclusiveWeapon).toBe(true);
    expect(rec.primaryRoleId).toBe('tank');
    expect(rec.roles).toHaveLength(1);
    expect(rec.heroNames).toEqual(HEROES.filter((h) => h.roleId === 'tank').map((h) => h.name));
    expect(rec.heroNames).toHaveLength(3);
    expect(rec.shortLabel).toContain('Pelindung');
    expect(rec.shortLabel).toContain('Kael');

    const pool = new Set(getSubStatKeysForItem('weapon', 'shieldblade'));
    expect(rec.recommendedSubStats.length).toBeGreaterThan(0);
    rec.recommendedSubStats.forEach((k) => expect(pool.has(k)).toBe(true));
  });

  it('scores non-weapon armor/ring by stats and recommends top 1–2 fitting Roles', () => {
    const bpArmor = Object.values(BLUEPRINT_MAP).find((b) => b.tier === 5 && b.slot === 'armor')!;
    const tankArmor: CraftedItem = {
      ...createCraftedItem(bpArmor, 95, 5, 'mythic'),
      subStats: [
        { key: 'vitPct', label: 'VIT', value: 14, suffix: '%', grade: 'SSS', locked: false },
        { key: 'dmgRed', label: 'Reduksi DMG', value: 12, suffix: '%', grade: 'SS', locked: false },
        { key: 'healingReceivedPct', label: 'Pemulihan Diterima', value: 15, suffix: '%', grade: 'SSS', locked: false },
        { key: 'hpRegenPct', label: 'Regen HP/d', value: 2.4, suffix: '%/d', grade: 'SS', locked: false },
      ],
    };
    const recTank = getEquipmentRecommendationPure(tankArmor, HEROES);
    expect(recTank.isExclusiveWeapon).toBe(false);
    expect(recTank.primaryRoleId).toBe('tank');
    expect(recTank.roles.length).toBeGreaterThanOrEqual(1);
    expect(recTank.roles.length).toBeLessThanOrEqual(2);

    const bpRing = Object.values(BLUEPRINT_MAP).find((b) => b.tier === 5 && b.slot === 'ring')!;
    const assassinRing: CraftedItem = {
      ...createCraftedItem(bpRing, 95, 5, 'mythic'),
      subStats: [
        { key: 'agiPct', label: 'AGI', value: 15, suffix: '%', grade: 'SSS', locked: false },
        { key: 'critDmg', label: 'Crit DMG', value: 26, suffix: '%', grade: 'SSS', locked: false },
        { key: 'crit', label: 'CRIT', value: 13, suffix: '%', grade: 'SS', locked: false },
        { key: 'armorPen', label: 'Penetrasi Zirah', value: 12, suffix: '%', grade: 'SS', locked: false },
      ],
    };
    const recAssassin = getEquipmentRecommendationPure(assassinRing, HEROES);
    expect(recAssassin.primaryRoleId).toBe('assassin');
    expect(recAssassin.heroNames).toContain('Vex');
  });

  it('returns clean Role & Hero recommendations for all 6 Spirit Gem kinds', () => {
    const jade = getGemRecommendationPure('jade', HEROES);
    const ruby = getGemRecommendationPure('ruby', HEROES);
    const sapphire = getGemRecommendationPure('sapphire', HEROES);
    const onyx = getGemRecommendationPure('onyx', HEROES);
    const amethyst = getGemRecommendationPure('amethyst', HEROES);
    const topaz = getGemRecommendationPure('topaz', HEROES);

    expect(jade.roleIds).toContain('tank');
    expect(ruby.roleIds).toContain('assassin');
    expect(ruby.roleIds).toContain('fighter');
    expect(sapphire.roleIds).toContain('breaker');
    expect(sapphire.roleIds).toContain('controller');
    expect(onyx.roleIds).toContain('assassin');
    expect(onyx.roleIds).toContain('controller');
    expect(amethyst.roleIds).toContain('support');
    expect(amethyst.roleIds).toContain('tank');
    expect(topaz.roleIds).toContain('controller');
    expect(topaz.roleIds).toContain('support');

    [jade, ruby, sapphire, onyx, amethyst, topaz].forEach((r) => {
      expect(r.heroNames.length).toBeGreaterThanOrEqual(6);
      expect(r.shortLabel.length).toBeGreaterThan(5);
    });
  });

  it('returns only valid pool keys from getRoleRecommendedSubStatKeys across all 6 roles & slots', () => {
    const roles: HeroRoleId[] = ['tank', 'assassin', 'breaker', 'support', 'fighter', 'controller'];
    const slots = ['helm', 'armor', 'boots', 'ring', 'amulet'] as const;
    for (const r of roles) {
      for (const slot of slots) {
        const pool = new Set(getSubStatKeysForItem(slot));
        const keys = getRoleRecommendedSubStatKeys(r, slot);
        expect(keys.length).toBeGreaterThan(0);
        keys.forEach((k) => expect(pool.has(k)).toBe(true));
      }
    }
  });
});

describe('v3.5.8 Atomic Target-Stop Batch Auto-Reforge', () => {
  function setupStateWithMythicShieldblade(essence = 500, stones = 200, gold = 50_000) {
    const state = createInitialState();
    const bp = Object.values(BLUEPRINT_MAP).find((b) => b.tier === 5 && b.weaponClass === 'shieldblade')!;
    const item: CraftedItem = {
      ...createCraftedItem(bp, 96, 5, 'mythic'),
      id: 'item_kael_wpn',
      subStats: [
        { key: 'vitPct', label: 'VIT', value: 14, suffix: '%', grade: 'SSS', locked: true },
        { key: 'defPct', label: 'DEF', value: 4, suffix: '%', grade: 'B', locked: false },
        { key: 'hpPct', label: 'HP', value: 4, suffix: '%', grade: 'B', locked: false },
        { key: 'blockPct', label: 'Blokir', value: 3, suffix: '%', grade: 'B', locked: false },
      ],
    };
    return {
      ...state,
      gold,
      materials: { ...state.materials, enhance_stone: stones },
      consumables: { ...state.consumables, reforgeCrystal: essence },
      inventory: [item],
    };
  }

  it('stops immediately on target match, deducts exact cost, and preserves locked lines + max 2x duplicate rule', () => {
    const st = setupStateWithMythicShieldblade(500, 0, 0);
    const lockedLineBefore: SubStat = { ...st.inventory[0].subStats[0] };
    const costPerRoll = getGachaReforgeCost(1); // 1 locked line -> 2 Essence/roll

    const res = executeAutoReforgeUntilTargetPure(
      st,
      'item_kael_wpn',
      {
        targetKeys: ['vitPct', 'dmgRed', 'healingReceivedPct', 'hpRegenPct'],
        minGrade: 'S',
        minMatchCount: 1,
        maxRolls: 200,
      },
      makeDeterministicRng(1337),
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.matched).toBe(true);
    expect(res.stopReason).toBe('target_matched');
    expect(res.rollsUsed).toBeGreaterThanOrEqual(1);
    expect(res.rollsUsed).toBeLessThanOrEqual(200);
    expect(res.totalEssence).toBe(res.rollsUsed * costPerRoll.essenceCost);
    expect(res.state.consumables.reforgeCrystal).toBe(500 - res.totalEssence);
    expect(res.matchedLineIndices.length).toBeGreaterThanOrEqual(1);

    const updatedItem = res.state.inventory[0];
    // Locked line 0 must remain 100% identical
    expect(updatedItem.subStats[0]).toEqual(lockedLineBefore);
    expect(updatedItem.pendingReforge).toBeNull();

    // Every matched index must be unlocked, in targetKeys, and >= grade S
    for (const idx of res.matchedLineIndices) {
      expect(idx).not.toBe(0);
      const line = updatedItem.subStats[idx];
      expect(['vitPct', 'dmgRed', 'healingReceivedPct', 'hpRegenPct']).toContain(line.key);
      expect(SUBSTAT_GRADE_META[line.grade ?? 'B'].rank).toBeGreaterThanOrEqual(SUBSTAT_GRADE_META.S.rank);
    }

    // Verify MAX_DUPLICATE_SUBSTATS_PER_ITEM = 2 respected across all 4 lines
    const counts = new Map<string, number>();
    for (const l of updatedItem.subStats) {
      counts.set(l.key, (counts.get(l.key) ?? 0) + 1);
    }
    counts.forEach((c) => expect(c).toBeLessThanOrEqual(MAX_DUPLICATE_SUBSTATS_PER_ITEM));
  });

  it('stops safely on insufficient_resources with zero negative balances', () => {
    const st = setupStateWithMythicShieldblade(5, 0, 0); // 1 locked -> 2 Essence/roll -> max 2 rolls possible
    const res = executeAutoReforgeUntilTargetPure(
      st,
      'item_kael_wpn',
      {
        targetKeys: ['hpRegenPct'],
        minGrade: 'SSS',
        minMatchCount: 2,
        maxRolls: 100,
      },
      makeDeterministicRng(77),
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.matched).toBe(false);
    expect(res.stopReason).toBe('insufficient_resources');
    expect(res.rollsUsed).toBe(2);
    expect(res.totalEssence).toBe(4);
    expect(res.state.consumables.reforgeCrystal).toBe(1);
    expect(res.state.gold).toBeGreaterThanOrEqual(0);
    expect(res.state.materials.enhance_stone).toBeGreaterThanOrEqual(0);
  });

  it('rejects cleanly when all lines are locked or targetKeys is empty', () => {
    const st = setupStateWithMythicShieldblade(100, 100, 10_000);
    const resEmpty = executeAutoReforgeUntilTargetPure(st, 'item_kael_wpn', {
      targetKeys: [],
      minGrade: 'S',
      minMatchCount: 1,
      maxRolls: 50,
    });
    expect(resEmpty.ok).toBe(false);

    const stAllLocked = {
      ...st,
      inventory: [
        {
          ...st.inventory[0],
          subStats: st.inventory[0].subStats.map((l) => ({ ...l, locked: true })),
        },
      ],
    };
    const resLocked = executeAutoReforgeUntilTargetPure(stAllLocked, 'item_kael_wpn', {
      targetKeys: ['vitPct'],
      minGrade: 'S',
      minMatchCount: 1,
      maxRolls: 50,
    });
    expect(resLocked.ok).toBe(false);
  });

  it('executes maxRolls = 500 atomically in under 20 ms without freezing', () => {
    const st = setupStateWithMythicShieldblade(5000, 5000, 5_000_000);
    const t0 = performance.now();
    const res = executeAutoReforgeUntilTargetPure(
      st,
      'item_kael_wpn',
      {
        targetKeys: ['hpRegenPct', 'healingReceivedPct'],
        minGrade: 'SSS',
        minMatchCount: 3, // mathematically possible (max 2x each) yet practically unmatchable in 1 roll -> exercises full 500 rolls
        maxRolls: 500,
      },
      makeDeterministicRng(999),
    );
    const elapsedMs = performance.now() - t0;

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.rollsUsed).toBe(500);
    expect(res.stopReason).toBe('max_rolls_reached');
    expect(elapsedMs).toBeLessThan(20);
  });
});
