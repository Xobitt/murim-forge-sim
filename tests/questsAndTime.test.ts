import { describe, expect, it } from 'vitest';
import {
  DAILY_ACTIVITY_MILESTONES,
  WEEKLY_ACTIVITY_MILESTONES,
  claimActivityMilestonePure,
  claimAllQuestsPure,
  claimGoldExchangePure,
  claimQuestRewardPure,
  createInitialState,
  ensureQuestsResetPure,
  getGoldExchangeBaseUnit,
  getGoldExchangeOffersPure,
  getGoldExchangeScaleMetaPure,
  getQuestClaimableCountsPure,
  hasFreeGoldExchangeAvailable,
  incrementQuestProgressPure,
} from '../src/core/engine';
import { services } from '../src/services';

describe('v3.5 Part 1: ITimeService, Jade->Gold Exchange, and Daily/Weekly Quests', () => {
  it('localTimeService computes valid daily/weekly keys and positive reset countdowns', () => {
    const monNoon = new Date(2026, 4, 4, 12, 0, 0).getTime(); // Mon 2026-05-04 12:00
    const sunLate = new Date(2026, 4, 10, 23, 0, 0).getTime(); // Sun 2026-05-10 23:00
    const nextMon = new Date(2026, 4, 11, 0, 5, 0).getTime(); // Mon 2026-05-11 00:05

    expect(services.time.getDailyKey(monNoon)).toBe('2026-05-04');
    expect(services.time.getWeeklyKey(monNoon)).toBe(services.time.getWeeklyKey(sunLate));
    expect(services.time.getWeeklyKey(nextMon)).not.toBe(services.time.getWeeklyKey(sunLate));
    expect(services.time.getWeeklyKey(monNoon)).toMatch(/^\d{4}-W\d{2}$/);

    const msDaily = services.time.getMsUntilDailyReset(monNoon);
    expect(msDaily).toBeGreaterThan(11 * 3600 * 1000);
    expect(msDaily).toBeLessThanOrEqual(12 * 3600 * 1000);

    const msWeekly = services.time.getMsUntilWeeklyReset(sunLate);
    expect(msWeekly).toBeGreaterThan(30 * 60 * 1000);
    expect(msWeekly).toBeLessThanOrEqual(60 * 60 * 1000);
  });

  it('Rep-scaled Jade->Gold Exchange supports free 0-Jade subsidy, paid packs, daily quota, and daily reset', () => {
    let state = createInitialState();
    state.reputation = 1450; // Rep Lv.12
    state.jadeCurrency = 120;
    const day1 = '2026-05-04';
    const day2 = '2026-05-05';

    const offersLv1 = getGoldExchangeOffersPure(1);
    const offersLv12 = getGoldExchangeOffersPure(12);
    expect(offersLv1).toHaveLength(4);
    expect(offersLv1[0].goldAmount).toBe(getGoldExchangeBaseUnit(1));
    expect(offersLv12[0].goldAmount).toBeGreaterThan(offersLv1[0].goldAmount * 20);
    expect(hasFreeGoldExchangeAvailable(state, day1)).toBe(true);

    // Claim free daily subsidy
    const freeRes = claimGoldExchangePure(state, 'ge_free', day1);
    expect(freeRes.ok).toBe(true);
    if (!freeRes.ok) return;
    expect(freeRes.jadeSpent).toBe(0);
    expect(freeRes.goldGained).toBe(offersLv12[0].goldAmount);
    state = freeRes.state;
    expect(hasFreeGoldExchangeAvailable(state, day1)).toBe(false);

    // Second free claim on same day fails
    const freeAgain = claimGoldExchangePure(state, 'ge_free', day1);
    expect(freeAgain.ok).toBe(false);

    // Paid pack deducts Jade & grants 3x baseUnit
    const paidRes = claimGoldExchangePure(state, 'ge_small', day1);
    expect(paidRes.ok).toBe(true);
    if (!paidRes.ok) return;
    expect(paidRes.jadeSpent).toBe(20);
    expect(paidRes.state.jadeCurrency).toBe(100);
    expect(paidRes.goldGained).toBe(offersLv12[1].goldAmount);
    state = paidRes.state;

    // Insufficient Jade fails cleanly
    const tooExpensive = claimGoldExchangePure(state, 'ge_imperial', day1);
    expect(tooExpensive.ok).toBe(false);

    // Next day resets daily quota
    expect(hasFreeGoldExchangeAvailable(state, day2)).toBe(true);
    const nextDayFree = claimGoldExchangePure(state, 'ge_free', day2);
    expect(nextDayFree.ok).toBe(true);
  });

  it('v3.5.3 Gold Exchange scales with BOTH Rep Level and Abyss Floor at identical Jade cost, with unlimited Standard pack xN', () => {
    const offersRep1Ab0 = getGoldExchangeOffersPure(1, 0);
    const offersRep10Ab0 = getGoldExchangeOffersPure(10, 0);
    const offersRep10Ab100 = getGoldExchangeOffersPure(10, 100);

    // Jade prices NEVER increase when Rep or Abyss increases
    expect(offersRep1Ab0.map((o) => o.jadeCost)).toEqual([0, 20, 80, 240]);
    expect(offersRep10Ab0.map((o) => o.jadeCost)).toEqual([0, 20, 80, 240]);
    expect(offersRep10Ab100.map((o) => o.jadeCost)).toEqual([0, 20, 80, 240]);

    // Gold scales up with Rep AND adds +150% at Abyss Floor 100
    expect(offersRep10Ab0[1].goldAmount).toBeGreaterThan(offersRep1Ab0[1].goldAmount * 15);
    expect(offersRep10Ab100[1].goldAmount).toBe(Math.round(getGoldExchangeBaseUnit(10, 100)) * 3);
    expect(offersRep10Ab100[1].goldAmount).toBeCloseTo(offersRep10Ab0[1].goldAmount * 2.5, -2);

    // Next-level preview metadata is positive and transparent
    const meta = getGoldExchangeScaleMetaPure(10, 100);
    expect(meta.abyssBonusPct).toBe(150);
    expect(meta.nextRepDeltaPct).toBeGreaterThan(30);
    expect(meta.nextRepStandardGain).toBeGreaterThan(0);
    expect(meta.nextAbyss10DeltaPct).toBeGreaterThan(0);

    // Standard pack (ge_small) is unlimited & supports count > 1 in O(1)
    expect(offersRep10Ab100[1].isUnlimited).toBe(true);
    expect(offersRep10Ab100[3].dailyLimit).toBe(5); // Brankas Kaisar 5/hari

    let state = createInitialState();
    state.reputation = 950;
    state.abyssTower.highestFloor = 100;
    state.jadeCurrency = 1000;
    const day = '2026-06-01';

    const buy25 = claimGoldExchangePure(state, 'ge_small', day, 25);
    expect(buy25.ok).toBe(true);
    if (!buy25.ok) return;
    expect(buy25.quantity).toBe(25);
    expect(buy25.jadeSpent).toBe(500);
    expect(buy25.goldGained).toBe(buy25.offer.goldAmount * 25);
    expect(buy25.state.jadeCurrency).toBe(500);
    state = buy25.state;

    // Can still buy 20 more on the exact same day (no daily cap on ge_small!)
    const buy20More = claimGoldExchangePure(state, 'ge_small', day, 20);
    expect(buy20More.ok).toBe(true);
    if (!buy20More.ok) return;
    expect(buy20More.state.jadeCurrency).toBe(100);
    expect(buy20More.state.goldExchange.claims.ge_small).toBe(45);
  });

  it('Daily Quests & 20-100 Activity Bar award 200 Giok + 4 Relic Tickets and feed Weekly daily_100 quest', () => {
    const dk = '2026-05-04';
    const wk = '2026-W19';
    let state = ensureQuestsResetPure(createInitialState(), dk, wk);
    const startJade = state.jadeCurrency;
    const startTickets = state.relicChest.tickets;

    expect(state.dailyMissions.missions).toHaveLength(8);
    expect(state.weeklyQuests.quests).toHaveLength(6);

    // Complete 5 different daily quests (5 × 20 = 100 Activity Points)
    state = incrementQuestProgressPure(state, 'forge', 5, dk, wk);
    state = incrementQuestProgressPure(state, 'enhance', 5, dk, wk);
    state = incrementQuestProgressPure(state, 'dungeon', 3, dk, wk);
    state = incrementQuestProgressPure(state, 'abyss', 1, dk, wk);
    state = incrementQuestProgressPure(state, 'world_boss', 1, dk, wk);

    const counts = getQuestClaimableCountsPure(state, dk, wk);
    expect(counts.daily).toBe(5);

    const allRes = claimAllQuestsPure(state, dk, wk);
    expect(allRes.claimedQuests).toBe(5);
    expect(allRes.claimedMilestones).toBe(DAILY_ACTIVITY_MILESTONES.length);
    expect(allRes.jadeGained).toBe(200);
    expect(allRes.ticketsGained).toBe(4);
    expect(allRes.state.dailyActivityPoints).toBe(100);
    expect(allRes.state.jadeCurrency).toBe(startJade + 200);
    expect(allRes.state.relicChest.tickets).toBe(startTickets + 4);
    expect(allRes.state.transferScrolls).toBe(state.transferScrolls + 1);
    expect(allRes.state.skillBooks).toBe(state.skillBooks + 2);
    expect(allRes.state.consumables.reforgeCrystal).toBe(state.consumables.reforgeCrystal + 2);

    // Daily 100-pt milestone must automatically increment Weekly 'daily_100' quest to 1/3!
    const wDaily100 = allRes.state.weeklyQuests.quests.find((q) => q.questEvent === 'daily_100');
    expect(wDaily100?.progress).toBe(1);
  });

  it('Weekly Quests & 25-100 Activity Bar award 800 Giok + 13 Tickets + 2 Star Seals and reset on new weekKey', () => {
    const dk = '2026-05-04';
    const wk1 = '2026-W19';
    const wk2 = '2026-W20';
    let state = ensureQuestsResetPure(createInitialState(), dk, wk1);
    const startJade = state.jadeCurrency;
    const startTickets = state.relicChest.tickets;
    const startSeals = state.consumables.starSeal;

    // Complete 4 weekly quests (4 × 25 = 100 Weekly Activity Points)
    state = incrementQuestProgressPure(state, 'forge', 40, dk, wk1);
    state = incrementQuestProgressPure(state, 'enhance', 30, dk, wk1);
    state = incrementQuestProgressPure(state, 'ascension', 5, dk, wk1);
    state = incrementQuestProgressPure(state, 'world_boss', 5, dk, wk1);

    // Claim the 4 weekly quests individually
    for (const q of state.weeklyQuests.quests.filter((x) => x.progress >= x.target)) {
      const r = claimQuestRewardPure(state, 'weekly', q.id, dk, wk1);
      expect(r.ok).toBe(true);
      if (r.ok) state = r.state;
    }
    expect(state.weeklyActivityPoints).toBe(100);

    // Claim all 4 weekly activity chests (25/50/75/100)
    for (const ms of WEEKLY_ACTIVITY_MILESTONES) {
      const r = claimActivityMilestonePure(state, 'weekly', ms.threshold, dk, wk1);
      expect(r.ok).toBe(true);
      if (r.ok) state = r.state;
    }
    expect(state.jadeCurrency).toBe(startJade + 800);
    expect(state.relicChest.tickets).toBe(startTickets + 13);
    expect(state.consumables.starSeal).toBe(startSeals + 2);

    // Rollover to new day + new week resets everything cleanly
    const rolled = ensureQuestsResetPure(state, '2026-05-11', wk2);
    expect(rolled.dailyActivityPoints).toBe(0);
    expect(rolled.claimedDailyMilestones).toEqual([]);
    expect(rolled.weeklyActivityPoints).toBe(0);
    expect(rolled.claimedWeeklyMilestones).toEqual([]);
    expect(rolled.weeklyQuests.weekKey).toBe(wk2);
    expect(rolled.weeklyQuests.quests.every((q) => q.progress === 0 && !q.claimed)).toBe(true);
  });
});
