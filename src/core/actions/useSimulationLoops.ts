import { useEffect } from 'react';
import { audioEngine } from '../audio';
import {
  EVENT_MAP,
  MARKET_EVENTS,
  POTION_MAP,
  addForgePassXp,
  advanceDailyMission,
  buildExpedition,
  generateBlackMarketOffers,
  generateCustomer,
  getSalvageYield,
  getShopOfferPrice,
  getTotalRosterCp,
  resolveExpedition,
  runAbyssBattle,
} from '../engine';
import { services } from '../../services';
import { MARKET_REFRESH_MS, generateMarketListings, tickMarketListings } from '../../services/local/auctionService';
import type { BuffPotionId, GameState, MaterialId } from '../types';
import type { ActionDeps } from './types';

const RARITY_RANK: Record<string, number> = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };

interface LoopOptions {
  deps: ActionDeps;
  claimAllInternal: (prev: GameState) => { next: GameState; count: number; goldGained: number };
  autoShop: boolean;
  autoClimbAbyss: boolean;
}

export function useSimulationLoops({ deps, claimAllInternal, autoShop, autoClimbAbyss }: LoopOptions): void {
  const { setState, pushToast } = deps;

  // Main 1s simulation tick
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      let batchToastMsg: string | null = null;

      setState((prev) => {
        let changed = false;
        let next = prev;

        if (next.expeditions.some((e) => !e.completed && now >= e.startedAt + e.durationMs)) {
          changed = true;
          next = {
            ...next,
            expeditions: next.expeditions.map((e) =>
              !e.completed && now >= e.startedAt + e.durationMs ? resolveExpedition(next, e) : e,
            ),
          };
        }

        // Parallel Multi-Squad Auto-Raid Loop
        next.squads.forEach((sq) => {
          if (!sq.unlocked || !sq.autoRaid) return;
          const completed = next.expeditions.filter((e) => e.completed && (e.squadId ?? 1) === sq.id);
          if (completed.length > 0) {
            changed = true;
            const nextMats = { ...next.materials };
            const nextCleared = { ...next.clearedDungeons };
            const nextAwk = { ...next.heroAwakening };
            let nextGems = [...next.gems];
            let nextTickets = next.relicChest.tickets;
            let goldSum = 0;
            let matCount = 0;
            let shardCount = 0;
            let gemCount = 0;

            completed.forEach((exp) => {
              goldSum += exp.rewardGold ?? 0;
              (Object.entries(exp.rewardMaterials ?? {}) as [MaterialId, number][]).forEach(([k, v]) => {
                nextMats[k] = (nextMats[k] ?? 0) + v;
                matCount += v;
              });
              if (exp.won) nextCleared[exp.dungeonId] = (nextCleared[exp.dungeonId] ?? 0) + 1;
              (exp.rewardShards ?? []).forEach((sh) => {
                const cur = nextAwk[sh.heroId] ?? { stars: 1, shards: 0 };
                nextAwk[sh.heroId] = { ...cur, shards: cur.shards + sh.amount };
                shardCount += sh.amount;
              });
              if (exp.rewardGems?.length) {
                nextGems = [...exp.rewardGems, ...nextGems];
                gemCount += exp.rewardGems.length;
              }
              nextTickets += exp.rewardTickets ?? 0;
            });

            next = {
              ...next,
              gold: next.gold + goldSum,
              materials: nextMats,
              clearedDungeons: nextCleared,
              heroAwakening: nextAwk,
              gems: nextGems,
              relicChest: { ...next.relicChest, tickets: nextTickets },
              expeditions: next.expeditions.filter((e) => !(e.completed && (e.squadId ?? 1) === sq.id)),
              raidSession: {
                dungeonId: sq.autoRaidDungeonId,
                runs: next.raidSession.runs + completed.length,
                totalGold: next.raidSession.totalGold + goldSum,
                totalMats: next.raidSession.totalMats + matCount,
                totalShards: next.raidSession.totalShards + shardCount,
                totalGems: next.raidSession.totalGems + gemCount,
              },
              stats: { ...next.stats, totalExpeditions: next.stats.totalExpeditions + completed.length },
            };
            next = advanceDailyMission(next, 'expedition', completed.length);
            next = addForgePassXp(next, 28 * completed.length);
          }

          const hasActiveForSquad = next.expeditions.some((e) => !e.completed && (e.squadId ?? 1) === sq.id);
          if (!hasActiveForSquad) {
            const heroIds = sq.heroIds.length > 0 ? sq.heroIds : ['kael', 'vex'];
            let useQi = false;
            const nextPotions = { ...next.potions };
            if (next.automation.autoPotionQi) {
              if ((nextPotions.qi_pill ?? 0) > 0) {
                nextPotions.qi_pill -= 1;
                useQi = true;
              } else if (next.automation.autoRestockPotions && next.gold >= 1080) {
                next = { ...next, gold: next.gold - POTION_MAP.qi_pill.buyPrice };
                useQi = true;
              }
            }
            changed = true;
            next = {
              ...next,
              potions: nextPotions,
              expeditions: [buildExpedition(next, sq.autoRaidDungeonId, heroIds, useQi, sq.id), ...next.expeditions],
            };
          }
        });

        if (next.automation.autoClaim) {
          const res = claimAllInternal(next);
          if (res.count > 0) {
            changed = true;
            next = res.next;
            batchToastMsg = `Auto-Claim: ${res.count} hadiah (+${res.goldGained}g)!`;
          }
        }

        // Daily Monthly Pass mail grant (idempotent: max 1x/calendar day)
        const monthlyCheck = services.billing.grantMonthlyPassDailyMailIfDue(next);
        if (monthlyCheck.granted) {
          changed = true;
          next = monthlyCheck.state;
        }

        (['dragon_elixir', 'luck_elixir', 'merchant_elixir'] as BuffPotionId[]).forEach((pid) => {
          if (!next.automation.autoPotionElixirs[pid]) return;
          if ((next.activeBuffs[pid] ?? 0) > now) return;
          if ((next.potions[pid] ?? 0) > 0) {
            changed = true;
            next = {
              ...next,
              potions: { ...next.potions, [pid]: next.potions[pid] - 1 },
              activeBuffs: { ...next.activeBuffs, [pid]: now + 300_000 },
            };
          } else if (next.automation.autoRestockPotions && next.gold >= 1000 + POTION_MAP[pid].buyPrice) {
            changed = true;
            next = {
              ...next,
              gold: next.gold - POTION_MAP[pid].buyPrice,
              activeBuffs: { ...next.activeBuffs, [pid]: now + 300_000 },
            };
          }
        });

        if (next.auction.listings.some((l) => !l.settled)) {
          const ticked = services.auction.tickListings(next.auction.listings, now);
          if (ticked.newBids.length > 0 || ticked.newlySettled.length > 0) {
            changed = true;
            next = { ...next, auction: { ...next.auction, listings: ticked.listings } };
            ticked.newlySettled.forEach((auc) => {
              const nm = auc.title ?? auc.item?.name ?? 'Item';
              if (auc.sold !== false) {
                services.worldFeed.broadcastEvent({
                  tag: 'Lelang',
                  text: `${auc.highestBidder} ${auc.boughtOut ? 'membeli instan' : 'memenangkan'} ${nm} milik ${prev.workshopName} (${auc.currentBid}g)!`,
                  color: '#c084fc',
                });
              }
            });
          }
        }

        // Seed / refresh Bot Market Listings & simulate counter-bids with 100% outbid refund
        const currentMarket = next.auction.marketListings ?? [];
        const marketRefreshAt = next.auction.marketNextRefreshAt ?? 0;
        if (currentMarket.length === 0 || now >= marketRefreshAt) {
          const keep = currentMarket.filter(
            (m) => (!m.settled && m.playerBidAmount > 0) || (m.settled && !m.claimed && m.highestBidder === next.workshopName),
          );
          const fresh = generateMarketListings(next, Math.max(6, 10 - keep.length), now);
          changed = true;
          next = {
            ...next,
            auction: {
              ...next.auction,
              marketListings: [...keep, ...fresh],
              marketNextRefreshAt: now + MARKET_REFRESH_MS,
            },
          };
        } else if (currentMarket.length > 0) {
          // Auto-replace expired bot listings ~5s after ending so cards never get stuck
          const expiredToReplace = currentMarket.filter(
            (m) => m.settled && !m.claimed && m.highestBidder !== next.workshopName && now >= m.endsAt + 5000,
          );
          let workingMarket = currentMarket;
          if (expiredToReplace.length > 0) {
            const expIds = new Set(expiredToReplace.map((m) => m.id));
            const surviving = currentMarket.filter((m) => !expIds.has(m.id));
            const replacements = generateMarketListings(next, expiredToReplace.length, now);
            workingMarket = [...surviving, ...replacements];
            changed = true;
            next = { ...next, auction: { ...next.auction, marketListings: workingMarket } };
          }

          if (workingMarket.some((m) => !m.settled)) {
            const mt = tickMarketListings(workingMarket, next.workshopName, now);
            let refundSum = 0;
            mt.refunds.forEach((r) => {
              refundSum += r.amount;
            });
            if (refundSum > 0 || mt.wonByPlayer.length > 0 || mt.listings.some((m, idx) => m !== workingMarket[idx])) {
              changed = true;
              next = {
                ...next,
                gold: next.gold + refundSum,
                auction: { ...next.auction, marketListings: mt.listings },
              };
              if (refundSum > 0) {
                batchToastMsg = `Kalah bid! ${refundSum.toLocaleString('id-ID')}g dikembalikan 100%.`;
              }
            }
          }
        }

        if (now >= next.blackMarket.nextRestockAt) {
          changed = true;
          next = {
            ...next,
            blackMarket: { nextRestockAt: now + 3 * 60 * 1000, offers: generateBlackMarketOffers(next.day) },
          };
        }

        const tickedBoss = services.worldBoss.tickBoss(next.worldBoss, now, getTotalRosterCp(next));
        if (tickedBoss !== next.worldBoss) {
          changed = true;
          next = { ...next, worldBoss: tickedBoss };
        }

        if (next.automation.autoSalvage && next.inventory.length > 18) {
          const toSalvage = next.inventory.filter(
            (i) => !i.locked && !i.equippedBy && (i.rarity === 'common' || i.rarity === 'rare'),
          );
          if (toSalvage.length > 0) {
            changed = true;
            const ev = EVENT_MAP[next.eventId] ?? MARKET_EVENTS[0];
            const ids = new Set(toSalvage.map((i) => i.id));
            const nextMats = { ...next.materials };
            toSalvage.forEach((it) => {
              (Object.entries(getSalvageYield(it, ev)) as [MaterialId, number][]).forEach(([k, v]) => {
                nextMats[k] = (nextMats[k] ?? 0) + v;
              });
            });
            next = { ...next, materials: nextMats, inventory: next.inventory.filter((i) => !ids.has(i.id)) };
          }
        }

        return changed ? next : prev;
      });

      if (batchToastMsg) {
        audioEngine.playCoins();
        pushToast(batchToastMsg, 'jade');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [claimAllInternal, pushToast, setState]);

  // Auto-Shop loop
  useEffect(() => {
    if (!autoShop) return;
    const iv = window.setInterval(() => {
      setState((prev) => {
        if (!prev.automation.autoShop || prev.customers.length === 0) return prev;
        const maxRank = RARITY_RANK[prev.automation.autoShopMaxRarity] ?? 2;
        const sellable = prev.inventory.filter(
          (i) => !i.locked && !i.equippedBy && (RARITY_RANK[i.rarity] ?? 9) <= maxRank,
        );
        if (sellable.length === 0) return prev;
        const customer = prev.customers[0];
        const item = sellable.find((i) => i.slot === customer.requestedSlot) ?? sellable[0];

        let priceMult = 1;
        let repGain = item.slot === customer.requestedSlot ? 6 : 2;
        if (prev.automation.autoShopStrategy === 'safe_surcharge' && !customer.surcharged && customer.patience >= 60) {
          priceMult = 1.25;
        } else if (prev.automation.autoShopStrategy === 'reputation') {
          priceMult = 0.85;
          repGain += 5;
        }

        const price = Math.round(getShopOfferPrice(item, customer, prev) * priceMult);
        const remaining = prev.customers.filter((c) => c.id !== customer.id);
        remaining.push(generateCustomer(prev, remaining));

        const nextSales = prev.salesToday + 1;
        const advanceDay = nextSales >= 4;
        const nextDay = advanceDay ? prev.day + 1 : prev.day;

        let next: GameState = {
          ...prev,
          gold: prev.gold + price,
          reputation: prev.reputation + repGain,
          day: nextDay,
          salesToday: advanceDay ? 0 : nextSales,
          eventId: advanceDay ? MARKET_EVENTS[nextDay % MARKET_EVENTS.length].id : prev.eventId,
          inventory: prev.inventory.filter((i) => i.id !== item.id),
          customers: remaining,
          stats: { ...prev.stats, totalSold: prev.stats.totalSold + 1 },
        };
        next = advanceDailyMission(next, 'sell', 1);
        next = addForgePassXp(next, 16);
        return next;
      });
    }, 2500);
    return () => window.clearInterval(iv);
  }, [autoShop, setState]);

  // Auto-Climb Abyss loop
  useEffect(() => {
    if (!autoClimbAbyss) return;
    const iv = window.setInterval(() => {
      let msg: { text: string; tone: 'jade' | 'crimson' } | null = null;
      setState((prev) => {
        if (!prev.automation.autoClimbAbyss) return prev;
        const heroIds = prev.automation.autoRaidHeroIds.length > 0 ? prev.automation.autoRaidHeroIds : ['kael', 'vex'];
        const floor = Math.max(1, prev.abyssTower.currentFloor);
        let useQi = false;
        const nextPotions = { ...prev.potions };
        if (prev.automation.autoPotionQi && (nextPotions.qi_pill ?? 0) > 0) {
          nextPotions.qi_pill -= 1;
          useQi = true;
        }
        const res = runAbyssBattle(prev, floor, heroIds, useQi);
        if (!res.won) {
          msg = { text: `Auto-Climb berhenti di Lantai ${floor} (Kalah).`, tone: 'crimson' };
          return {
            ...prev,
            potions: nextPotions,
            abyssTower: { ...prev.abyssTower, lastRunLog: res.logs },
            automation: { ...prev.automation, autoClimbAbyss: false },
          };
        }
        const nextMats = { ...prev.materials };
        if (res.rewardStones > 0) nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + res.rewardStones;
        if (res.rareMat && res.rareQty) nextMats[res.rareMat] = (nextMats[res.rareMat] ?? 0) + res.rareQty;
        const nextAwk = { ...prev.heroAwakening };
        res.rewardShards.forEach((sh) => {
          const cur = nextAwk[sh.heroId] ?? { stars: 1, shards: 0 };
          nextAwk[sh.heroId] = { ...cur, shards: cur.shards + sh.amount };
        });
        let next: GameState = {
          ...prev,
          gold: prev.gold + res.rewardGold,
          potions: nextPotions,
          materials: nextMats,
          heroAwakening: nextAwk,
          consumables: {
            stabilizer: (prev.consumables.stabilizer ?? 0) + res.rewardStabilizer,
            reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + res.rewardReforge,
            starSeal: (prev.consumables.starSeal ?? 0) + res.rewardStarSeal,
          },
          relicChest: { ...prev.relicChest, tickets: prev.relicChest.tickets + res.rewardTicket },
          abyssTower: {
            highestFloor: Math.max(prev.abyssTower.highestFloor, floor),
            currentFloor: floor + 1,
            lastRunLog: res.logs,
          },
        };
        next = advanceDailyMission(next, 'expedition', 1);
        next = addForgePassXp(next, 24);
        return next;
      });
      if (msg) {
        const m = msg as { text: string; tone: 'jade' | 'crimson' };
        pushToast(m.text, m.tone);
      }
    }, 2200);
    return () => window.clearInterval(iv);
  }, [autoClimbAbyss, pushToast, setState]);
}
