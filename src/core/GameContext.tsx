import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from './audio';
import {
  ACHIEVEMENTS,
  BLUEPRINTS,
  EVENT_MAP,
  GEM_META,
  HERO_MAP,
  LOGIN_REWARDS_7D,
  MARKET_EVENTS,
  MATERIAL_MAP,
  POTION_MAP,
  RARITY_META,
  REDEEM_CODES,
  SLOT_ORDER,
  TITLE_MAP,
  WORKSHOP_META,
  addForgePassXp,
  advanceDailyMission,
  ascendGemPure,
  ascendItemPure,
  batchForgePure,
  buildExpedition,
  canAffordMaterials,
  canUnlockSquad,
  computeHeroStats,
  createCraftedItem,
  createInitialState,
  fuseAllGems,
  fuseThreeGems,
  generateBlackMarketOffers,
  generateCustomer,
  getAchievementMetric,
  getActiveBuffEffects,
  getActiveTitle,
  getEnhanceInfo,
  getForgePassReward,
  getHeroAwakeningInfo,
  getItemMaxEnhance,
  getItemPowerScore,
  getReputationLevel,
  getSalvageYield,
  getShopOfferPrice,
  getTodayKey,
  getTotalRosterCp,
  getUpgradeCost,
  resolveExpedition,
  rollReforgeCandidate,
  rollRelicChestPull,
  runAbyssBattle,
  SQUAD_UNLOCK_CONFIG,
} from './engine';
import { services } from '../services';
import {
  AUCTION_TAX_RATE,
  MARKET_REFRESH_MS,
  MAX_PLAYER_AUCTION_SLOTS,
  createPlayerAuctionListing,
  generateMarketListings,
  tickMarketListings,
} from '../services/local/auctionService';
import type {
  AuctionAssetKind,
  AutomationSettings,
  BatchForgeSummary,
  BlackMarketOffer,
  BlueprintDef,
  BuffPotionId,
  CraftedItem,
  ForgeSubTab,
  GameState,
  GemKind,
  MarketAuctionListing,
  MaterialId,
  OfflineReward,
  PotionId,
  RelicPullResult,
  SlotId,
  SquadId,
  SquadState,
  TabId,
  WorkshopKey,
} from './types';

export interface ToastItem {
  id: number;
  msg: string;
  tone: 'amber' | 'jade' | 'crimson';
}

export type ModalKey =
  | 'autoHub'
  | 'alchemy'
  | 'relic'
  | 'inbox'
  | 'liveOps'
  | 'leaderboard'
  | 'settings'
  | 'upgrades';

const RARITY_RANK: Record<string, number> = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };

function useGameController() {
  const [boot] = useState(() => services.save.load());
  const [state, setState] = useState<GameState>(boot.state);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [lastSavedAt, setLastSavedAt] = useState<number>(boot.state.savedAt || Date.now());
  const [offlineReward, setOfflineReward] = useState<OfflineReward | null>(boot.offlineReward);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [forgeSubTab, setForgeSubTab] = useState<ForgeSubTab>('craft');
  const [forgeSelectedItemId, setForgeSelectedItemId] = useState<string | null>(null);
  const [forgeSelectedGemId, setForgeSelectedGemId] = useState<string | null>(null);
  const lastRepeatSfxRef = useRef(0);
  const [modals, setModals] = useState<Record<ModalKey, boolean>>({
    autoHub: false,
    alchemy: false,
    relic: false,
    inbox: false,
    liveOps: false,
    leaderboard: false,
    settings: false,
    upgrades: false,
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const lastToastRef = useRef<{ msg: string; at: number }>({ msg: '', at: 0 });

  const setModal = useCallback((key: ModalKey, open: boolean) => {
    setModals((prev) => ({ ...prev, [key]: open }));
  }, []);

  const closeTopModal = useCallback(() => {
    setModals((prev) => {
      const order: ModalKey[] = ['settings', 'alchemy', 'relic', 'inbox', 'leaderboard', 'liveOps', 'autoHub', 'upgrades'];
      const openKey = order.find((k) => prev[k]);
      return openKey ? { ...prev, [openKey]: false } : prev;
    });
  }, []);

  const pushToast = useCallback((msg: string, tone: 'amber' | 'jade' | 'crimson' = 'amber') => {
    const now = Date.now();
    // Deduplicate identical toast messages within 1s to prevent stacking spam
    if (lastToastRef.current.msg === msg && now - lastToastRef.current.at < 1000) {
      return;
    }
    lastToastRef.current = { msg, at: now };
    const id = now + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, msg, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  useEffect(() => {
    if (boot.migratedFromV1) {
      pushToast('Save berhasil dimigrasi mulus ke Murim Forge v3.2 (Schema v7)!', 'jade');
    }
  }, [boot.migratedFromV1, pushToast]);

  useEffect(() => {
    audioEngine.setSettings(state.audio);
  }, [state.audio]);

  useEffect(() => {
    const unlockOnce = () => {
      audioEngine.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  const persistNow = useCallback((target?: GameState) => {
    const ts = services.save.save(target ?? stateRef.current);
    setLastSavedAt(ts);
  }, []);

  useEffect(() => {
    persistNow(state);
  }, [state, persistNow]);

  useEffect(() => {
    const iv = window.setInterval(() => persistNow(), 15_000);
    return () => window.clearInterval(iv);
  }, [persistNow]);

  const claimAllInternal = useCallback((prev: GameState): { next: GameState; count: number; goldGained: number } => {
    let count = 0;
    let goldGained = 0;
    let next = prev;
    const nextMats = { ...prev.materials };
    const nextPotions = { ...prev.potions };
    let nextStab = prev.consumables.stabilizer ?? 0;
    let nextReforge = prev.consumables.reforgeCrystal ?? 0;
    let nextStarSeal = prev.consumables.starSeal ?? 0;
    let nextTickets = prev.relicChest.tickets;
    let nextTitle = prev.activeTitleId;

    const missions = next.dailyMissions.missions.map((m) => {
      if (m.progress >= m.target && !m.claimed) {
        count += 1;
        goldGained += m.rewardGold;
        nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + m.rewardStones;
        next = addForgePassXp(next, m.rewardPassXp);
        return { ...m, claimed: true };
      }
      return m;
    });

    const claimedLevels = [...next.forgePass.claimedLevels];
    for (let lv = 1; lv <= next.forgePass.level; lv++) {
      if (!claimedLevels.includes(lv)) {
        const r = getForgePassReward(lv);
        count += 1;
        goldGained += r.gold;
        nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + r.stones;
        nextStab += r.stabilizer ?? 0;
        nextReforge += r.reforge ?? 0;
        if (r.titleId) nextTitle = r.titleId;
        claimedLevels.push(lv);
      }
    }

    const claimedAch = [...next.achievements.claimedIds];
    const unlockedAch = [...next.achievements.unlockedIds];
    ACHIEVEMENTS.forEach((a) => {
      if (getAchievementMetric(next, a.metric) >= a.target && !claimedAch.includes(a.id)) {
        count += 1;
        goldGained += a.rewardGold;
        nextTitle = a.titleId;
        claimedAch.push(a.id);
        if (!unlockedAch.includes(a.id)) unlockedAch.push(a.id);
      }
    });

    const inbox = next.inbox.map((m) => {
      if (m.claimed) return m;
      count += 1;
      goldGained += m.rewardGold ?? 0;
      nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + (m.rewardStones ?? 0);
      nextTickets += m.rewardTickets ?? 0;
      nextStab += m.rewardStabilizer ?? 0;
      nextReforge += m.rewardReforge ?? 0;
      nextStarSeal += m.rewardStarSeal ?? 0;
      if (m.rewardMaterials) {
        (Object.entries(m.rewardMaterials) as [MaterialId, number][]).forEach(([k, v]) => {
          nextMats[k] = (nextMats[k] ?? 0) + v;
        });
      }
      if (m.rewardPotions) {
        (Object.entries(m.rewardPotions) as [Exclude<PotionId, 'stabilizer'>, number][]).forEach(([k, v]) => {
          nextPotions[k] = (nextPotions[k] ?? 0) + v;
        });
      }
      return { ...m, claimed: true };
    });

    if (count === 0) return { next: prev, count: 0, goldGained: 0 };

    return {
      count,
      goldGained,
      next: {
        ...next,
        gold: next.gold + goldGained,
        materials: nextMats,
        potions: nextPotions,
        consumables: { stabilizer: nextStab, reforgeCrystal: nextReforge, starSeal: nextStarSeal },
        relicChest: { ...next.relicChest, tickets: nextTickets },
        activeTitleId: nextTitle,
        dailyMissions: { ...next.dailyMissions, missions },
        forgePass: { ...next.forgePass, claimedLevels },
        achievements: { unlockedIds: unlockedAch, claimedIds: claimedAch },
        inbox,
      },
    };
  }, []);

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
          // Keep any active player-bid or unclaimed won listings when refreshing
          const keep = currentMarket.filter((m) => (!m.settled && m.playerBidAmount > 0) || (m.settled && !m.claimed && m.highestBidder === next.workshopName));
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
        } else if (currentMarket.some((m) => !m.settled)) {
          const mt = tickMarketListings(currentMarket, next.workshopName, now);
          let refundSum = 0;
          mt.refunds.forEach((r) => {
            refundSum += r.amount;
          });
          if (refundSum > 0 || mt.wonByPlayer.length > 0 || mt.listings.some((m, idx) => m !== currentMarket[idx])) {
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
  }, [claimAllInternal, pushToast]);

  // Auto-Shop loop
  useEffect(() => {
    if (!state.automation.autoShop) return;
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
  }, [state.automation.autoShop]);

  // Auto-Climb Abyss loop
  useEffect(() => {
    if (!state.automation.autoClimbAbyss) return;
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
  }, [pushToast, state.automation.autoClimbAbyss]);

  // Computed metrics
  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const repLv = getReputationLevel(state.reputation);
  const totalRosterCp = useMemo(() => getTotalRosterCp(state), [state]);
  const playerRank = useMemo(
    () => services.leaderboard.submitPlayerScore(state, totalRosterCp).rank,
    [state, totalRosterCp],
  );
  const activeAutoCount = [
    state.automation.autoClaim,
    state.automation.autoForge,
    state.automation.autoShop,
    state.automation.autoRaid,
    state.automation.autoClimbAbyss,
    state.automation.autoPotionQi,
    state.automation.autoSalvage,
  ].filter(Boolean).length;

  const claimableCount = useMemo(() => {
    const today = getTodayKey();
    let count = state.dailyMissions.missions.filter((m) => m.progress >= m.target && !m.claimed).length;
    if (state.loginStreak.lastClaimDate !== today && state.loginStreak.dayIndex < LOGIN_REWARDS_7D.length) count += 1;
    count += Array.from({ length: state.forgePass.level }, (_, i) => i + 1).filter(
      (lv) => !state.forgePass.claimedLevels.includes(lv),
    ).length;
    count += ACHIEVEMENTS.filter(
      (a) => getAchievementMetric(state, a.metric) >= a.target && !state.achievements.claimedIds.includes(a.id),
    ).length;
    return count;
  }, [state]);

  const unreadMailCount = state.inbox.filter((m) => !m.claimed).length;
  const completedExpCount = state.expeditions.filter((e) => e.completed).length;

  // Action handlers
  const handlePatchAutomation = useCallback((patch: Partial<AutomationSettings>) => {
    setState((prev) => {
      const nextAuto = { ...prev.automation, ...patch };
      // Mirror autoRaid / dungeon changes to Squad 1 for backwards compatibility with AutoHub
      const nextSquads =
        patch.autoRaid !== undefined || patch.autoRaidDungeonId !== undefined
          ? prev.squads.map((sq) =>
              sq.id === 1
                ? {
                    ...sq,
                    autoRaid: patch.autoRaid ?? sq.autoRaid,
                    autoRaidDungeonId: patch.autoRaidDungeonId ?? sq.autoRaidDungeonId,
                  }
                : sq,
            )
          : prev.squads;
      return { ...prev, automation: nextAuto, squads: nextSquads };
    });
  }, []);

  const handlePatchSquad = useCallback((squadId: SquadId, patch: Partial<SquadState>) => {
    setState((prev) => ({
      ...prev,
      squads: prev.squads.map((sq) => (sq.id === squadId ? { ...sq, ...patch } : sq)),
      automation:
        squadId === 1 && (patch.autoRaid !== undefined || patch.autoRaidDungeonId !== undefined)
          ? {
              ...prev.automation,
              autoRaid: patch.autoRaid ?? prev.automation.autoRaid,
              autoRaidDungeonId: patch.autoRaidDungeonId ?? prev.automation.autoRaidDungeonId,
            }
          : prev.automation,
    }));
  }, []);

  const handleUnlockSquad = useCallback((squadId: 2 | 3): boolean => {
    const check = canUnlockSquad(stateRef.current, squadId);
    if (!check.ok) {
      pushToast(check.reason, 'crimson');
      return false;
    }
    const cost = SQUAD_UNLOCK_CONFIG[squadId].goldCost;
    audioEngine.playGong('grand');
    setState((prev) => ({
      ...prev,
      gold: prev.gold - cost,
      squads: prev.squads.map((sq) => (sq.id === squadId ? { ...sq, unlocked: true } : sq)),
    }));
    pushToast(`Regu ${squadId} & 4 Hero baru resmi dibuka!`, 'amber');
    return true;
  }, [pushToast]);

  const handleBatchForge = useCallback((blueprint: BlueprintDef, count: number): BatchForgeSummary | null => {
    const res = batchForgePure(stateRef.current, blueprint, count);
    if (!res.ok) {
      pushToast(res.error, 'crimson');
      return null;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playGong(res.summary.byRarity.mythic > 0 ? 'grand' : 'medium');
    if (res.summary.byRarity.mythic > 0) {
      services.worldFeed.broadcastEvent({
        tag: 'Dunia',
        text: `${res.state.workshopName} menempa massal ${res.summary.count}× ${blueprint.name} (${res.summary.byRarity.mythic} MYTHIC)!`,
        color: '#fb7185',
      });
    }
    return res.summary;
  }, [pushToast]);

  const handleStartForge = useCallback((blueprint: BlueprintDef): boolean => {
    // Synchronous validation & eager ref update (avoids React 18/19 async setState updater lag)
    const currentMats = stateRef.current.materials;
    if (!canAffordMaterials(currentMats, blueprint.materials)) {
      return false;
    }
    const deducted = { ...currentMats };
    (Object.entries(blueprint.materials) as [MaterialId, number][]).forEach(([mid, amt]) => {
      deducted[mid] = Math.max(0, (deducted[mid] ?? 0) - amt);
    });
    stateRef.current = { ...stateRef.current, materials: deducted };

    setState((prev) => {
      if (!canAffordMaterials(prev.materials, blueprint.materials)) return prev;
      const nextMats = { ...prev.materials };
      (Object.entries(blueprint.materials) as [MaterialId, number][]).forEach(([mid, amt]) => {
        nextMats[mid] = Math.max(0, (nextMats[mid] ?? 0) - amt);
      });
      return { ...prev, materials: nextMats };
    });
    return true;
  }, []);

  const handleCompleteForge = useCallback((blueprint: BlueprintDef, qualityScore: number): CraftedItem => {
    const buffs = getActiveBuffEffects(stateRef.current);
    const luckBonus = (getActiveTitle(stateRef.current)?.craftLuckPct ?? 0) + buffs.forgeRarityBonus;
    const adjQuality = Math.min(100, qualityScore + buffs.forgeQualityBonus * 0.4);
    const item = createCraftedItem(
      blueprint,
      adjQuality,
      stateRef.current.upgrades.anvil,
      undefined,
      stateRef.current.upgrades.furnace,
      luckBonus,
    );
    setState((prev) => {
      let next: GameState = {
        ...prev,
        inventory: [item, ...prev.inventory],
        mastery: { ...prev.mastery, [blueprint.id]: (prev.mastery[blueprint.id] ?? 0) + 1 },
        stats: { ...prev.stats, totalForged: prev.stats.totalForged + 1 },
      };
      next = advanceDailyMission(next, 'forge', 1);
      next = addForgePassXp(next, 18);
      return next;
    });
    if (item.rarity === 'legendary' || item.rarity === 'mythic') {
      services.worldFeed.broadcastEvent({
        tag: 'Bengkel',
        text: `${stateRef.current.workshopName} menempa ${item.name} [${RARITY_META[item.rarity].label.toUpperCase()}]!`,
        color: RARITY_META[item.rarity].color,
      });
    }
    return item;
  }, []);

  const handleSellItem = useCallback((customerId: string, itemId: string, price: number, repDelta: number) => {
    setState((prev) => {
      const maxQueue = Math.min(5, 2 + prev.upgrades.rack);
      const remaining = prev.customers.filter((c) => c.id !== customerId);
      while (remaining.length < maxQueue) remaining.push(generateCustomer(prev, remaining));
      const nextSales = prev.salesToday + 1;
      const advanceDay = nextSales >= 4;
      const nextDay = advanceDay ? prev.day + 1 : prev.day;
      let next: GameState = {
        ...prev,
        gold: prev.gold + price,
        reputation: prev.reputation + repDelta,
        day: nextDay,
        salesToday: advanceDay ? 0 : nextSales,
        eventId: advanceDay ? MARKET_EVENTS[nextDay % MARKET_EVENTS.length].id : prev.eventId,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
        customers: remaining,
        stats: { ...prev.stats, totalSold: prev.stats.totalSold + 1 },
      };
      next = advanceDailyMission(next, 'sell', 1);
      next = addForgePassXp(next, 20);
      return next;
    });
  }, []);

  const handleNegotiate = useCallback((customerId: string, action: 'surcharge' | 'discount' | 'decline') => {
    setState((prev) => {
      if (action === 'decline') {
        const rest = prev.customers.filter((c) => c.id !== customerId);
        rest.push(generateCustomer(prev, rest));
        return { ...prev, customers: rest };
      }
      const updated = prev.customers
        .map((c) => {
          if (c.id !== customerId) return c;
          return action === 'surcharge'
            ? { ...c, surcharged: true, priceMult: c.priceMult * 1.25, patience: c.patience - 35 }
            : { ...c, discounted: true, priceMult: c.priceMult * 0.85, patience: Math.min(c.maxPatience, c.patience + 20) };
        })
        .filter((c) => c.patience > 0);
      if (updated.length < prev.customers.length) {
        pushToast('Pelanggan kehilangan kesabaran dan pergi!', 'crimson');
        updated.push(generateCustomer(prev, updated));
      }
      return { ...prev, reputation: action === 'discount' ? prev.reputation + 5 : prev.reputation, customers: updated };
    });
  }, [pushToast]);

  const openWorkshopForItem = useCallback((subTab: ForgeSubTab, itemId: string) => {
    setForgeSelectedItemId(itemId);
    setForgeSubTab(subTab);
    setActiveTab('forge');
  }, []);

  const openWorkshopForGem = useCallback((subTab: 'ascension' | 'socket', gemId: string) => {
    setForgeSelectedGemId(gemId);
    setForgeSubTab(subTab);
    setActiveTab('forge');
  }, []);

  const playRepeatSfx = useCallback((kind: 'coins' | 'quench' | 'gong') => {
    const now = Date.now();
    if (now - lastRepeatSfxRef.current < 140) return;
    lastRepeatSfxRef.current = now;
    if (kind === 'coins') audioEngine.playCoins();
    else if (kind === 'quench') audioEngine.playQuench();
    else audioEngine.playGong('medium');
  }, []);

  const handleBuyMaterial = useCallback((materialId: MaterialId, qty: number, opts?: { silent?: boolean }): boolean => {
    const total = MATERIAL_MAP[materialId].buyPrice * qty;
    if (stateRef.current.gold < total) {
      if (!opts?.silent) pushToast('Gold tidak cukup untuk membeli material.', 'crimson');
      return false;
    }
    stateRef.current = {
      ...stateRef.current,
      gold: stateRef.current.gold - total,
      materials: {
        ...stateRef.current.materials,
        [materialId]: (stateRef.current.materials[materialId] ?? 0) + qty,
      },
    };
    setState((prev) =>
      prev.gold < total
        ? prev
        : { ...prev, gold: prev.gold - total, materials: { ...prev.materials, [materialId]: (prev.materials[materialId] ?? 0) + qty } },
    );
    playRepeatSfx('coins');
    return true;
  }, [playRepeatSfx, pushToast]);

  const handleListAuction = useCallback((itemId: string, startPrice: number) => {
    setState((prev) => {
      const activeCount = prev.auction.listings.filter((l) => !l.claimed).length;
      if (activeCount >= MAX_PLAYER_AUCTION_SLOTS) return prev;
      const item = prev.inventory.find((i) => i.id === itemId && !i.locked && !i.equippedBy);
      if (!item) return prev;
      const listing = services.auction.createListing(item, Math.round(startPrice * getActiveBuffEffects(prev).shopPriceMult));
      return {
        ...prev,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
        auction: { ...prev.auction, listings: [listing, ...prev.auction.listings] },
      };
    });
    pushToast('Item dititipkan di Pasar Lelang Murim!', 'jade');
  }, [pushToast]);

  const handleCreatePlayerAuction = useCallback(
    (payload: {
      assetKind: AuctionAssetKind;
      itemId?: string;
      gemId?: string;
      materialId?: MaterialId;
      materialQty?: number;
      startPrice: number;
      buyoutPrice: number;
      durationSec: 60 | 120 | 180;
    }): boolean => {
      const cur = stateRef.current;
      const activeCount = cur.auction.listings.filter((l) => !l.claimed).length;
      if (activeCount >= MAX_PLAYER_AUCTION_SLOTS) {
        pushToast(`Maksimal ${MAX_PLAYER_AUCTION_SLOTS} slot lelang aktif!`, 'crimson');
        return false;
      }

      let nextInv = cur.inventory;
      let nextGems = cur.gems;
      let nextMats = cur.materials;
      let listing;

      if (payload.assetKind === 'equipment' && payload.itemId) {
        const item = cur.inventory.find((i) => i.id === payload.itemId && !i.locked && !i.equippedBy);
        if (!item) return false;
        nextInv = cur.inventory.filter((i) => i.id !== item.id);
        listing = createPlayerAuctionListing({
          assetKind: 'equipment',
          title: `${item.name}${item.enhanceLevel > 0 ? ` +${item.enhanceLevel}` : ''}${(item.stars ?? 0) > 0 ? ` ★${item.stars}` : ''}`,
          icon: item.icon,
          tint: item.tint,
          rarity: item.rarity,
          item,
          startPrice: payload.startPrice,
          buyoutPrice: payload.buyoutPrice,
          durationSec: payload.durationSec,
        });
      } else if (payload.assetKind === 'gem' && payload.gemId) {
        const gem = cur.gems.find((g) => g.id === payload.gemId);
        if (!gem) return false;
        nextGems = cur.gems.filter((g) => g.id !== gem.id);
        listing = createPlayerAuctionListing({
          assetKind: 'gem',
          title: `Batu ${gem.kind.toUpperCase()} T${gem.tier}${(gem.stars ?? 0) > 0 ? ` ★${gem.stars}` : ''}`,
          icon: `/assets/icons/gems/gem_${gem.kind}.webp`,
          rarity: gem.tier === 5 ? 'mythic' : gem.tier === 4 ? 'legendary' : 'epic',
          gem,
          startPrice: payload.startPrice,
          buyoutPrice: payload.buyoutPrice,
          durationSec: payload.durationSec,
        });
      } else if (payload.assetKind === 'material' && payload.materialId && payload.materialQty) {
        const qty = Math.max(1, payload.materialQty);
        if ((cur.materials[payload.materialId] ?? 0) < qty) return false;
        const mat = MATERIAL_MAP[payload.materialId];
        nextMats = { ...cur.materials, [payload.materialId]: (cur.materials[payload.materialId] ?? 0) - qty };
        listing = createPlayerAuctionListing({
          assetKind: 'material',
          title: `${mat.name} ×${qty}`,
          icon: mat.icon,
          rarity: mat.rarity,
          materialBundle: { materialId: payload.materialId, qty },
          startPrice: payload.startPrice,
          buyoutPrice: payload.buyoutPrice,
          durationSec: payload.durationSec,
        });
      } else {
        return false;
      }

      const updated: GameState = {
        ...cur,
        inventory: nextInv,
        gems: nextGems,
        materials: nextMats,
        auction: { ...cur.auction, listings: [listing, ...cur.auction.listings] },
      };
      stateRef.current = updated;
      setState(updated);
      audioEngine.playGong('medium');
      pushToast(`Listing "${listing.title}" dibuka (${payload.durationSec}d)!`, 'jade');
      return true;
    },
    [pushToast],
  );

  const handleClaimAuction = useCallback((listingId: string) => {
    setState((prev) => {
      const target = prev.auction.listings.find((l) => l.id === listingId && l.settled && !l.claimed);
      if (!target) return prev;
      const itemName = target.title ?? target.item?.name ?? 'Item';
      if (target.sold === false) {
        // Safely return unsold item back to player!
        let nextInv = prev.inventory;
        let nextGems = prev.gems;
        let nextMats = prev.materials;
        if ((target.assetKind ?? 'equipment') === 'equipment' && target.item) nextInv = [target.item, ...nextInv];
        else if (target.assetKind === 'gem' && target.gem) nextGems = [target.gem, ...nextGems];
        else if (target.assetKind === 'material' && target.materialBundle) {
          nextMats = {
            ...nextMats,
            [target.materialBundle.materialId]: (nextMats[target.materialBundle.materialId] ?? 0) + target.materialBundle.qty,
          };
        }
        pushToast(`"${itemName}" tidak terjual dan dikembalikan aman ke Tas.`, 'amber');
        return {
          ...prev,
          inventory: nextInv,
          gems: nextGems,
          materials: nextMats,
          auction: { ...prev.auction, listings: prev.auction.listings.filter((l) => l.id !== listingId) },
        };
      }
      const tax = Math.round(target.currentBid * AUCTION_TAX_RATE);
      const net = Math.max(0, target.currentBid - tax);
      pushToast(`Laku! +${net.toLocaleString('id-ID')}g (pajak 5%: ${tax.toLocaleString('id-ID')}g)`, 'amber');
      return {
        ...prev,
        gold: prev.gold + net,
        auction: {
          ...prev.auction,
          listings: prev.auction.listings.filter((l) => l.id !== listingId),
          history: [
            { id: listingId, itemName, soldPrice: net, winner: target.highestBidder, direction: 'sell', taxPaid: tax, at: Date.now() },
            ...prev.auction.history.slice(0, 25),
          ],
        },
        stats: { ...prev.stats, auctionsWon: prev.stats.auctionsWon + 1 },
      };
    });
  }, [pushToast]);

  const grantMarketReward = (state: GameState, m: MarketAuctionListing): GameState => {
    let nextInv = state.inventory;
    let nextGems = state.gems;
    let nextMats = state.materials;
    let nextPotions = state.potions;
    let nextAwk = state.heroAwakening;
    if (m.category === 'equipment' && m.item) nextInv = [m.item, ...nextInv];
    else if (m.category === 'gem' && m.gem) nextGems = [m.gem, ...nextGems];
    else if (m.category === 'material' && m.materialBundle) {
      nextMats = { ...nextMats, [m.materialBundle.materialId]: (nextMats[m.materialBundle.materialId] ?? 0) + m.materialBundle.qty };
    } else if (m.category === 'potion' && m.potionBundle) {
      nextPotions = { ...nextPotions, [m.potionBundle.potionId]: (nextPotions[m.potionBundle.potionId] ?? 0) + m.potionBundle.qty };
    } else if (m.category === 'shard' && m.shardBundle) {
      const cur = nextAwk[m.shardBundle.heroId] ?? { stars: 1, shards: 0 };
      nextAwk = { ...nextAwk, [m.shardBundle.heroId]: { ...cur, shards: cur.shards + m.shardBundle.qty } };
    }
    return { ...state, inventory: nextInv, gems: nextGems, materials: nextMats, potions: nextPotions, heroAwakening: nextAwk };
  };

  const handleBidMarketAuction = useCallback((listingId: string): boolean => {
    const cur = stateRef.current;
    const market = cur.auction.marketListings ?? [];
    const target = market.find((m) => m.id === listingId && !m.settled);
    if (!target) return false;
    const inc = Math.max(25, Math.round(target.startPrice * 0.1));
    const newBid = Math.min(target.buyoutPrice, target.currentBid + inc);
    const needPay = newBid - (target.highestBidder === cur.workshopName ? target.playerBidAmount : 0);
    if (cur.gold < needPay) {
      pushToast('Gold tidak cukup untuk menawar!', 'crimson');
      return false;
    }
    const updated: GameState = {
      ...cur,
      gold: cur.gold - needPay,
      auction: {
        ...cur.auction,
        marketListings: market.map((m) =>
          m.id === listingId
            ? {
                ...m,
                currentBid: newBid,
                highestBidder: cur.workshopName,
                playerBidAmount: newBid,
                bids: [{ bidder: cur.workshopName, amount: newBid, at: Date.now() }, ...m.bids.slice(0, 12)],
              }
            : m,
        ),
      },
    };
    stateRef.current = updated;
    setState(updated);
    audioEngine.playCoins();
    pushToast(`Penawaran ${newBid.toLocaleString('id-ID')}g ditempatkan pada "${target.title}"!`, 'jade');
    return true;
  }, [pushToast]);

  const handleBuyoutMarketAuction = useCallback((listingId: string): boolean => {
    const cur = stateRef.current;
    const market = cur.auction.marketListings ?? [];
    const target = market.find((m) => m.id === listingId && !m.settled);
    if (!target) return false;
    const alreadyPaid = target.highestBidder === cur.workshopName ? target.playerBidAmount : 0;
    const needPay = Math.max(0, target.buyoutPrice - alreadyPaid);
    if (cur.gold < needPay) {
      pushToast('Gold tidak cukup untuk Buyout!', 'crimson');
      return false;
    }
    let next: GameState = {
      ...cur,
      gold: cur.gold - needPay,
      auction: {
        ...cur.auction,
        marketListings: market.filter((m) => m.id !== listingId),
        history: [
          { id: listingId, itemName: target.title, soldPrice: target.buyoutPrice, winner: cur.workshopName, direction: 'buy', at: Date.now() },
          ...cur.auction.history.slice(0, 25),
        ],
      },
      stats: { ...cur.stats, auctionsWon: cur.stats.auctionsWon + 1 },
    };
    next = grantMarketReward(next, target);
    stateRef.current = next;
    setState(next);
    audioEngine.playGong('medium');
    pushToast(`Berhasil Buyout "${target.title}"! Masuk ke Tas.`, 'amber');
    return true;
  }, [pushToast]);

  const handleClaimWonMarketAuction = useCallback((listingId: string) => {
    setState((prev) => {
      const market = prev.auction.marketListings ?? [];
      const target = market.find((m) => m.id === listingId && m.settled && !m.claimed && m.highestBidder === prev.workshopName);
      if (!target) return prev;
      let next: GameState = {
        ...prev,
        auction: {
          ...prev.auction,
          marketListings: market.filter((m) => m.id !== listingId),
          history: [
            { id: listingId, itemName: target.title, soldPrice: target.currentBid, winner: prev.workshopName, direction: 'buy', at: Date.now() },
            ...prev.auction.history.slice(0, 25),
          ],
        },
        stats: { ...prev.stats, auctionsWon: prev.stats.auctionsWon + 1 },
      };
      next = grantMarketReward(next, target);
      return next;
    });
    audioEngine.playCoins();
    pushToast('Barang kemenangan lelang diambil!', 'jade');
  }, [pushToast]);

  const handleRefreshMarketAuctions = useCallback(() => {
    setState((prev) => {
      const cost = 150;
      if (prev.gold < cost) {
        pushToast('Butuh 150g untuk menyegarkan Bursa Lelang.', 'crimson');
        return prev;
      }
      const keep = (prev.auction.marketListings ?? []).filter(
        (m) => (!m.settled && m.playerBidAmount > 0) || (m.settled && !m.claimed && m.highestBidder === prev.workshopName),
      );
      const fresh = generateMarketListings(prev, Math.max(6, 10 - keep.length), Date.now());
      return {
        ...prev,
        gold: prev.gold - cost,
        auction: {
          ...prev.auction,
          marketListings: [...keep, ...fresh],
          marketNextRefreshAt: Date.now() + MARKET_REFRESH_MS,
        },
      };
    });
    audioEngine.playCoins();
    pushToast('Bursa Lelang diperbarui!', 'jade');
  }, [pushToast]);

  const handleBuyBlackMarket = useCallback((offer: BlackMarketOffer, opts?: { silent?: boolean }): boolean => {
    const cur = stateRef.current;
    const live = cur.blackMarket.offers.find((o) => o.id === offer.id);
    if (!live || live.stock <= 0 || cur.gold < live.price) return false;

    const nextMats = { ...cur.materials };
    const nextCons = { ...cur.consumables };
    let nextInv = cur.inventory;
    let chestMsg: string | null = null;
    if (live.kind === 'material' && live.materialId) nextMats[live.materialId] = (nextMats[live.materialId] ?? 0) + live.qty;
    else if (live.kind === 'stabilizer') nextCons.stabilizer = (nextCons.stabilizer ?? 0) + live.qty;
    else if (live.kind === 'reforge') nextCons.reforgeCrystal = (nextCons.reforgeCrystal ?? 0) + live.qty;
    else if (live.kind === 'star_seal') nextCons.starSeal = (nextCons.starSeal ?? 0) + live.qty;
    else if (live.kind === 'chest') {
      const bp = BLUEPRINTS[Math.floor(Math.random() * BLUEPRINTS.length)];
      const rarity = Math.random() < 0.08 ? 'mythic' : Math.random() < 0.35 ? 'legendary' : 'epic';
      const rewardItem = createCraftedItem(bp, 86, cur.upgrades.anvil, rarity);
      nextInv = [rewardItem, ...nextInv];
      chestMsg = `Peti Relik membuka: ${rewardItem.name} [${RARITY_META[rarity].label}]!`;
    }

    const updated: GameState = {
      ...cur,
      gold: cur.gold - live.price,
      materials: nextMats,
      consumables: nextCons,
      inventory: nextInv,
      blackMarket: {
        ...cur.blackMarket,
        offers: cur.blackMarket.offers.map((o) => (o.id === offer.id ? { ...o, stock: o.stock - 1 } : o)),
      },
    };
    stateRef.current = updated;
    setState(updated);
    playRepeatSfx('coins');
    if (chestMsg && !opts?.silent) pushToast(chestMsg, 'amber');
    return true;
  }, [playRepeatSfx, pushToast]);

  const handleToggleLock = useCallback((itemId: string) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, locked: !it.locked } : it)),
    }));
  }, []);

  const handleEnhance = useCallback((itemId: string, useStabilizer: boolean) => {
    const target = stateRef.current.inventory.find((i) => i.id === itemId);
    if (!target) return null;
    const maxEnhance = getItemMaxEnhance(target.stars ?? 0);
    if (target.enhanceLevel >= maxEnhance) return null;
    const consumingStab = useStabilizer && target.enhanceLevel >= 9 && (stateRef.current.consumables.stabilizer ?? 0) > 0;
    const info = getEnhanceInfo(target, consumingStab);
    if (stateRef.current.gold < info.goldCost || (stateRef.current.materials.enhance_stone ?? 0) < info.stoneCost) return null;
    const success = Math.random() * 100 <= info.effectiveChance;
    const newLevel = success ? target.enhanceLevel + 1 : target.enhanceLevel;
    const newPity = success ? 0 : Math.min(100, (target.enhancePity ?? 0) + 20);
    // Sync ref eagerly for rapid enhance taps
    stateRef.current = {
      ...stateRef.current,
      gold: stateRef.current.gold - info.goldCost,
      materials: { ...stateRef.current.materials, enhance_stone: stateRef.current.materials.enhance_stone - info.stoneCost },
      consumables: consumingStab
        ? { ...stateRef.current.consumables, stabilizer: Math.max(0, stateRef.current.consumables.stabilizer - 1) }
        : stateRef.current.consumables,
      inventory: stateRef.current.inventory.map((it) =>
        it.id === itemId ? { ...it, enhanceLevel: newLevel, enhancePity: newPity } : it,
      ),
    };
    setState((prev) => {
      let next: GameState = {
        ...prev,
        gold: prev.gold - info.goldCost,
        materials: { ...prev.materials, enhance_stone: prev.materials.enhance_stone - info.stoneCost },
        consumables: consumingStab ? { ...prev.consumables, stabilizer: Math.max(0, prev.consumables.stabilizer - 1) } : prev.consumables,
        inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, enhanceLevel: newLevel, enhancePity: newPity } : it)),
        stats: { ...prev.stats, highestEnhance: Math.max(prev.stats.highestEnhance, newLevel) },
      };
      next = advanceDailyMission(next, 'enhance', 1);
      next = addForgePassXp(next, success ? 15 : 8);
      return next;
    });
    if (success && (newLevel === 10 || newLevel % 15 === 0)) {
      services.worldFeed.broadcastEvent({
        tag: 'Bengkel',
        text: `${stateRef.current.workshopName} menembus +${newLevel} pada ${target.name}!`,
        color: newLevel >= 15 ? '#fb7185' : '#10b981',
      });
    }
    return { success, level: newLevel, milestone: info.isMilestone };
  }, []);

  const handleAscendItem = useCallback((itemId: string, sacrificeIds: string[], useStarSeal = false) => {
    const roll = Math.random() * 100;
    const res = ascendItemPure(stateRef.current, itemId, sacrificeIds, roll, useStarSeal);
    if (!res.ok) return res;
    stateRef.current = res.state;
    setState((prev) => {
      const r = ascendItemPure(prev, itemId, sacrificeIds, roll, useStarSeal);
      return r.ok ? r.state : prev;
    });
    if (res.success) {
      services.worldFeed.broadcastEvent({
        tag: 'Dunia',
        text: `${stateRef.current.workshopName} berhasil menempa ${res.itemName} ${'★'.repeat(res.nextStars)}!`,
        color: '#fbbf24',
      });
    }
    return {
      ok: true as const,
      success: res.success,
      itemName: res.itemName,
      nextStars: res.nextStars,
      destroyedCount: res.destroyedCount,
      protectedBySeal: res.protectedBySeal,
      refundedStones: res.refundedStones,
    };
  }, []);

  const handleRollReforge = useCallback((itemId: string): boolean => {
    const s = stateRef.current;
    const useCrystal = (s.consumables.reforgeCrystal ?? 0) > 0;
    const useStones = !useCrystal && (s.materials.enhance_stone ?? 0) >= 2 && s.gold >= 120;
    if (!useCrystal && !useStones) return false;
    setState((prev) => ({
      ...prev,
      gold: useStones ? prev.gold - 120 : prev.gold,
      materials: useStones ? { ...prev.materials, enhance_stone: prev.materials.enhance_stone - 2 } : prev.materials,
      consumables: useCrystal ? { ...prev.consumables, reforgeCrystal: prev.consumables.reforgeCrystal - 1 } : prev.consumables,
      inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, pendingReforge: rollReforgeCandidate(it) } : it)),
    }));
    return true;
  }, []);

  const handleApplyReforge = useCallback((itemId: string, accept: boolean) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((it) =>
        it.id === itemId ? { ...it, subStats: accept && it.pendingReforge ? it.pendingReforge : it.subStats, pendingReforge: null } : it,
      ),
    }));
  }, []);

  const handleSocketGem = useCallback((itemId: string, gemId: string) => {
    setState((prev) => {
      const gem = prev.gems.find((g) => g.id === gemId);
      if (!gem) return prev;
      return {
        ...prev,
        gems: prev.gems.filter((g) => g.id !== gemId),
        inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, gems: [...(it.gems ?? []), gem] } : it)),
      };
    });
  }, []);

  const handleUnsocketGem = useCallback((itemId: string, gemId: string) => {
    setState((prev) => {
      const gem = prev.inventory.find((i) => i.id === itemId)?.gems?.find((g) => g.id === gemId);
      if (!gem) return prev;
      return {
        ...prev,
        gems: [gem, ...prev.gems],
        inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, gems: (it.gems ?? []).filter((g) => g.id !== gemId) } : it)),
      };
    });
  }, []);

  const handleFuseGems = useCallback((kind: GemKind, tier: number): { ok: boolean; success: boolean; nextTier: number } => {
    const roll = Math.random() * 100;
    const res = fuseThreeGems(stateRef.current.gems, kind, tier, roll);
    if (!res) return { ok: false, success: false, nextTier: tier + 1 };
    stateRef.current = { ...stateRef.current, gems: res.gems };
    setState((prev) => {
      const r = fuseThreeGems(prev.gems, kind, tier, roll);
      return r ? { ...prev, gems: r.gems } : prev;
    });
    return { ok: true, success: res.success, nextTier: tier + 1 };
  }, []);

  const handleAscendGem = useCallback((gemId: string, sacrificeIds: string[], useStarSeal = false) => {
    const roll = Math.random() * 100;
    const res = ascendGemPure(stateRef.current, gemId, sacrificeIds, roll, useStarSeal);
    if (!res.ok) return res;
    stateRef.current = res.state;
    setState((prev) => {
      const r = ascendGemPure(prev, gemId, sacrificeIds, roll, useStarSeal);
      return r.ok ? r.state : prev;
    });
    if (res.success && res.nextStars >= 3) {
      services.worldFeed.broadcastEvent({
        tag: 'Dunia',
        text: `${stateRef.current.workshopName} membangkitkan ${GEM_META[res.kind].name} T5 ${'★'.repeat(res.nextStars)}!`,
        color: '#c084fc',
      });
    }
    return {
      ok: true as const,
      success: res.success,
      kind: res.kind,
      nextStars: res.nextStars,
      destroyedCount: res.destroyedCount,
      protectedBySeal: res.protectedBySeal,
    };
  }, []);

  const handleFuseAllGems = useCallback((): number => {
    const res = fuseAllGems(stateRef.current.gems);
    if (res.fusedCount === 0) return 0;
    stateRef.current = { ...stateRef.current, gems: res.gems };
    setState((prev) => {
      const r = fuseAllGems(prev.gems);
      return r.fusedCount > 0 ? { ...prev, gems: r.gems } : prev;
    });
    return res.fusedCount;
  }, []);

  const handleSalvageOne = useCallback((itemId: string) => {
    setState((prev) => {
      const item = prev.inventory.find((i) => i.id === itemId);
      if (!item || item.locked || item.equippedBy) return prev;
      const ev = EVENT_MAP[prev.eventId] ?? MARKET_EVENTS[0];
      const nextMats = { ...prev.materials };
      (Object.entries(getSalvageYield(item, ev)) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
      });
      return { ...prev, materials: nextMats, inventory: prev.inventory.filter((i) => i.id !== itemId) };
    });
  }, []);

  const handleAutoSalvage = useCallback((): { count: number } => {
    let count = 0;
    setState((prev) => {
      const ev = EVENT_MAP[prev.eventId] ?? MARKET_EVENTS[0];
      const toSalvage = prev.inventory.filter((i) => !i.locked && !i.equippedBy && (i.rarity === 'common' || i.rarity === 'rare'));
      if (toSalvage.length === 0) return prev;
      count = toSalvage.length;
      const ids = new Set(toSalvage.map((i) => i.id));
      const nextMats = { ...prev.materials };
      toSalvage.forEach((it) => {
        (Object.entries(getSalvageYield(it, ev)) as [MaterialId, number][]).forEach(([k, v]) => {
          nextMats[k] = (nextMats[k] ?? 0) + v;
        });
      });
      return { ...prev, materials: nextMats, inventory: prev.inventory.filter((i) => !ids.has(i.id)) };
    });
    return { count };
  }, []);

  const handleEquipItem = useCallback((heroId: string, slot: SlotId, itemId: string | null) => {
    setState((prev) => {
      const nextLoadouts = { ...prev.heroLoadouts };
      const currentHero = { ...(nextLoadouts[heroId] ?? {}) };
      const oldItemId = currentHero[slot];
      if (itemId) currentHero[slot] = itemId;
      else delete currentHero[slot];
      nextLoadouts[heroId] = currentHero;
      return {
        ...prev,
        heroLoadouts: nextLoadouts,
        inventory: prev.inventory.map((it) =>
          it.id === oldItemId && it.id !== itemId ? { ...it, equippedBy: null } : it.id === itemId ? { ...it, equippedBy: heroId } : it,
        ),
      };
    });
  }, []);

  const handleAutoEquipHero = useCallback((heroId: string) => {
    setState((prev) => {
      const nextLoadouts = { ...prev.heroLoadouts };
      const heroLoad = { ...(nextLoadouts[heroId] ?? {}) };
      const assigned = new Map<string, string | null>();
      prev.inventory.forEach((i) => assigned.set(i.id, i.equippedBy));
      SLOT_ORDER.forEach((slot) => {
        const best = prev.inventory
          .filter((i) => i.slot === slot && (assigned.get(i.id) === null || assigned.get(i.id) === heroId))
          .sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a))[0];
        if (!best) return;
        const prevId = heroLoad[slot];
        if (prevId && prevId !== best.id) assigned.set(prevId, null);
        heroLoad[slot] = best.id;
        assigned.set(best.id, heroId);
      });
      nextLoadouts[heroId] = heroLoad;
      return { ...prev, heroLoadouts: nextLoadouts, inventory: prev.inventory.map((i) => ({ ...i, equippedBy: assigned.get(i.id) ?? null })) };
    });
  }, []);

  const handleAwakenHero = useCallback((heroId: string, opts?: { silent?: boolean }): boolean => {
    const info = getHeroAwakeningInfo(stateRef.current, heroId);
    if (info.stars >= 5 || info.shards < info.costNext) return false;
    const nextStars = info.stars + 1;
    stateRef.current = {
      ...stateRef.current,
      heroAwakening: { ...stateRef.current.heroAwakening, [heroId]: { stars: nextStars, shards: info.shards - info.costNext } },
    };
    setState((prev) => {
      const i = getHeroAwakeningInfo(prev, heroId);
      if (i.stars >= 5 || i.shards < i.costNext) return prev;
      return {
        ...prev,
        heroAwakening: { ...prev.heroAwakening, [heroId]: { stars: i.stars + 1, shards: i.shards - i.costNext } },
      };
    });
    playRepeatSfx('gong');
    if (!opts?.silent) pushToast(`${HERO_MAP[heroId].name} bangkit ke ★${nextStars}!`, 'amber');
    return true;
  }, [playRepeatSfx, pushToast]);

  const handleStartExpedition = useCallback((dungeonId: string, heroIds: string[], squadId: SquadId = 1) => {
    setState((prev) => {
      let useQi = false;
      const nextPotions = { ...prev.potions };
      if (prev.automation.autoPotionQi && (nextPotions.qi_pill ?? 0) > 0) {
        nextPotions.qi_pill -= 1;
        useQi = true;
      }
      return {
        ...prev,
        potions: nextPotions,
        expeditions: [buildExpedition(prev, dungeonId, heroIds, useQi, squadId), ...prev.expeditions],
      };
    });
  }, []);

  const handleClaimExpedition = useCallback((expeditionId: string) => {
    setState((prev) => {
      const exp = prev.expeditions.find((e) => e.id === expeditionId);
      if (!exp || !exp.completed) return prev;
      const nextMats = { ...prev.materials };
      (Object.entries(exp.rewardMaterials ?? {}) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
      });
      const nextAwk = { ...prev.heroAwakening };
      (exp.rewardShards ?? []).forEach((sh) => {
        const cur = nextAwk[sh.heroId] ?? { stars: 1, shards: 0 };
        nextAwk[sh.heroId] = { ...cur, shards: cur.shards + sh.amount };
      });
      const nextCleared = { ...prev.clearedDungeons };
      if (exp.won) nextCleared[exp.dungeonId] = (nextCleared[exp.dungeonId] ?? 0) + 1;
      let next: GameState = {
        ...prev,
        gold: prev.gold + (exp.rewardGold ?? 0),
        materials: nextMats,
        heroAwakening: nextAwk,
        gems: [...(exp.rewardGems ?? []), ...prev.gems],
        relicChest: { ...prev.relicChest, tickets: prev.relicChest.tickets + (exp.rewardTickets ?? 0) },
        clearedDungeons: nextCleared,
        expeditions: prev.expeditions.filter((e) => e.id !== expeditionId),
        stats: { ...prev.stats, totalExpeditions: prev.stats.totalExpeditions + 1 },
      };
      next = advanceDailyMission(next, 'expedition', 1);
      next = addForgePassXp(next, 32);
      return next;
    });
    pushToast('Hadiah ekspedisi diklaim!', 'amber');
  }, [pushToast]);

  const handleChallengeAbyss = useCallback((floor: number, heroIds: string[]) => {
    setState((prev) => {
      let useQi = false;
      const nextPotions = { ...prev.potions };
      if (prev.automation.autoPotionQi && (nextPotions.qi_pill ?? 0) > 0) {
        nextPotions.qi_pill -= 1;
        useQi = true;
      }
      const res = runAbyssBattle(prev, floor, heroIds, useQi);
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
          highestFloor: res.won ? Math.max(prev.abyssTower.highestFloor, floor) : prev.abyssTower.highestFloor,
          currentFloor: res.won ? floor + 1 : floor,
          lastRunLog: res.logs,
        },
      };
      if (res.won) {
        next = advanceDailyMission(next, 'expedition', 1);
        next = addForgePassXp(next, 28);
        pushToast(`Lantai ${floor} ditaklukkan! +${res.rewardGold}g`, 'jade');
      } else {
        pushToast(`Kalah di Lantai ${floor}. Tingkatkan CP regu!`, 'crimson');
      }
      return next;
    });
  }, [pushToast]);

  const handleAttackBoss = useCallback((heroIds: string[]) => {
    setState((prev) => {
      if (prev.worldBoss.attacksLeft <= 0 || prev.worldBoss.currentHp <= 0) return prev;
      let dmg = 0;
      let passiveBossMult = 0;
      heroIds.forEach((hid) => {
        const s = computeHeroStats(prev, hid);
        passiveBossMult += getHeroAwakeningInfo(prev, hid).bossDmgPct;
        dmg += Math.round(s.cp * (6 + Math.random() * 4) * (1 + s.bossDmg / 100));
      });
      dmg = Math.round(dmg * (1 + passiveBossMult / 100));
      const res = services.worldBoss.submitDamage(prev.worldBoss, prev.workshopName, dmg);
      services.worldFeed.broadcastEvent({
        tag: 'Boss',
        text: `${prev.workshopName} mencatat ${dmg.toLocaleString('id-ID')} damage ke ${prev.worldBoss.name}!`,
        color: '#f97316',
      });
      pushToast(`Serangan mengenai Boss! ${dmg.toLocaleString('id-ID')} Damage!`, 'amber');
      return addForgePassXp({ ...prev, worldBoss: res.boss, stats: { ...prev.stats, totalBossDamage: prev.stats.totalBossDamage + dmg } }, 35);
    });
  }, [pushToast]);

  const handleClaimBossReward = useCallback(() => {
    setState((prev) => {
      if (prev.worldBoss.claimedCycle || prev.worldBoss.playerDamage <= 0) return prev;
      const rank = services.worldBoss.getPlayerRank(prev.worldBoss, prev.workshopName);
      const reward = services.worldBoss.getTierReward(rank, prev.worldBoss.cycleId);
      return {
        ...prev,
        inbox: [
          {
            id: `boss_${prev.worldBoss.cycleId}_${Date.now()}`,
            title: `Hadiah World Boss (${reward.label})`,
            sender: 'Dewan Murim',
            body: `Selamat atas peringkat ${reward.label} melawan ${prev.worldBoss.name}!`,
            createdAt: Date.now(),
            claimed: false,
            rewardGold: reward.gold,
            rewardStones: reward.stones,
            rewardTickets: 1,
            rewardStabilizer: reward.stabilizer,
            rewardStarSeal: reward.starSeal,
            rewardMaterials: { demon_core: reward.demonCores, phoenix_ingot: reward.phoenix },
          },
          ...prev.inbox,
        ],
        worldBoss: { ...prev.worldBoss, claimedCycle: true },
      };
    });
    pushToast('Hadiah World Boss dikirim ke Kotak Surat!', 'jade');
  }, [pushToast]);

  const handleUsePotion = useCallback((id: BuffPotionId, opts?: { silent?: boolean }): boolean => {
    const cur = stateRef.current;
    if ((cur.potions[id] ?? 0) <= 0) return false;
    const expiresAt = Math.max(Date.now(), cur.activeBuffs[id] ?? 0) + POTION_MAP[id].durationSec * 1000;
    stateRef.current = {
      ...cur,
      potions: { ...cur.potions, [id]: cur.potions[id] - 1 },
      activeBuffs: { ...cur.activeBuffs, [id]: expiresAt },
    };
    setState((prev) => {
      if ((prev.potions[id] ?? 0) <= 0) return prev;
      const exp = Math.max(Date.now(), prev.activeBuffs[id] ?? 0) + POTION_MAP[id].durationSec * 1000;
      return { ...prev, potions: { ...prev.potions, [id]: prev.potions[id] - 1 }, activeBuffs: { ...prev.activeBuffs, [id]: exp } };
    });
    playRepeatSfx('quench');
    if (!opts?.silent) pushToast(`${POTION_MAP[id].name} aktif (+5 menit)!`, 'jade');
    return true;
  }, [playRepeatSfx, pushToast]);

  const handleCraftPotion = useCallback((id: PotionId, opts?: { silent?: boolean }): boolean => {
    const def = POTION_MAP[id];
    const cur = stateRef.current;
    if (!canAffordMaterials(cur.materials, def.craftMaterials)) return false;
    const nextMats = { ...cur.materials };
    (Object.entries(def.craftMaterials) as [MaterialId, number][]).forEach(([k, v]) => {
      nextMats[k] = Math.max(0, (nextMats[k] ?? 0) - v);
    });
    stateRef.current =
      id === 'stabilizer'
        ? { ...cur, materials: nextMats, consumables: { ...cur.consumables, stabilizer: (cur.consumables.stabilizer ?? 0) + 1 } }
        : { ...cur, materials: nextMats, potions: { ...cur.potions, [id]: (cur.potions[id] ?? 0) + 1 } };
    setState((prev) => {
      if (!canAffordMaterials(prev.materials, def.craftMaterials)) return prev;
      const nm = { ...prev.materials };
      (Object.entries(def.craftMaterials) as [MaterialId, number][]).forEach(([k, v]) => {
        nm[k] = Math.max(0, (nm[k] ?? 0) - v);
      });
      if (id === 'stabilizer') {
        return { ...prev, materials: nm, consumables: { ...prev.consumables, stabilizer: (prev.consumables.stabilizer ?? 0) + 1 } };
      }
      return { ...prev, materials: nm, potions: { ...prev.potions, [id]: (prev.potions[id] ?? 0) + 1 } };
    });
    playRepeatSfx('quench');
    if (!opts?.silent) pushToast(`Berhasil meracik ${def.name}!`, 'jade');
    return true;
  }, [playRepeatSfx, pushToast]);

  const handleBuyPotion = useCallback((id: PotionId, opts?: { silent?: boolean }): boolean => {
    const def = POTION_MAP[id];
    const cur = stateRef.current;
    if (cur.gold < def.buyPrice) return false;
    stateRef.current =
      id === 'stabilizer'
        ? { ...cur, gold: cur.gold - def.buyPrice, consumables: { ...cur.consumables, stabilizer: (cur.consumables.stabilizer ?? 0) + 1 } }
        : { ...cur, gold: cur.gold - def.buyPrice, potions: { ...cur.potions, [id]: (cur.potions[id] ?? 0) + 1 } };
    setState((prev) => {
      if (prev.gold < def.buyPrice) return prev;
      if (id === 'stabilizer') {
        return { ...prev, gold: prev.gold - def.buyPrice, consumables: { ...prev.consumables, stabilizer: (prev.consumables.stabilizer ?? 0) + 1 } };
      }
      return { ...prev, gold: prev.gold - def.buyPrice, potions: { ...prev.potions, [id]: (prev.potions[id] ?? 0) + 1 } };
    });
    playRepeatSfx('coins');
    if (!opts?.silent) pushToast(`Membeli ${def.name} (${def.buyPrice}g)`, 'amber');
    return true;
  }, [playRepeatSfx, pushToast]);

  const handleRelicPull = useCallback((count: 1 | 10, useTickets: boolean): RelicPullResult[] | null => {
    const s = stateRef.current;
    const goldCost = count === 10 ? 1350 : 150;
    if (useTickets && s.relicChest.tickets < count) return null;
    if (!useTickets && s.gold < goldCost) return null;
    const pull = rollRelicChestPull(count, s.relicChest.pity);
    setState((prev) => {
      const nextMats = { ...prev.materials };
      (Object.entries(pull.mats) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
      });
      const nextPotions = { ...prev.potions };
      (Object.entries(pull.potions) as [Exclude<PotionId, 'stabilizer'>, number][]).forEach(([k, v]) => {
        nextPotions[k] = (nextPotions[k] ?? 0) + v;
      });
      const nextAwk = { ...prev.heroAwakening };
      pull.shards.forEach((sh) => {
        const cur = nextAwk[sh.heroId] ?? { stars: 1, shards: 0 };
        nextAwk[sh.heroId] = { ...cur, shards: cur.shards + sh.amount };
      });
      return {
        ...prev,
        gold: prev.gold - (useTickets ? 0 : goldCost) + pull.goldBonus,
        materials: nextMats,
        potions: nextPotions,
        heroAwakening: nextAwk,
        gems: [...pull.gems, ...prev.gems],
        consumables: {
          stabilizer: (prev.consumables.stabilizer ?? 0) + pull.stabilizers,
          reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + pull.reforgeCrystals,
          starSeal: (prev.consumables.starSeal ?? 0) + pull.starSeals,
        },
        relicChest: { tickets: prev.relicChest.tickets - (useTickets ? count : 0), pity: pull.newPity, totalPulls: prev.relicChest.totalPulls + count },
      };
    });
    audioEngine.playGong(count === 10 ? 'grand' : 'medium');
    return pull.results;
  }, []);

  const handleClaimMail = useCallback((mailId: string) => {
    setState((prev) => {
      const m = prev.inbox.find((x) => x.id === mailId && !x.claimed);
      if (!m) return prev;
      const nextMats = { ...prev.materials };
      if (m.rewardStones) nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + m.rewardStones;
      if (m.rewardMaterials) {
        (Object.entries(m.rewardMaterials) as [MaterialId, number][]).forEach(([k, v]) => {
          nextMats[k] = (nextMats[k] ?? 0) + v;
        });
      }
      const nextPotions = { ...prev.potions };
      if (m.rewardPotions) {
        (Object.entries(m.rewardPotions) as [Exclude<PotionId, 'stabilizer'>, number][]).forEach(([k, v]) => {
          nextPotions[k] = (nextPotions[k] ?? 0) + v;
        });
      }
      return {
        ...prev,
        gold: prev.gold + (m.rewardGold ?? 0),
        materials: nextMats,
        potions: nextPotions,
        consumables: {
          stabilizer: (prev.consumables.stabilizer ?? 0) + (m.rewardStabilizer ?? 0),
          reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + (m.rewardReforge ?? 0),
          starSeal: (prev.consumables.starSeal ?? 0) + (m.rewardStarSeal ?? 0),
        },
        relicChest: { ...prev.relicChest, tickets: prev.relicChest.tickets + (m.rewardTickets ?? 0) },
        inbox: prev.inbox.map((x) => (x.id === mailId ? { ...x, claimed: true } : x)),
      };
    });
    audioEngine.playCoins();
    pushToast('Hadiah surat diklaim!', 'jade');
  }, [pushToast]);

  const handleClaimAllRewards = useCallback(() => {
    const res = claimAllInternal(stateRef.current);
    if (res.count === 0) {
      pushToast('Tidak ada hadiah siap klaim saat ini.', 'amber');
      return;
    }
    setState(res.next);
    audioEngine.playCoins();
    pushToast(`Klaim Semua: ${res.count} hadiah (+${res.goldGained}g)!`, 'jade');
  }, [claimAllInternal, pushToast]);

  const handleRedeemCode = useCallback((rawCode: string): { ok: boolean; msg: string } => {
    const code = rawCode.trim().toUpperCase();
    const reward = REDEEM_CODES[code];
    if (!reward) return { ok: false, msg: `Kode "${code}" tidak ditemukan.` };
    if (stateRef.current.redeemedCodes.includes(code)) return { ok: false, msg: `Kode "${code}" sudah pernah diklaim.` };
    setState((prev) => {
      const nextMats = { ...prev.materials };
      if (reward.stones) nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + reward.stones;
      if (reward.mats) {
        (Object.entries(reward.mats) as [MaterialId, number][]).forEach(([k, v]) => {
          nextMats[k] = (nextMats[k] ?? 0) + v;
        });
      }
      const nextPotions = { ...prev.potions };
      if (reward.potions) {
        (Object.entries(reward.potions) as [Exclude<PotionId, 'stabilizer'>, number][]).forEach(([k, v]) => {
          nextPotions[k] = (nextPotions[k] ?? 0) + v;
        });
      }
      return {
        ...prev,
        gold: prev.gold + reward.gold,
        materials: nextMats,
        potions: nextPotions,
        consumables: {
          stabilizer: (prev.consumables.stabilizer ?? 0) + (reward.stabilizer ?? 0),
          reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + (reward.reforge ?? 0),
          starSeal: (prev.consumables.starSeal ?? 0) + (reward.starSeal ?? 0),
        },
        relicChest: { ...prev.relicChest, tickets: prev.relicChest.tickets + (reward.tickets ?? 0) },
        redeemedCodes: [...prev.redeemedCodes, code],
      };
    });
    audioEngine.playGong('medium');
    return { ok: true, msg: `Berhasil! Hadiah ${reward.label} masuk ke akun.` };
  }, []);

  const handleBuyUpgrade = useCallback((key: WorkshopKey, opts?: { silent?: boolean }): boolean => {
    const meta = WORKSHOP_META[key];
    const cur = stateRef.current;
    const current = cur.upgrades[key];
    if (current >= meta.maxLevel) return false;
    const cost = getUpgradeCost(key, current);
    if (cur.gold < cost) {
      if (!opts?.silent) pushToast('Gold tidak cukup untuk upgrade bengkel!', 'crimson');
      return false;
    }
    stateRef.current = {
      ...cur,
      gold: cur.gold - cost,
      upgrades: { ...cur.upgrades, [key]: current + 1 },
    };
    setState((prev) => {
      const lv = prev.upgrades[key];
      const c = getUpgradeCost(key, lv);
      if (lv >= meta.maxLevel || prev.gold < c) return prev;
      return { ...prev, gold: prev.gold - c, upgrades: { ...prev.upgrades, [key]: lv + 1 } };
    });
    playRepeatSfx('gong');
    if (!opts?.silent) pushToast(`${meta.name} naik ke Level ${current + 1}!`, 'jade');
    return true;
  }, [playRepeatSfx, pushToast]);

  const handleNextDay = useCallback(() => {
    setState((prev) => {
      const nextDay = prev.day + 1;
      const nextEvent = MARKET_EVENTS[nextDay % MARKET_EVENTS.length];
      pushToast(`Hari ${nextDay}: ${nextEvent.name} (${nextEvent.badge})`, 'amber');
      const nextCustomers: typeof prev.customers = [];
      for (let i = 0; i < 3; i++) nextCustomers.push(generateCustomer({ ...prev, eventId: nextEvent.id }, nextCustomers));
      return { ...prev, day: nextDay, salesToday: 0, eventId: nextEvent.id, customers: nextCustomers };
    });
  }, [pushToast]);

  const handleClaimMission = useCallback((missionId: string) => {
    setState((prev) => {
      const m = prev.dailyMissions.missions.find((x) => x.id === missionId);
      if (!m || m.claimed || m.progress < m.target) return prev;
      return addForgePassXp(
        {
          ...prev,
          gold: prev.gold + m.rewardGold,
          materials: { ...prev.materials, enhance_stone: (prev.materials.enhance_stone ?? 0) + m.rewardStones },
          dailyMissions: { ...prev.dailyMissions, missions: prev.dailyMissions.missions.map((x) => (x.id === missionId ? { ...x, claimed: true } : x)) },
        },
        m.rewardPassXp,
      );
    });
    audioEngine.playCoins();
    pushToast('Hadiah Misi Harian diklaim!', 'jade');
  }, [pushToast]);

  const handleClaimLogin = useCallback((dayIndex: number) => {
    const r = LOGIN_REWARDS_7D[dayIndex];
    if (!r) return;
    const today = getTodayKey();
    setState((prev) => {
      if (prev.loginStreak.lastClaimDate === today || prev.loginStreak.claimedDays.includes(dayIndex)) return prev;
      const nextMats = { ...prev.materials };
      (Object.entries(r.materials ?? {}) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
      });
      let nextInv = prev.inventory;
      if (r.epicChest) nextInv = [createCraftedItem(BLUEPRINTS[Math.floor(Math.random() * BLUEPRINTS.length)], 88, prev.upgrades.anvil, 'legendary'), ...nextInv];
      return {
        ...prev,
        gold: prev.gold + r.gold,
        materials: nextMats,
        inventory: nextInv,
        consumables: {
          stabilizer: (prev.consumables.stabilizer ?? 0) + (r.stabilizer ?? 0),
          reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + (r.reforge ?? 0),
          starSeal: prev.consumables.starSeal ?? 0,
        },
        loginStreak: { lastClaimDate: today, dayIndex: Math.min(LOGIN_REWARDS_7D.length - 1, dayIndex + 1), claimedDays: [...prev.loginStreak.claimedDays, dayIndex] },
      };
    });
    audioEngine.playCoins();
    pushToast(`Hadiah Login Hari ${r.day} diklaim!`, 'amber');
  }, [pushToast]);

  const handleClaimPassLevel = useCallback((level: number) => {
    const reward = getForgePassReward(level);
    setState((prev) => {
      if (prev.forgePass.level < level || prev.forgePass.claimedLevels.includes(level)) return prev;
      return {
        ...prev,
        gold: prev.gold + reward.gold,
        materials: { ...prev.materials, enhance_stone: (prev.materials.enhance_stone ?? 0) + reward.stones },
        consumables: {
          stabilizer: (prev.consumables.stabilizer ?? 0) + (reward.stabilizer ?? 0),
          reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + (reward.reforge ?? 0),
          starSeal: prev.consumables.starSeal ?? 0,
        },
        activeTitleId: reward.titleId ?? prev.activeTitleId,
        forgePass: { ...prev.forgePass, claimedLevels: [...prev.forgePass.claimedLevels, level] },
      };
    });
    audioEngine.playCoins();
    pushToast(`Hadiah Forge Pass Lv.${level} diklaim!`, 'jade');
  }, [pushToast]);

  const handleClaimAchievement = useCallback((achId: string) => {
    const ach = ACHIEVEMENTS.find((a) => a.id === achId);
    if (!ach) return;
    setState((prev) =>
      prev.achievements.claimedIds.includes(achId)
        ? prev
        : {
            ...prev,
            gold: prev.gold + ach.rewardGold,
            activeTitleId: ach.titleId,
            achievements: { unlockedIds: Array.from(new Set([...prev.achievements.unlockedIds, achId])), claimedIds: [...prev.achievements.claimedIds, achId] },
          },
    );
    audioEngine.playGong('medium');
    pushToast(`Gelar “${TITLE_MAP[ach.titleId]?.name}” aktif!`, 'amber');
  }, [pushToast]);

  const handleClaimOfflineReward = useCallback(() => {
    if (!offlineReward) return;
    audioEngine.playCoins();
    setState((prev) => {
      const nextMats = { ...prev.materials };
      (Object.entries(offlineReward.materials) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
      });
      return { ...prev, gold: prev.gold + offlineReward.gold, materials: nextMats };
    });
    setOfflineReward(null);
  }, [offlineReward]);

  const handleImportState = useCallback((next: GameState) => {
    setState(next);
    persistNow(next);
    pushToast('Data save berhasil dipulihkan!', 'jade');
  }, [persistNow, pushToast]);

  const handleResetState = useCallback(() => {
    services.save.clear();
    const fresh = createInitialState();
    setState(fresh);
    persistNow(fresh);
    pushToast('Data game direset ke awal.', 'amber');
  }, [persistNow, pushToast]);

  const handleToggleTicker = useCallback(() => {
    setState((prev) => ({ ...prev, uiPrefs: { showTicker: !prev.uiPrefs.showTicker } }));
  }, []);

  const handleAudioChange = useCallback((patch: Partial<GameState['audio']>) => {
    setState((prev) => ({ ...prev, audio: { ...prev.audio, ...patch } }));
  }, []);

  const handleToggleElixirAuto = useCallback((id: BuffPotionId) => {
    setState((prev) => ({
      ...prev,
      automation: {
        ...prev.automation,
        autoPotionElixirs: { ...prev.automation.autoPotionElixirs, [id]: !prev.automation.autoPotionElixirs[id] },
      },
    }));
  }, []);

  const handleRenameWorkshop = useCallback((name: string) => {
    setState((prev) => ({ ...prev, workshopName: name }));
    pushToast(`Nama bengkel diubah menjadi “${name}”!`, 'jade');
  }, [pushToast]);

  const handleSelectTitle = useCallback((titleId: string | null) => {
    setState((prev) => ({ ...prev, activeTitleId: titleId }));
  }, []);

  return {
    state,
    event,
    repLv,
    totalRosterCp,
    playerRank,
    activeAutoCount,
    claimableCount,
    unreadMailCount,
    completedExpCount,
    lastSavedAt,
    offlineReward,
    activeTab,
    setActiveTab,
    forgeSubTab,
    setForgeSubTab,
    forgeSelectedItemId,
    setForgeSelectedItemId,
    forgeSelectedGemId,
    setForgeSelectedGemId,
    openWorkshopForItem,
    openWorkshopForGem,
    modals,
    setModal,
    closeTopModal,
    toasts,
    pushToast,
    persistNow,
    handlePatchAutomation,
    handlePatchSquad,
    handleUnlockSquad,
    handleBatchForge,
    handleToggleElixirAuto,
    handleToggleTicker,
    handleAudioChange,
    handleRenameWorkshop,
    handleSelectTitle,
    handleStartForge,
    handleCompleteForge,
    handleSellItem,
    handleNegotiate,
    handleBuyMaterial,
    handleListAuction,
    handleCreatePlayerAuction,
    handleClaimAuction,
    handleBidMarketAuction,
    handleBuyoutMarketAuction,
    handleClaimWonMarketAuction,
    handleRefreshMarketAuctions,
    handleBuyBlackMarket,
    handleToggleLock,
    handleEnhance,
    handleAscendItem,
    handleRollReforge,
    handleApplyReforge,
    handleSocketGem,
    handleUnsocketGem,
    handleFuseGems,
    handleFuseAllGems,
    handleAscendGem,
    handleSalvageOne,
    handleAutoSalvage,
    handleEquipItem,
    handleAutoEquipHero,
    handleAwakenHero,
    handleStartExpedition,
    handleClaimExpedition,
    handleChallengeAbyss,
    handleAttackBoss,
    handleClaimBossReward,
    handleUsePotion,
    handleCraftPotion,
    handleBuyPotion,
    handleRelicPull,
    handleClaimMail,
    handleClaimAllRewards,
    handleRedeemCode,
    handleBuyUpgrade,
    handleNextDay,
    handleClaimMission,
    handleClaimLogin,
    handleClaimPassLevel,
    handleClaimAchievement,
    handleClaimOfflineReward,
    handleImportState,
    handleResetState,
  };
}

type GameContextValue = ReturnType<typeof useGameController>;
const GameContext = createContext<GameContextValue | null>(null);

export const GameProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const value = useGameController();
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
};

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used within GameProvider');
  return ctx;
}
