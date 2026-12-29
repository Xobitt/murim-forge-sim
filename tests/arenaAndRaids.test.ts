import { describe, expect, it } from 'vitest';
import {
  ARENA_LEAGUES,
  BLUEPRINT_MAP,
  WEEKLY_RAID_MILESTONES,
  buyArenaTicketPure,
  buyExchangeShopItemPure,
  claimAllWeeklyRaidMilestonesPure,
  claimArenaDailySalaryPure,
  computeHeroStats,
  createCraftedItem,
  createInitialState,
  ensureArenaResetPure,
  ensureRaidsResetPure,
  evaluateSquadFormation,
  fightArenaOpponentPure,
  generateArenaOpponentsPure,
  getArenaLeague,
  getDailyRaidRemainingTickets,
  getHeroSkillLevels,
  runDailyRaidPure,
  runPvpBattleSimulation,
  runWeeklyRaidRelayPure,
} from '../src/core/engine';
import { services } from '../src/services';
import type { HeroComputedStats } from '../src/core/types';

function equipStarterSquad(state: ReturnType<typeof createInitialState>, enhanceLv = 12) {
  const sq1 = state.squads[0].heroIds;
  sq1.forEach((hid) => {
    const sword = createCraftedItem(BLUEPRINT_MAP.ca_weapon, 92, 4, 'legendary');
    sword.enhanceLevel = enhanceLv;
    sword.equippedBy = hid;
    const armor = createCraftedItem(BLUEPRINT_MAP.ca_armor, 90, 4, 'legendary');
    armor.enhanceLevel = enhanceLv;
    armor.equippedBy = hid;
    state.inventory.push(sword, armor);
    state.heroLoadouts[hid] = { weapon: sword.id, armor: armor.id };
  });
}

describe('v3.5 Part 2: 4v4 PvP BattleSim, Murim Arena, Arena Coin Shop & Daily/Weekly Raids', () => {
  it('runPvpBattleSimulation is 100% deterministic for identical seed and produces BattleReportModal metrics', () => {
    const state = createInitialState();
    equipStarterSquad(state, 10);
    const heroIds = state.squads[0].heroIds;
    const statsMap: Record<string, HeroComputedStats> = {};
    const skillsMap: Record<string, [number, number, number]> = {};
    heroIds.forEach((hid) => {
      statsMap[hid] = computeHeroStats(state, hid);
      skillsMap[hid] = getHeroSkillLevels(state, hid);
    });
    const form = evaluateSquadFormation(heroIds);
    const opps = generateArenaOpponentsPure(1000, 6000, 42);
    const opp = opps[0];
    const oppForm = evaluateSquadFormation(opp.heroIds);

    const spec = {
      title: 'Test 4v4',
      attacker: {
        name: 'Bengkel Uji',
        heroIds,
        heroStatsMap: statsMap,
        skillLevels: skillsMap,
        formationName: form.name,
        formationHpPct: form.hpPct,
        formationAtkPct: form.atkPct,
        formationCritDmgPct: form.critDmgPct,
        formationDmgRedPct: form.dmgRedPct,
        formationAntiHealResistPct: form.antiHealResistPct,
        formationDmgTakenPenaltyPct: form.dmgTakenPenaltyPct,
        artifactId: 'furnace_dragon' as const,
        artifactLevel: 3,
      },
      defender: {
        name: opp.sectName,
        heroIds: opp.heroIds,
        heroStatsMap: opp.heroStatsMap,
        skillLevels: opp.skillLevels,
        formationName: oppForm.name,
        formationHpPct: oppForm.hpPct,
        formationAtkPct: oppForm.atkPct,
        formationCritDmgPct: oppForm.critDmgPct,
        formationDmgRedPct: oppForm.dmgRedPct,
        formationAntiHealResistPct: oppForm.antiHealResistPct,
        formationDmgTakenPenaltyPct: oppForm.dmgTakenPenaltyPct,
        artifactId: opp.artifactId,
        artifactLevel: 2,
      },
      seed: 123456,
    };

    const r1 = runPvpBattleSimulation(spec);
    const r2 = runPvpBattleSimulation(spec);
    expect(r1).toEqual(r2);
    expect(r1.mode).toBe('arena');
    expect(r1.heroSummaries).toHaveLength(4);
    expect(r1.totalDamage).toBeGreaterThan(0);
    expect(r1.durationSec).toBeGreaterThan(0);
    expect(r1.durationSec).toBeLessThanOrEqual(60);
    expect(r1.timelineEvents.length).toBeGreaterThanOrEqual(2);
  });

  it('Murim Arena handles 6 leagues, ticket spend/buy, daily salary, and Arena Coin Exchange Shop purchases', () => {
    expect(ARENA_LEAGUES).toHaveLength(6);
    expect(getArenaLeague(1000).id).toBe('bronze');
    expect(getArenaLeague(1300).id).toBe('gold');
    expect(getArenaLeague(2200).id).toBe('emperor');

    const dk = '2026-05-05';
    const wk = '2026-W19';
    let state = ensureArenaResetPure(createInitialState(), dk);
    state.jadeCurrency = 100;
    equipStarterSquad(state, 15);

    const opps = services.arena.getOpponents(state.arena.rating, 8000, state.arena.refreshSeed);
    expect(opps).toHaveLength(3);
    expect(opps[0].heroIds).toHaveLength(4);

    // Fight easiest opponent
    const fight = fightArenaOpponentPure(state, opps[0], dk, wk, 999);
    expect(fight.ok).toBe(true);
    if (!fight.ok) return;
    expect(fight.state.arena.ticketsLeft).toBe(4);
    expect(fight.coinsGained).toBeGreaterThanOrEqual(10);
    expect(fight.state.arenaCoins).toBe(fight.coinsGained);
    state = fight.state;

    // Claim daily league salary
    const sal = claimArenaDailySalaryPure(state, dk);
    expect(sal.ok).toBe(true);
    if (!sal.ok) return;
    expect(sal.jadeGained).toBeGreaterThanOrEqual(20);
    expect(sal.coinsGained).toBeGreaterThanOrEqual(40);
    state = sal.state;

    // Second salary claim on same day fails
    expect(claimArenaDailySalaryPure(state, dk).ok).toBe(false);

    // Buy +1 extra Arena ticket for 20 Jade
    const jadeBeforeBuy = state.jadeCurrency;
    const buyTick = buyArenaTicketPure(state, dk);
    expect(buyTick.ok).toBe(true);
    if (!buyTick.ok) return;
    expect(buyTick.state.jadeCurrency).toBe(jadeBeforeBuy - 20);
    expect(buyTick.state.arena.ticketsLeft).toBe(5);
    state = buyTick.state;

    // Spend Arena Coins in Exchange Shop (e.g., 3x Kitab Jurus for 60 Koin Arena)
    const booksBefore = state.skillBooks;
    const coinsBefore = state.arenaCoins;
    expect(coinsBefore).toBeGreaterThanOrEqual(60);
    const shopRes = buyExchangeShopItemPure(state, 'ex_arena_skill_book', { todayKey: dk });
    expect(shopRes.ok).toBe(true);
    if (!shopRes.ok) return;
    expect(shopRes.state.skillBooks).toBe(booksBefore + 3);
    expect(shopRes.state.arenaCoins).toBe(coinsBefore - 60);
  });

  it('Daily Specialist Raids enforce 2 tickets/room, unlock Sweep after 1st win, and reset daily while keeping cleared tiers', () => {
    const dk1 = '2026-05-05';
    const dk2 = '2026-05-06';
    const wk = '2026-W19';
    let state = ensureRaidsResetPure(createInitialState(), dk1, wk);
    equipStarterSquad(state, 12);

    // Cannot sweep before clearing T1
    const earlySweep = runDailyRaidPure(state, 'gold_vault', 1, 1, dk1, wk, { sweep: true });
    expect(earlySweep.ok).toBe(false);

    // Win T1 live battle
    const win1 = runDailyRaidPure(state, 'gold_vault', 1, 1, dk1, wk, { sweep: false, seed: 101 });
    expect(win1.ok).toBe(true);
    if (!win1.ok) return;
    expect(win1.won).toBe(true);
    expect(win1.goldGained).toBe(6_000);
    expect(win1.state.raids.dailyClearedMaxTier.gold_vault).toBe(1);
    expect(getDailyRaidRemainingTickets(win1.state, 'gold_vault', dk1)).toBe(1);
    state = win1.state;

    // Now Sweep T1 using 2nd ticket
    const sweep1 = runDailyRaidPure(state, 'gold_vault', 1, 1, dk1, wk, { sweep: true });
    expect(sweep1.ok).toBe(true);
    if (!sweep1.ok) return;
    expect(sweep1.swept).toBe(true);
    expect(sweep1.goldGained).toBe(6_000);
    expect(getDailyRaidRemainingTickets(sweep1.state, 'gold_vault', dk1)).toBe(0);
    state = sweep1.state;

    // 3rd run on same day blocked
    expect(runDailyRaidPure(state, 'gold_vault', 1, 1, dk1, wk, { sweep: true }).ok).toBe(false);

    // Daily rollover resets tickets to 2/2 while KEEPING cleared T1 Sweep unlocked!
    const nextDay = ensureRaidsResetPure(state, dk2, wk);
    expect(getDailyRaidRemainingTickets(nextDay, 'gold_vault', dk2)).toBe(2);
    expect(nextDay.raids.dailyClearedMaxTier.gold_vault).toBe(1);
    const nextDaySweep = runDailyRaidPure(nextDay, 'gold_vault', 1, 1, dk2, wk, { sweep: true });
    expect(nextDaySweep.ok).toBe(true);
  });

  it('Weekly 3-Squad Relay Raid sums Phase 1+2+3 damage, claims Milestones, and resets on new weekKey', () => {
    const dk = '2026-05-05';
    const wk1 = '2026-W19';
    const wk2 = '2026-W20';
    let state = ensureRaidsResetPure(createInitialState(), dk, wk1);

    // Unlock all 3 squads and give every Hero T5 Mythic gear so all 3 phases produce substantial scores
    state.squads = state.squads.map((sq) => ({ ...sq, unlocked: true }));
    state.squads.forEach((sq) => {
      sq.heroIds.forEach((hid) => {
        const w = createCraftedItem(BLUEPRINT_MAP.ps_weapon, 96, 5, 'mythic');
        w.enhanceLevel = 30;
        w.stars = 1;
        w.equippedBy = hid;
        const a = createCraftedItem(BLUEPRINT_MAP.ps_armor, 96, 5, 'mythic');
        a.enhanceLevel = 30;
        a.stars = 1;
        a.equippedBy = hid;
        state.inventory.push(w, a);
        state.heroLoadouts[hid] = { weapon: w.id, armor: a.id };
      });
    });

    const relay = runWeeklyRaidRelayPure(state, dk, wk1, 777);
    expect(relay.ok).toBe(true);
    if (!relay.ok) return;
    expect(relay.phaseDamages[1]).toBeGreaterThan(0);
    expect(relay.phaseDamages[2]).toBeGreaterThan(0);
    expect(relay.phaseDamages[3]).toBeGreaterThan(0);
    expect(relay.runTotalDamage).toBe(relay.phaseDamages[1] + relay.phaseDamages[2] + relay.phaseDamages[3]);
    expect(relay.bestTotalDamage).toBe(relay.runTotalDamage);
    expect(relay.state.raids.weeklyAttemptsUsed).toBe(1);
    state = relay.state;

    // Ensure at least milestone 1 is unlocked & claimable
    expect(state.raids.weeklyBestTotalDamage).toBeGreaterThanOrEqual(WEEKLY_RAID_MILESTONES[0].scoreThreshold);
    const jadeBefore = state.jadeCurrency;
    const msRes = claimAllWeeklyRaidMilestonesPure(state, dk, wk1);
    expect(msRes.claimedCount).toBeGreaterThanOrEqual(1);
    expect(msRes.jadeGained).toBeGreaterThanOrEqual(50);
    expect(msRes.state.jadeCurrency).toBe(jadeBefore + msRes.jadeGained);

    // Next week resets weekly attempts, scores, and milestones cleanly
    const rolled = ensureRaidsResetPure(msRes.state, '2026-05-12', wk2);
    expect(rolled.raids.weeklyAttemptsUsed).toBe(0);
    expect(rolled.raids.weeklyBestTotalDamage).toBe(0);
    expect(rolled.raids.claimedWeeklyMilestones).toEqual([]);
  });
});
