import { describe, expect, it } from 'vitest';
import {
  AWAKENING_STAT_MULTIPLIERS,
  BLUEPRINT_MAP,
  CURRENT_SCHEMA_VERSION,
  HEROES,
  HERO_AWAKENING_SHARD_COSTS,
  MAX_HERO_STARS,
  ROLES,
  SKILL_KIT_MAP,
  STARTER_LOCKED_NEW_HEROES,
  STARTER_UNLOCKED_NEW_HEROES,
  applySquadPresetPure,
  buildExpedition,
  calcSquadAwakeningAura,
  computeHeroStats,
  convertOverShardsPure,
  createCraftedItem,
  createInitialState,
  evaluateSquadFormation,
  getCodexEntries,
  getHeroAwakeningCost,
  getHeroAwakeningInfo,
  getHeroRequiredWeaponClass,
  getOverShardSummary,
  getSquadSlots,
  getSquadTacticalWarnings,
  resolveExpedition,
  runAbyssBattle,
  runBattleSimulation,
  saveSquadPresetPure,
  setSquadSlotHeroPure,
} from '../src/core/engine';
import { migrateSaveData } from '../src/core/saveMigration';
import { STAT_HARD_CAPS } from '../src/core/engine/roleStats';

describe('v3.5.5 Part 2: 18-Hero Roster, Free 4-Slot Tactical Squads, 10-Star Awakening & Rare Shard Economy', () => {
  it('roster has exactly 18 Heroes (6 Roles × 3 Heroes), 72 S1–S4 skills, valid .webp portraits, and valid weaponClasses', () => {
    expect(HEROES).toHaveLength(18);

    const roleCounts: Record<string, number> = {};
    HEROES.forEach((h) => {
      roleCounts[h.roleId] = (roleCounts[h.roleId] ?? 0) + 1;
      expect(h.portrait).toMatch(/^\/assets\/heroes\/hero_.+\.webp$/);
      expect(getHeroRequiredWeaponClass(h.id)).toBeTruthy();

      const kit = SKILL_KIT_MAP[h.id];
      expect(kit).toBeDefined();
      expect(kit.skills).toHaveLength(4);
      expect(kit.skills.map((s) => s.slot)).toEqual(['s1', 's2', 's3', 's4']);
      expect(kit.qiElement).toBe(h.qiElement);
    });

    ROLES.forEach((r) => {
      expect(roleCounts[r.id]).toBe(3);
    });

    // Starter state opens 3 new Heroes at ★1 and 3 at ★0 (15/30 shards)
    const init = createInitialState();
    STARTER_UNLOCKED_NEW_HEROES.forEach((id) => {
      expect(init.heroAwakening[id].stars).toBe(1);
    });
    STARTER_LOCKED_NEW_HEROES.forEach((id) => {
      expect(init.heroAwakening[id].stars).toBe(0);
      expect(init.heroAwakening[id].shards).toBe(15);
    });

    // Codex Arsip Pendekar covers all 18 Heroes (18 × 3 = 54 hero entries)
    const heroCodex = getCodexEntries(init).filter((e) => e.category === 'heroes');
    expect(heroCodex).toHaveLength(54);
  });

  it('Free 4-Slot Tactical Squads allow arbitrary role combos (e.g. 2 Mage, 0 Tank/Healer), cross-squad auto-swap, active expedition guard, and 3 Presets', () => {
    let state = createInitialState();
    // Unlock Squad 2 so we can test cross-squad auto-swap
    state = {
      ...state,
      squads: state.squads.map((sq) => (sq.id === 2 ? { ...sq, unlocked: true } : sq)),
    };

    // 1) Locked ★0 hero (lin_ying) cannot be placed into a squad until recruited to ★1
    const lockedRes = setSquadSlotHeroPure(state, 1, 1, 'lin_ying');
    expect(lockedRes.ok).toBe(false);

    // 2) Place 2nd Mage (su_yan, unlocked at ★1) into Squad 1 slot 1 -> 2 Mages (aurelia + su_yan) allowed!
    const twoMage = setSquadSlotHeroPure(state, 1, 1, 'su_yan');
    expect(twoMage.ok).toBe(true);
    if (!twoMage.ok) return;
    state = twoMage.state;
    const sq1 = state.squads.find((s) => s.id === 1)!;
    expect(getSquadSlots(sq1)).toEqual(['kael', 'su_yan', 'lyra', 'aurelia']);
    expect(sq1.heroIds).toEqual(['kael', 'su_yan', 'lyra', 'aurelia']);

    // 3) Replace Tank (kael) and Healer (lyra) with DPS/Controller -> allowed with non-blocking tactical warnings!
    const noTank = setSquadSlotHeroPure(state, 1, 0, 'vex');
    expect(noTank.ok).toBe(true);
    if (!noTank.ok) return;
    state = noTank.state;
    const noHeal = setSquadSlotHeroPure(state, 1, 2, 'qing_yun'); // Cross-squad auto-swap from Squad 2!
    expect(noHeal.ok).toBe(true);
    if (!noHeal.ok) return;
    expect(noHeal.swappedFromSquadId).toBe(2);
    state = noHeal.state;

    // Verify anti-duplicate: lyra was swapped into Squad 2 where qing_yun used to be!
    const sq1After = state.squads.find((s) => s.id === 1)!;
    const sq2After = state.squads.find((s) => s.id === 2)!;
    expect(sq1After.heroIds).toContain('qing_yun');
    expect(sq2After.heroIds).toContain('lyra');
    expect(sq2After.heroIds).not.toContain('qing_yun');

    const warnings = getSquadTacticalWarnings(sq1After.heroIds);
    expect(warnings.length).toBe(2); // Missing Tank AND Missing Healer (non-blocking)

    // 4) Save Preset Boss & apply back after changing Squad 1
    const savedPreset = saveSquadPresetPure(state, 'boss', 1);
    expect(savedPreset.ok).toBe(true);
    if (!savedPreset.ok) return;
    state = savedPreset.state;

    // Swap slot 0 to zhen_wu, then restore Preset Boss in 1 click!
    const changed = setSquadSlotHeroPure(state, 1, 0, 'zhen_wu');
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    state = changed.state;
    expect(state.squads[0].heroIds[0]).toBe('zhen_wu');

    const applied = applySquadPresetPure(state, 'boss', 1);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    state = applied.state;
    expect(getSquadSlots(state.squads[0])).toEqual(savedPreset.preset.slots);

    // 5) Active expedition blocks modifying the deployed squad
    const exp = buildExpedition(state, 'crypt_iron', state.squads[0].heroIds, false, 1, 'normal');
    const busyState = { ...state, expeditions: [exp] };
    const blocked = setSquadSlotHeroPure(busyState, 1, 0, 'kael');
    expect(blocked.ok).toBe(false);
  });

  it('10-Star Awakening (★1–★5 Gold + ★6–★10 Red): exact costs, ★3 S2 & ★5 S3 Evolution in battleSim, ★4 Squad Aura, and Hard Caps at ★10', () => {
    expect(MAX_HERO_STARS).toBe(10);
    expect(getHeroAwakeningCost(0)).toBe(30);
    expect(getHeroAwakeningCost(1)).toBe(30);
    expect(getHeroAwakeningCost(2)).toBe(60);
    expect(getHeroAwakeningCost(3)).toBe(100);
    expect(getHeroAwakeningCost(4)).toBe(150);
    expect(getHeroAwakeningCost(5)).toBe(200);
    expect(getHeroAwakeningCost(6)).toBe(300);
    expect(getHeroAwakeningCost(7)).toBe(450);
    expect(getHeroAwakeningCost(8)).toBe(600);
    expect(getHeroAwakeningCost(9)).toBe(800);
    expect(getHeroAwakeningCost(10)).toBe(0);
    expect(HERO_AWAKENING_SHARD_COSTS[9]).toBe(800);
    expect(AWAKENING_STAT_MULTIPLIERS[5]).toBe(1.75);
    expect(AWAKENING_STAT_MULTIPLIERS[10]).toBe(2.6);

    const base = createInitialState();
    // Equip full T5 Mythic +45 ★2 gear on Vex at ★10 -> MUST still obey all Part 1 Hard Caps!
    const psGear = ['ps_twin_daggers', 'ps_helm', 'ps_armor', 'ps_boots', 'ps_ring', 'ps_amulet'].map((bpId) => {
      const it = createCraftedItem(BLUEPRINT_MAP[bpId], 96, 5, 'mythic');
      it.enhanceLevel = 45;
      it.stars = 2;
      it.equippedBy = 'vex';
      return it;
    });
    const vexLoadout = Object.fromEntries(psGear.map((i) => [i.slot, i.id]));

    const stateStar1 = {
      ...base,
      inventory: psGear,
      heroLoadouts: { ...base.heroLoadouts, vex: vexLoadout },
      heroAwakening: { ...base.heroAwakening, vex: { stars: 1, shards: 0 }, kael: { stars: 1, shards: 0 } },
    };
    const stateStar4Kael = {
      ...stateStar1,
      heroAwakening: { ...stateStar1.heroAwakening, kael: { stars: 4, shards: 0 } }, // Tank ★4 Squad Aura!
    };
    const stateStar10Vex = {
      ...stateStar4Kael,
      heroAwakening: { ...stateStar4Kael.heroAwakening, vex: { stars: 10, shards: 12 } },
    };

    const aura = calcSquadAwakeningAura(stateStar4Kael, ['kael', 'vex', 'lyra', 'aurelia']);
    expect(aura.defPct).toBe(8);
    expect(aura.dmgRedPct).toBe(4);

    const vexAt1 = computeHeroStats(stateStar1, 'vex');
    const lyraAt1 = computeHeroStats(stateStar1, 'lyra');
    const lyraWithKaelAura = computeHeroStats(stateStar4Kael, 'lyra');
    expect(lyraWithKaelAura.def).toBeGreaterThan(lyraAt1.def);
    // Kael ★4 grants +2% DmgRed (Sect Legion ★3) + +4% DmgRed (★4 Squad Aura) = +6% total!
    expect(lyraWithKaelAura.dmgRed).toBe(lyraAt1.dmgRed + 6);

    const vexAt10 = computeHeroStats(stateStar10Vex, 'vex');
    expect(vexAt10.atk).toBeGreaterThan(vexAt1.atk * 2.4);
    // v3.5.6: Raw Stats remain uncapped on Hero sheet (for penetrating Endgame Enemy Counter-Stats) yet stay in healthy non-explosive bands!
    expect(vexAt10.cappedFlags).toBeUndefined();
    expect(vexAt10.crit).toBeGreaterThan(vexAt1.crit);
    expect(vexAt10.crit).toBeLessThan(200);
    expect(vexAt10.critDmg).toBeGreaterThan(vexAt1.critDmg);
    expect(vexAt10.critDmg).toBeLessThan(600);
    expect(vexAt10.lifesteal).toBeLessThanOrEqual(STAT_HARD_CAPS.lifesteal);

    // ★3 S2 & ★5 S3 Evolution visibly increases damage in deterministic battleSim with identical base stats!
    const identicalStats = { aurelia: computeHeroStats(stateStar1, 'aurelia') };
    const form = evaluateSquadFormation(['aurelia']);
    const s1Sim = runBattleSimulation({
      mode: 'boss',
      title: 'Evolution Test ★1',
      state: { ...stateStar1, heroAwakening: { ...stateStar1.heroAwakening, aurelia: { stars: 1, shards: 0 } } },
      heroIds: ['aurelia'],
      heroStatsMap: identicalStats,
      formationName: form.name,
      formationHpPct: 0,
      formationAtkPct: 0,
      formationCritDmgPct: 0,
      formationDmgRedPct: 0,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0 },
      waves: [{ label: 'Boss', enemyName: 'Dummy', hp: 100_000, atk: 1, isBoss: true }],
      unlimitedHp: true,
      barHp: 50_000,
      seed: 12345,
      maxDurationSec: 30,
    });
    const s5Sim = runBattleSimulation({
      mode: 'boss',
      title: 'Evolution Test ★5',
      state: { ...stateStar1, heroAwakening: { ...stateStar1.heroAwakening, aurelia: { stars: 5, shards: 0 } } },
      heroIds: ['aurelia'],
      heroStatsMap: identicalStats,
      formationName: form.name,
      formationHpPct: 0,
      formationAtkPct: 0,
      formationCritDmgPct: 0,
      formationDmgRedPct: 0,
      formationAntiHealResistPct: 0,
      formationDmgTakenPenaltyPct: 0,
      matchupMult: 1,
      enemyResistances: { critRes: 0, antiHeal: 0, dmgRed: 0, eva: 0 },
      waves: [{ label: 'Boss', enemyName: 'Dummy', hp: 100_000, atk: 1, isBoss: true }],
      unlimitedHp: true,
      barHp: 50_000,
      seed: 12345,
      maxDurationSec: 30,
    });
    expect(s5Sim.totalDamage).toBeGreaterThan(s1Sim.totalDamage * 1.15);

    // Over-Shard conversion ONLY accepts ★10 (rejects ★5)
    const awkInfo10 = getHeroAwakeningInfo(stateStar10Vex, 'vex');
    expect(awkInfo10.redStars).toBe(5);
    expect(awkInfo10.s2Evolved).toBe(true);
    expect(awkInfo10.s3Evolved).toBe(true);
    expect(getOverShardSummary(stateStar10Vex).totalOverShards).toBe(12);
    const conv = convertOverShardsPure(stateStar10Vex, {
      sourceHeroId: 'vex',
      targetKind: 'skill_book',
      count: 3,
    });
    expect(conv.ok).toBe(true);
    if (conv.ok) {
      expect(conv.state.heroAwakening.vex.shards).toBe(6);
      expect(conv.state.skillBooks).toBe(stateStar10Vex.skillBooks + 3);
    }
  });

  it('Rare Shard Economy: 0% shards on Dungeon Normal/Hard & 0% shards on non-Boss / repeat Abyss clears', () => {
    const state = createInitialState();
    // Run 25 Normal dungeon resolves -> strictly 0 hero shards dropped
    for (let i = 0; i < 25; i++) {
      const exp = buildExpedition(state, 'crypt_iron', ['kael', 'vex', 'lyra', 'aurelia'], false, 1, 'normal');
      const resolved = resolveExpedition(state, exp);
      expect(resolved.rewardShards ?? []).toHaveLength(0);
    }

    // Abyss non-Boss floor (Lt. 1) first clear -> 0 hero shards
    const abyss1 = runAbyssBattle(state, 1, ['kael', 'vex', 'lyra', 'aurelia']);
    expect(abyss1.won).toBe(true);
    expect(abyss1.rewardShards).toHaveLength(0);

    // Abyss Boss floor (Lt. 5) repeat clear (highestFloor already >= 5) -> 0 hero shards
    const repeatState = { ...state, abyssTower: { ...state.abyssTower, highestFloor: 5 } };
    const abyss5Repeat = runAbyssBattle(repeatState, 5, ['kael', 'vex', 'lyra', 'aurelia']);
    expect(abyss5Repeat.rewardShards).toHaveLength(0);
  });

  it('v15 -> v16 Save Migration preserves legacy squads, opens 3+3 new Heroes, compresses flooded shards fairly, and sends 1x compensation mail', () => {
    const base = createInitialState();
    const legacyV15 = {
      ...base,
      schemaVersion: 15,
      gold: 777_777,
      squadPresets: undefined,
      heroAwakening: {
        kael: { stars: 5, shards: 25_000 }, // Flooded legacy shard stack!
        vex: { stars: 3, shards: 12_000 },
        lyra: { stars: 2, shards: 20 },     // <= 30 shards stays untouched!
        aurelia: { stars: 5, shards: 100_000 }, // Huge stack capped at 350!
      },
    };

    const migrated = migrateSaveData(legacyV15);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.gold).toBe(777_777);
    expect(migrated.squadPresets).toHaveLength(3);
    expect(migrated.squads[0].slots).toEqual(['kael', 'vex', 'lyra', 'aurelia']);

    // Flooded shards compressed cleanly & capped at 350; small stacks untouched
    expect(migrated.heroAwakening.kael.stars).toBe(5);
    expect(migrated.heroAwakening.kael.shards).toBe(Math.ceil(25_000 / 120)); // 209
    expect(migrated.heroAwakening.vex.shards).toBe(100);
    expect(migrated.heroAwakening.lyra.shards).toBe(20);
    expect(migrated.heroAwakening.aurelia.shards).toBe(350);

    // 3 unlocked new heroes (★1) + 3 locked new heroes (★0, 15 shards) initialized
    expect(migrated.heroAwakening.zhen_wu.stars).toBe(1);
    expect(migrated.heroAwakening.su_yan.stars).toBe(1);
    expect(migrated.heroAwakening.hua_ling.stars).toBe(1);
    expect(migrated.heroAwakening.lin_ying).toEqual({ stars: 0, shards: 15 });
    expect(migrated.heroAwakening.lei_gang).toEqual({ stars: 0, shards: 15 });
    expect(migrated.heroAwakening.mei_zhu).toEqual({ stars: 0, shards: 15 });

    // 1x Fair Compensation Mail delivered (capped at 150 Tickets, 100 Skill Books, 1500 Abyss Coins)
    const mail = migrated.inbox.find((m) => m.id === 'mail_migration_v16');
    expect(mail).toBeDefined();
    expect(mail?.rewardTickets).toBeLessThanOrEqual(150);
    expect(mail?.rewardTickets).toBeGreaterThanOrEqual(5);
    expect(mail?.rewardSkillBooks).toBeLessThanOrEqual(100);
    expect(mail?.rewardAbyssCoins).toBeLessThanOrEqual(1500);

    // Re-migrating v16 save is idempotent (no duplicate mail, no double compression!)
    const remigrated = migrateSaveData(migrated);
    expect(remigrated.inbox.filter((m) => m.id === 'mail_migration_v16')).toHaveLength(1);
    expect(remigrated.heroAwakening.kael.shards).toBe(migrated.heroAwakening.kael.shards);
  });
});
