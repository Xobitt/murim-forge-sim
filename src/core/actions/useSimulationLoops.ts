import { useEffect } from 'react';
import { audioEngine } from '../audio';
import {
  AUTO_SALVAGE_INVENTORY_LIMIT,
  BLACK_MARKET_RESTOCK_MS,
  PASS_XP_REWARDS,
  POTION_MAP,
  addForgePassXp,
  advanceDailyMission,
  applyShopSalePure,
  buildExpedition,
  computeHeroStats,
  generateBlackMarketOffers,
  getShopOfferPrice,
  getTotalRosterCp,
  resolveExpedition,
  runAbyssBattle,
  salvageAutoPure,
} from '../engine';
import { services } from '../../services';
import type { BuffPotionId, DungeonDifficulty, GameState, MaterialId } from '../types';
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
            const nextDungeonClears = { ...(next.dungeonClears ?? {}) };
            const nextAwk = { ...next.heroAwakening };
            let nextGems = [...next.gems];
            let nextTickets = next.relicChest.tickets;
            let skillBookSum = 0;
            let abyssCoinsSum = 0;
            let reforgeSum = 0;
            let scrollsSum = 0;
            let lastReport = next.lastBattleReport;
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
              if (exp.won) {
                nextCleared[exp.dungeonId] = (nextCleared[exp.dungeonId] ?? 0) + 1;
                const diff: DungeonDifficulty = exp.difficulty ?? 'normal';
                const curDiffMap = { ...(nextDungeonClears[exp.dungeonId] ?? {}) };
                curDiffMap[diff] = (curDiffMap[diff] ?? 0) + 1;
                nextDungeonClears[exp.dungeonId] = curDiffMap;
              }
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
              skillBookSum += exp.rewardSkillBooks ?? 0;
              abyssCoinsSum += exp.rewardAbyssCoins ?? 0;
              reforgeSum += exp.rewardReforge ?? 0;
              scrollsSum += exp.rewardTransferScrolls ?? 0;
              if (exp.battleReport) lastReport = exp.battleReport;
            });

            next = {
              ...next,
              gold: next.gold + goldSum,
              skillBooks: (next.skillBooks ?? 0) + skillBookSum,
              abyssCoins: (next.abyssCoins ?? 0) + abyssCoinsSum,
              transferScrolls: (next.transferScrolls ?? 0) + scrollsSum,
              consumables: {
                ...next.consumables,
                reforgeCrystal: (next.consumables.reforgeCrystal ?? 0) + reforgeSum,
              },
              lastBattleReport: lastReport,
              materials: nextMats,
              clearedDungeons: nextCleared,
              dungeonClears: nextDungeonClears,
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
            next = addForgePassXp(next, PASS_XP_REWARDS.autoRaid * completed.length);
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
              } else if (next.automation.autoRestockPotions && next.gold >= 1000 + POTION_MAP.qi_pill.buyPrice) {
                next = { ...next, gold: next.gold - POTION_MAP.qi_pill.buyPrice };
                useQi = true;
              }
            }
            changed = true;
            const raidDiff: DungeonDifficulty = sq.autoRaidDifficulty ?? next.selectedDungeonDifficulty ?? 'normal';
            next = {
              ...next,
              potions: nextPotions,
              expeditions: [buildExpedition(next, sq.autoRaidDungeonId, heroIds, useQi, sq.id, raidDiff), ...next.expeditions],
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
          const durMs = POTION_MAP[pid].durationSec * 1000;
          if ((next.potions[pid] ?? 0) > 0) {
            changed = true;
            next = {
              ...next,
              potions: { ...next.potions, [pid]: next.potions[pid] - 1 },
              activeBuffs: { ...next.activeBuffs, [pid]: now + durMs },
            };
          } else if (next.automation.autoRestockPotions && next.gold >= 1000 + POTION_MAP[pid].buyPrice) {
            changed = true;
            next = {
              ...next,
              gold: next.gold - POTION_MAP[pid].buyPrice,
              activeBuffs: { ...next.activeBuffs, [pid]: now + durMs },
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
          const fresh = services.auction.generateMarketListings(next, Math.max(6, 10 - keep.length), now);
          changed = true;
          next = {
            ...next,
            auction: {
              ...next.auction,
              marketListings: [...keep, ...fresh],
              marketNextRefreshAt: now + services.auction.marketRefreshMs,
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
            const replacements = services.auction.generateMarketListings(next, expiredToReplace.length, now);
            workingMarket = [...surviving, ...replacements];
            changed = true;
            next = { ...next, auction: { ...next.auction, marketListings: workingMarket } };
          }

          if (workingMarket.some((m) => !m.settled)) {
            const mt = services.auction.tickMarketListings(workingMarket, next.workshopName, now);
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
            blackMarket: { nextRestockAt: now + BLACK_MARKET_RESTOCK_MS, offers: generateBlackMarketOffers(next.day) },
          };
        }

        const tickedBoss = services.worldBoss.tickBoss(next.worldBoss, now, getTotalRosterCp(next));
        if (tickedBoss !== next.worldBoss) {
          changed = true;
          next = { ...next, worldBoss: tickedBoss };
        }

        if (next.automation.autoSalvage && next.inventory.length > AUTO_SALVAGE_INVENTORY_LIMIT) {
          const salvaged = salvageAutoPure(next);
          if (salvaged.count > 0) {
            changed = true;
            next = salvaged.state;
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
        return applyShopSalePure(prev, customer.id, item.id, price, repGain, true);
      });
    }, 2500);
    return () => window.clearInterval(iv);
  }, [autoShop, setState]);

  // Auto-Climb Abyss loop (picks highest-CP unlocked free squad + supports autoRestockPotions for Qi Pill)
  useEffect(() => {
    if (!autoClimbAbyss) return;
    const iv = window.setInterval(() => {
      let msg: { text: string; tone: 'jade' | 'crimson' } | null = null;
      setState((prev) => {
        if (!prev.automation.autoClimbAbyss) return prev;
        const busyIds = new Set(prev.expeditions.filter((e) => !e.completed).flatMap((e) => e.heroIds));
        const bestSquadHeroes = prev.squads
          .filter((sq) => sq.unlocked)
          .map((sq) => {
            const free = sq.heroIds.filter((hid) => !busyIds.has(hid));
            const cp = free.reduce((sum, hid) => sum + computeHeroStats(prev, hid).cp, 0);
            return { free, cp };
          })
          .filter((entry) => entry.free.length > 0)
          .sort((a, b) => b.cp - a.cp)[0]?.free;
        if (!bestSquadHeroes || bestSquadHeroes.length === 0) return prev;

        const floor = Math.max(1, prev.abyssTower.currentFloor);
        let useQi = false;
        let nextGold = prev.gold;
        const nextPotions = { ...prev.potions };
        if (prev.automation.autoPotionQi) {
          if ((nextPotions.qi_pill ?? 0) > 0) {
            nextPotions.qi_pill -= 1;
            useQi = true;
          } else if (prev.automation.autoRestockPotions && nextGold >= 1000 + POTION_MAP.qi_pill.buyPrice) {
            nextGold -= POTION_MAP.qi_pill.buyPrice;
            useQi = true;
          }
        }
        const res = runAbyssBattle(prev, floor, bestSquadHeroes, useQi);
        if (!res.won) {
          msg = { text: `Auto-Climb berhenti di Lantai ${floor} (Kalah).`, tone: 'crimson' };
          return {
            ...prev,
            gold: nextGold,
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
          gold: nextGold + res.rewardGold,
          skillBooks: (prev.skillBooks ?? 0) + res.rewardSkillBooks,
          abyssCoins: (prev.abyssCoins ?? 0) + res.rewardAbyssCoins,
          lastBattleReport: res.battleReport,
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
        next = addForgePassXp(next, PASS_XP_REWARDS.autoAbyss);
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
