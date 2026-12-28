import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anvil,
  ArrowUpCircle,
  Award,
  Backpack,
  Calendar,
  Coins,
  Compass,
  ScrollText,
  Settings,
  Sparkles,
  Store,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { audioEngine } from './game/audio';
import {
  ACHIEVEMENTS,
  BLUEPRINTS,
  EVENT_MAP,
  HEROES,
  LOGIN_REWARDS_7D,
  MARKET_EVENTS,
  MATERIAL_MAP,
  RARITY_META,
  SLOT_ORDER,
  TITLE_MAP,
  WORKSHOP_META,
  addForgePassXp,
  advanceDailyMission,
  buildExpedition,
  canAffordMaterials,
  computeHeroStats,
  createCraftedItem,
  createInitialState,
  generateBlackMarketOffers,
  generateCustomer,
  getAchievementMetric,
  getActiveTitle,
  getEnhanceInfo,
  getForgePassReward,
  getItemPowerScore,
  getReputationLevel,
  getSalvageYield,
  getTodayKey,
  getTotalRosterCp,
  getUpgradeCost,
  reforgeItemSubStats,
  resolveExpedition,
  runAbyssBattle,
} from './game/engine';
import { services } from './services';
import type {
  BlackMarketOffer,
  BlueprintDef,
  CraftedItem,
  GameState,
  MaterialId,
  OfflineReward,
  SlotId,
  TabId,
  WorkshopKey,
  WorldFeedItem,
} from './types';
import { ForgeCanvas } from './components/ForgeCanvas';
import { ShopTab } from './components/ShopTab';
import { InventoryTab } from './components/InventoryTab';
import { ExpeditionTab } from './components/ExpeditionTab';
import { WorldFeedTicker } from './components/WorldFeedTicker';
import { LiveOpsDrawer } from './components/LiveOpsDrawer';
import { LeaderboardModal } from './components/LeaderboardModal';
import { SettingsModal } from './components/SettingsModal';

interface Toast {
  id: number;
  msg: string;
  tone: 'amber' | 'jade' | 'crimson';
}

export function App() {
  const [boot] = useState(() => services.save.load());
  const [state, setState] = useState<GameState>(boot.state);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [lastSavedAt, setLastSavedAt] = useState<number>(boot.state.savedAt || Date.now());
  const [offlineReward, setOfflineReward] = useState<OfflineReward | null>(boot.offlineReward);
  const [activeTab, setActiveTab] = useState<TabId>('forge');
  const [showUpgrades, setShowUpgrades] = useState(false);
  const [showLiveOps, setShowLiveOps] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [worldFeed, setWorldFeed] = useState<WorldFeedItem[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const repLv = getReputationLevel(state.reputation);

  const pushToast = useCallback((msg: string, tone: 'amber' | 'jade' | 'crimson' = 'amber') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, msg, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  useEffect(() => {
    if (boot.migratedFromV1) {
      pushToast('Save v1 berhasil dimigrasi otomatis ke Murim Forge v2.0!', 'jade');
    }
  }, [boot.migratedFromV1, pushToast]);

  // Subscribe to simulated live World Feed ticker
  useEffect(() => {
    const unsub = services.worldFeed.subscribeFeed(setWorldFeed);
    services.worldFeed.startSimulatedTicker();
    return () => {
      unsub();
      services.worldFeed.stopSimulatedTicker();
    };
  }, []);

  // Sync audio settings & unlock on first user interaction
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

  // Immediate save helper + periodic auto-save + beforeunload/visibilitychange
  const persistNow = useCallback((target?: GameState) => {
    const ts = services.save.save(target ?? stateRef.current);
    setLastSavedAt(ts);
  }, []);

  useEffect(() => {
    persistNow(state);
  }, [state, persistNow]);

  useEffect(() => {
    const iv = window.setInterval(() => persistNow(), 15_000);
    const onHide = () => persistNow();
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener('beforeunload', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [persistNow]);

  // Background game loop: Expeditions, Auction bidding wars, Black Market restock, World Boss DPS
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setState((prev) => {
        let changed = false;
        let next = prev;

        // 1. Expeditions
        if (prev.expeditions.some((e) => !e.completed && now >= e.startedAt + e.durationMs)) {
          changed = true;
          next = {
            ...next,
            expeditions: next.expeditions.map((e) =>
              !e.completed && now >= e.startedAt + e.durationMs ? resolveExpedition(next, e) : e,
            ),
          };
        }

        // 2. Auctions (45s real-time AI bidding wars)
        if (next.auction.listings.some((l) => !l.settled)) {
          const ticked = services.auction.tickListings(next.auction.listings, now);
          if (ticked.newBids.length > 0 || ticked.newlySettled.length > 0) {
            changed = true;
            next = { ...next, auction: { ...next.auction, listings: ticked.listings } };
            ticked.newlySettled.forEach((auc) => {
              services.worldFeed.broadcastEvent({
                tag: 'Lelang',
                text: `${auc.highestBidder} memenangkan ${auc.item.name} milik ${prev.workshopName} (${auc.currentBid}g)!`,
                color: '#c084fc',
              });
            });
          }
        }

        // 3. Black Market restock timer
        if (now >= next.blackMarket.nextRestockAt) {
          changed = true;
          next = {
            ...next,
            blackMarket: {
              nextRestockAt: now + 3 * 60 * 1000,
              offers: generateBlackMarketOffers(next.day),
            },
          };
        }

        // 4. World Boss tick
        const tickedBoss = services.worldBoss.tickBoss(next.worldBoss, now);
        if (tickedBoss !== next.worldBoss) {
          changed = true;
          next = { ...next, worldBoss: tickedBoss };
        }

        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const totalRosterCp = useMemo(() => getTotalRosterCp(state), [state]);
  const playerRank = useMemo(
    () => services.leaderboard.submitPlayerScore(state, totalRosterCp).rank,
    [state, totalRosterCp],
  );

  // Claimable Live-Ops red badge count
  const claimableCount = useMemo(() => {
    const today = getTodayKey();
    let count = 0;
    count += state.dailyMissions.missions.filter((m) => m.progress >= m.target && !m.claimed).length;
    if (state.loginStreak.lastClaimDate !== today && state.loginStreak.dayIndex < LOGIN_REWARDS_7D.length) count += 1;
    count += Array.from({ length: state.forgePass.level }, (_, i) => i + 1).filter(
      (lv) => !state.forgePass.claimedLevels.includes(lv),
    ).length;
    count += ACHIEVEMENTS.filter(
      (a) => getAchievementMetric(state, a.metric) >= a.target && !state.achievements.claimedIds.includes(a.id),
    ).length;
    return count;
  }, [state]);

  // === CORE ACTIONS ===
  const handleStartForge = useCallback((blueprint: BlueprintDef): boolean => {
    let ok = false;
    setState((prev) => {
      if (!canAffordMaterials(prev.materials, blueprint.materials)) return prev;
      ok = true;
      const nextMats = { ...prev.materials };
      (Object.entries(blueprint.materials) as [MaterialId, number][]).forEach(([mid, amt]) => {
        nextMats[mid] = Math.max(0, (nextMats[mid] ?? 0) - amt);
      });
      return { ...prev, materials: nextMats };
    });
    return ok;
  }, []);

  const handleCompleteForge = useCallback(
    (blueprint: BlueprintDef, qualityScore: number): CraftedItem => {
      const luckBonus = getActiveTitle(stateRef.current)?.craftLuckPct ?? 0;
      const item = createCraftedItem(
        blueprint,
        qualityScore,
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
          text: `${stateRef.current.workshopName} menempa ${item.name} [${RARITY_META[item.rarity].label.toUpperCase()}] kualitas ${item.qualityScore}%!`,
          color: RARITY_META[item.rarity].color,
        });
      }
      return item;
    },
    [],
  );

  const handleSellItem = useCallback((customerId: string, itemId: string, price: number, repDelta: number) => {
    setState((prev) => {
      const maxQueue = Math.min(5, 2 + prev.upgrades.rack);
      const remaining = prev.customers.filter((c) => c.id !== customerId);
      while (remaining.length < maxQueue) {
        remaining.push(generateCustomer(prev, remaining));
      }
      const nextSales = prev.salesToday + 1;
      const advanceDay = nextSales >= 4;
      const nextDay = advanceDay ? prev.day + 1 : prev.day;
      const nextEventId = advanceDay ? MARKET_EVENTS[nextDay % MARKET_EVENTS.length].id : prev.eventId;

      let next: GameState = {
        ...prev,
        gold: prev.gold + price,
        reputation: prev.reputation + repDelta,
        day: nextDay,
        salesToday: advanceDay ? 0 : nextSales,
        eventId: nextEventId,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
        customers: remaining,
        stats: { ...prev.stats, totalSold: prev.stats.totalSold + 1 },
      };
      next = advanceDailyMission(next, 'sell', 1);
      next = addForgePassXp(next, 20);
      return next;
    });
  }, []);

  const handleNegotiate = useCallback(
    (customerId: string, action: 'surcharge' | 'discount' | 'decline') => {
      setState((prev) => {
        if (action === 'decline') {
          const rest = prev.customers.filter((c) => c.id !== customerId);
          rest.push(generateCustomer(prev, rest));
          return { ...prev, customers: rest };
        }
        const updated = prev.customers
          .map((c) => {
            if (c.id !== customerId) return c;
            if (action === 'surcharge') {
              return { ...c, surcharged: true, priceMult: c.priceMult * 1.25, patience: c.patience - 35 };
            }
            return { ...c, discounted: true, priceMult: c.priceMult * 0.85, patience: Math.min(c.maxPatience, c.patience + 20) };
          })
          .filter((c) => c.patience > 0);
        if (updated.length < prev.customers.length) {
          pushToast('Pelanggan kehilangan kesabaran dan pergi!', 'crimson');
          updated.push(generateCustomer(prev, updated));
        }
        return {
          ...prev,
          reputation: action === 'discount' ? prev.reputation + 5 : prev.reputation,
          customers: updated,
        };
      });
    },
    [pushToast],
  );

  const handleBuyMaterial = useCallback((materialId: MaterialId, qty: number) => {
    const def = MATERIAL_MAP[materialId];
    const total = def.buyPrice * qty;
    setState((prev) => {
      if (prev.gold < total) return prev;
      return {
        ...prev,
        gold: prev.gold - total,
        materials: { ...prev.materials, [materialId]: (prev.materials[materialId] ?? 0) + qty },
      };
    });
  }, []);

  const handleListAuction = useCallback(
    (itemId: string, startPrice: number) => {
      setState((prev) => {
        const item = prev.inventory.find((i) => i.id === itemId && !i.locked && !i.equippedBy);
        if (!item) return prev;
        const listing = services.auction.createListing(item, startPrice);
        services.worldFeed.broadcastEvent({
          tag: 'Lelang',
          text: `${prev.workshopName} membuka lelang ${item.name} (${startPrice}g)!`,
          color: '#c084fc',
        });
        return {
          ...prev,
          inventory: prev.inventory.filter((i) => i.id !== itemId),
          auction: { ...prev.auction, listings: [listing, ...prev.auction.listings] },
        };
      });
      pushToast('Item dititipkan di Rumah Lelang (45 detik)!', 'jade');
    },
    [pushToast],
  );

  const handleClaimAuction = useCallback(
    (listingId: string) => {
      setState((prev) => {
        const res = services.auction.claimSold(prev, listingId);
        if (!res) return prev;
        return {
          ...prev,
          gold: prev.gold + res.goldGained,
          auction: {
            listings: prev.auction.listings.filter((l) => l.id !== listingId),
            history: [
              { id: listingId, itemName: res.itemName, soldPrice: res.goldGained, winner: res.winner, at: Date.now() },
              ...prev.auction.history.slice(0, 15),
            ],
          },
          stats: { ...prev.stats, auctionsWon: prev.stats.auctionsWon + 1 },
        };
      });
      pushToast('Hasil lelang berhasil diklaim!', 'amber');
    },
    [pushToast],
  );

  const handleBuyBlackMarket = useCallback(
    (offer: BlackMarketOffer) => {
      setState((prev) => {
        const live = prev.blackMarket.offers.find((o) => o.id === offer.id);
        if (!live || live.stock <= 0 || prev.gold < live.price) return prev;
        const nextMats = { ...prev.materials };
        const nextCons = { ...prev.consumables };
        let nextInv = prev.inventory;

        if (live.kind === 'material' && live.materialId) {
          nextMats[live.materialId] = (nextMats[live.materialId] ?? 0) + live.qty;
        } else if (live.kind === 'stabilizer') {
          nextCons.stabilizer = (nextCons.stabilizer ?? 0) + live.qty;
        } else if (live.kind === 'reforge') {
          nextCons.reforgeCrystal = (nextCons.reforgeCrystal ?? 0) + live.qty;
        } else if (live.kind === 'chest') {
          const bp = BLUEPRINTS[Math.floor(Math.random() * BLUEPRINTS.length)];
          const roll = Math.random();
          const rarity = roll < 0.08 ? 'mythic' : roll < 0.35 ? 'legendary' : 'epic';
          const rewardItem = createCraftedItem(bp, 86, prev.upgrades.anvil, rarity);
          nextInv = [rewardItem, ...nextInv];
          pushToast(`Peti Relik membuka: ${rewardItem.name} [${RARITY_META[rarity].label}]!`, 'amber');
        }

        return {
          ...prev,
          gold: prev.gold - live.price,
          materials: nextMats,
          consumables: nextCons,
          inventory: nextInv,
          blackMarket: {
            ...prev.blackMarket,
            offers: prev.blackMarket.offers.map((o) => (o.id === offer.id ? { ...o, stock: o.stock - 1 } : o)),
          },
        };
      });
    },
    [pushToast],
  );

  const handleToggleLock = useCallback((itemId: string) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, locked: !it.locked } : it)),
    }));
  }, []);

  const handleEnhance = useCallback(
    (itemId: string, useStabilizer: boolean) => {
      const target = stateRef.current.inventory.find((i) => i.id === itemId);
      if (!target || target.enhanceLevel >= 15) return null;
      const consumingStab = useStabilizer && target.enhanceLevel >= 9 && (stateRef.current.consumables.stabilizer ?? 0) > 0;
      const info = getEnhanceInfo(target, consumingStab);
      if (stateRef.current.gold < info.goldCost || (stateRef.current.materials.enhance_stone ?? 0) < info.stoneCost) {
        return null;
      }

      const success = Math.random() * 100 <= info.effectiveChance;
      const newLevel = success ? target.enhanceLevel + 1 : target.enhanceLevel;
      const newPity = success ? 0 : Math.min(100, (target.enhancePity ?? 0) + 20);

      setState((prev) => {
        let next: GameState = {
          ...prev,
          gold: prev.gold - info.goldCost,
          materials: { ...prev.materials, enhance_stone: prev.materials.enhance_stone - info.stoneCost },
          consumables: consumingStab
            ? { ...prev.consumables, stabilizer: Math.max(0, prev.consumables.stabilizer - 1) }
            : prev.consumables,
          inventory: prev.inventory.map((it) =>
            it.id === itemId ? { ...it, enhanceLevel: newLevel, enhancePity: newPity } : it,
          ),
          stats: { ...prev.stats, highestEnhance: Math.max(prev.stats.highestEnhance, newLevel) },
        };
        next = advanceDailyMission(next, 'enhance', 1);
        next = addForgePassXp(next, success ? 15 : 8);
        return next;
      });

      if (success && (newLevel === 10 || newLevel === 15)) {
        services.worldFeed.broadcastEvent({
          tag: 'Bengkel',
          text: `${stateRef.current.workshopName} menembus +${newLevel} pada ${target.name}!`,
          color: newLevel === 15 ? '#fb7185' : '#10b981',
        });
      }

      return { success, level: newLevel, milestone: info.isMilestone };
    },
    [],
  );

  const handleReforge = useCallback((itemId: string): boolean => {
    if ((stateRef.current.consumables.reforgeCrystal ?? 0) <= 0) return false;
    setState((prev) => ({
      ...prev,
      consumables: { ...prev.consumables, reforgeCrystal: Math.max(0, prev.consumables.reforgeCrystal - 1) },
      inventory: prev.inventory.map((it) => (it.id === itemId ? reforgeItemSubStats(it) : it)),
    }));
    return true;
  }, []);

  const handleSalvageOne = useCallback((itemId: string) => {
    setState((prev) => {
      const item = prev.inventory.find((i) => i.id === itemId);
      if (!item || item.locked || item.equippedBy) return prev;
      const ev = EVENT_MAP[prev.eventId] ?? MARKET_EVENTS[0];
      const gained = getSalvageYield(item, ev);
      const nextMats = { ...prev.materials };
      (Object.entries(gained) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
      });
      return { ...prev, materials: nextMats, inventory: prev.inventory.filter((i) => i.id !== itemId) };
    });
  }, []);

  const handleAutoSalvage = useCallback((): { count: number } => {
    let count = 0;
    setState((prev) => {
      const ev = EVENT_MAP[prev.eventId] ?? MARKET_EVENTS[0];
      const toSalvage = prev.inventory.filter(
        (i) => !i.locked && !i.equippedBy && (i.rarity === 'common' || i.rarity === 'rare'),
      );
      if (toSalvage.length === 0) return prev;
      count = toSalvage.length;
      const ids = new Set(toSalvage.map((i) => i.id));
      const nextMats = { ...prev.materials };
      toSalvage.forEach((it) => {
        const gained = getSalvageYield(it, ev);
        (Object.entries(gained) as [MaterialId, number][]).forEach(([k, v]) => {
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

      const nextInv = prev.inventory.map((it) => {
        if (it.id === oldItemId && it.id !== itemId) return { ...it, equippedBy: null };
        if (it.id === itemId) return { ...it, equippedBy: heroId };
        return it;
      });
      return { ...prev, heroLoadouts: nextLoadouts, inventory: nextInv };
    });
  }, []);

  const handleAutoEquipHero = useCallback((heroId: string) => {
    setState((prev) => {
      const nextLoadouts = { ...prev.heroLoadouts };
      const heroLoad = { ...(nextLoadouts[heroId] ?? {}) };
      const assigned = new Map<string, string | null>();
      prev.inventory.forEach((i) => assigned.set(i.id, i.equippedBy));

      SLOT_ORDER.forEach((slot) => {
        const candidates = prev.inventory
          .filter((i) => i.slot === slot && (assigned.get(i.id) === null || assigned.get(i.id) === heroId))
          .sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a));
        const best = candidates[0];
        if (!best) return;
        const prevId = heroLoad[slot];
        if (prevId && prevId !== best.id) assigned.set(prevId, null);
        heroLoad[slot] = best.id;
        assigned.set(best.id, heroId);
      });

      nextLoadouts[heroId] = heroLoad;
      return {
        ...prev,
        heroLoadouts: nextLoadouts,
        inventory: prev.inventory.map((i) => ({ ...i, equippedBy: assigned.get(i.id) ?? null })),
      };
    });
  }, []);

  const handleStartExpedition = useCallback((dungeonId: string, heroIds: string[]) => {
    setState((prev) => ({
      ...prev,
      expeditions: [buildExpedition(prev, dungeonId, heroIds), ...prev.expeditions],
    }));
  }, []);

  const handleClaimExpedition = useCallback(
    (expeditionId: string) => {
      setState((prev) => {
        const exp = prev.expeditions.find((e) => e.id === expeditionId);
        if (!exp || !exp.completed) return prev;
        const nextMats = { ...prev.materials };
        (Object.entries(exp.rewardMaterials ?? {}) as [MaterialId, number][]).forEach(([k, v]) => {
          nextMats[k] = (nextMats[k] ?? 0) + v;
        });
        const nextCleared = { ...prev.clearedDungeons };
        if (exp.won) nextCleared[exp.dungeonId] = (nextCleared[exp.dungeonId] ?? 0) + 1;

        let next: GameState = {
          ...prev,
          gold: prev.gold + (exp.rewardGold ?? 0),
          materials: nextMats,
          clearedDungeons: nextCleared,
          expeditions: prev.expeditions.filter((e) => e.id !== expeditionId),
          stats: { ...prev.stats, totalExpeditions: prev.stats.totalExpeditions + 1 },
        };
        next = advanceDailyMission(next, 'expedition', 1);
        next = addForgePassXp(next, 32);
        return next;
      });
      pushToast('Hadiah ekspedisi diklaim!', 'amber');
    },
    [pushToast],
  );

  const handleChallengeAbyss = useCallback(
    (floor: number, heroIds: string[]) => {
      setState((prev) => {
        const res = runAbyssBattle(prev, floor, heroIds);
        const nextMats = { ...prev.materials };
        if (res.rewardStones > 0) nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + res.rewardStones;
        if (res.rareMat && res.rareQty) nextMats[res.rareMat] = (nextMats[res.rareMat] ?? 0) + res.rareQty;

        const nextCons = {
          stabilizer: (prev.consumables.stabilizer ?? 0) + res.rewardStabilizer,
          reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + res.rewardReforge,
        };

        let next: GameState = {
          ...prev,
          gold: prev.gold + res.rewardGold,
          materials: nextMats,
          consumables: nextCons,
          abyssTower: {
            highestFloor: res.won ? Math.max(prev.abyssTower.highestFloor, floor) : prev.abyssTower.highestFloor,
            currentFloor: res.won ? floor + 1 : floor,
            lastRunLog: res.logs,
          },
        };
        if (res.won) {
          next = advanceDailyMission(next, 'expedition', 1);
          next = addForgePassXp(next, 28);
          if (floor % 5 === 0) {
            services.worldFeed.broadcastEvent({
              tag: 'Dunia',
              text: `${prev.workshopName} menaklukkan Boss Menara Abyss Lantai ${floor}!`,
              color: '#c084fc',
            });
          }
          pushToast(`Lantai ${floor} ditaklukkan! +${res.rewardGold}g`, 'jade');
        } else {
          pushToast(`Kalah di Lantai ${floor}. Tingkatkan CP regu!`, 'crimson');
        }
        return next;
      });
    },
    [pushToast],
  );

  const handleAttackBoss = useCallback(
    (heroIds: string[]) => {
      setState((prev) => {
        if (prev.worldBoss.attacksLeft <= 0 || prev.worldBoss.currentHp <= 0) return prev;
        let dmg = 0;
        heroIds.forEach((hid) => {
          const s = computeHeroStats(prev, hid);
          dmg += Math.round(s.cp * (6 + Math.random() * 4) * (1 + s.bossDmg / 100));
        });
        const res = services.worldBoss.submitDamage(prev.worldBoss, prev.workshopName, dmg);
        services.worldFeed.broadcastEvent({
          tag: 'Boss',
          text: `${prev.workshopName} memberikan ${dmg.toLocaleString('id-ID')} damage ke ${prev.worldBoss.name}!`,
          color: '#f97316',
        });
        pushToast(`Serangan mengenai Boss! ${dmg.toLocaleString('id-ID')} Damage!`, 'amber');
        let next: GameState = {
          ...prev,
          worldBoss: res.boss,
          stats: { ...prev.stats, totalBossDamage: prev.stats.totalBossDamage + dmg },
        };
        next = addForgePassXp(next, 35);
        return next;
      });
    },
    [pushToast],
  );

  const handleClaimBossReward = useCallback(() => {
    setState((prev) => {
      if (prev.worldBoss.claimedCycle || prev.worldBoss.playerDamage <= 0) return prev;
      const rank = services.worldBoss.getPlayerRank(prev.worldBoss, prev.workshopName);
      const reward = services.worldBoss.getTierReward(rank);
      return {
        ...prev,
        gold: prev.gold + reward.gold,
        materials: {
          ...prev.materials,
          enhance_stone: (prev.materials.enhance_stone ?? 0) + reward.stones,
          demon_core: (prev.materials.demon_core ?? 0) + reward.demonCores,
          phoenix_ingot: (prev.materials.phoenix_ingot ?? 0) + reward.phoenix,
        },
        consumables: {
          ...prev.consumables,
          stabilizer: (prev.consumables.stabilizer ?? 0) + reward.stabilizer,
        },
        worldBoss: { ...prev.worldBoss, claimedCycle: true },
      };
    });
    pushToast('Hadiah Tier World Boss berhasil diklaim!', 'amber');
  }, [pushToast]);

  const handleBuyUpgrade = useCallback(
    (key: WorkshopKey) => {
      const meta = WORKSHOP_META[key];
      const current = state.upgrades[key];
      if (current >= meta.maxLevel) return;
      const cost = getUpgradeCost(key, current);
      if (state.gold < cost) {
        pushToast('Gold tidak cukup untuk upgrade bengkel!', 'crimson');
        return;
      }
      audioEngine.playGong('medium');
      setState((prev) => ({
        ...prev,
        gold: prev.gold - cost,
        upgrades: { ...prev.upgrades, [key]: current + 1 },
      }));
      pushToast(`${meta.name} naik ke Level ${current + 1}!`, 'jade');
    },
    [pushToast, state.gold, state.upgrades],
  );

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

  // === LIVE-OPS CLAIMS ===
  const handleClaimMission = useCallback(
    (missionId: string) => {
      setState((prev) => {
        const m = prev.dailyMissions.missions.find((x) => x.id === missionId);
        if (!m || m.claimed || m.progress < m.target) return prev;
        let next: GameState = {
          ...prev,
          gold: prev.gold + m.rewardGold,
          materials: { ...prev.materials, enhance_stone: (prev.materials.enhance_stone ?? 0) + m.rewardStones },
          dailyMissions: {
            ...prev.dailyMissions,
            missions: prev.dailyMissions.missions.map((x) => (x.id === missionId ? { ...x, claimed: true } : x)),
          },
        };
        next = addForgePassXp(next, m.rewardPassXp);
        return next;
      });
      audioEngine.playCoins();
      pushToast('Hadiah Misi Harian diklaim!', 'jade');
    },
    [pushToast],
  );

  const handleClaimLogin = useCallback(
    (dayIndex: number) => {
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
        if (r.epicChest) {
          const bp = BLUEPRINTS[Math.floor(Math.random() * BLUEPRINTS.length)];
          nextInv = [createCraftedItem(bp, 88, prev.upgrades.anvil, 'legendary'), ...nextInv];
        }
        return {
          ...prev,
          gold: prev.gold + r.gold,
          materials: nextMats,
          inventory: nextInv,
          consumables: {
            stabilizer: (prev.consumables.stabilizer ?? 0) + (r.stabilizer ?? 0),
            reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + (r.reforge ?? 0),
          },
          loginStreak: {
            lastClaimDate: today,
            dayIndex: Math.min(LOGIN_REWARDS_7D.length - 1, dayIndex + 1),
            claimedDays: [...prev.loginStreak.claimedDays, dayIndex],
          },
        };
      });
      audioEngine.playCoins();
      pushToast(`Hadiah Login Hari ${r.day} diklaim!`, 'amber');
    },
    [pushToast],
  );

  const handleClaimPassLevel = useCallback(
    (level: number) => {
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
          },
          activeTitleId: reward.titleId ?? prev.activeTitleId,
          forgePass: { ...prev.forgePass, claimedLevels: [...prev.forgePass.claimedLevels, level] },
        };
      });
      audioEngine.playCoins();
      pushToast(`Hadiah Forge Pass Lv.${level} diklaim!`, 'jade');
    },
    [pushToast],
  );

  const handleClaimAchievement = useCallback(
    (achId: string) => {
      const ach = ACHIEVEMENTS.find((a) => a.id === achId);
      if (!ach) return;
      setState((prev) => {
        if (prev.achievements.claimedIds.includes(achId)) return prev;
        return {
          ...prev,
          gold: prev.gold + ach.rewardGold,
          activeTitleId: ach.titleId,
          achievements: {
            unlockedIds: Array.from(new Set([...prev.achievements.unlockedIds, achId])),
            claimedIds: [...prev.achievements.claimedIds, achId],
          },
        };
      });
      audioEngine.playGong('medium');
      pushToast(`Gelar “${TITLE_MAP[ach.titleId]?.name}” terbuka & diaktifkan!`, 'amber');
    },
    [pushToast],
  );

  const completedExpCount = state.expeditions.filter((e) => e.completed).length;

  return (
    <div className="app-safe-shell flex h-[100dvh] flex-col overflow-hidden bg-[#0b0b0f] text-[#f2ece1]">
      {/* Compact Responsive Header */}
      <header className="compact-header z-30 flex items-center justify-between gap-2 border-b border-amber-500/25 bg-gradient-to-r from-[#121019] via-[#171420] to-[#121019] px-2.5 py-1.5 shadow-lg shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/60 bg-amber-500/15 text-amber-300">
            <Anvil className="h-4 w-4" />
          </div>
          <div className="leading-tight min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate font-display text-xs lg:text-sm font-bold tracking-wide text-amber-200">
                {state.workshopName}
              </h1>
              <button
                type="button"
                onClick={() => setShowLeaderboard(true)}
                className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 px-1.5 py-0.2 text-[9px] font-bold text-emerald-300 hover:bg-emerald-900"
                title="Papan Peringkat Top 50"
              >
                <Trophy className="h-2.5 w-2.5" />#{playerRank}
              </button>
            </div>
            <div className="flex items-center gap-1 text-[9px] text-zinc-400">
              <Calendar className="h-2.5 w-2.5 text-amber-400/80" />
              <span>H{state.day} · Rep Lv.{repLv}</span>
              <button
                type="button"
                onClick={handleNextDay}
                className="ml-0.5 rounded bg-zinc-800 px-1 text-[8px] text-amber-300 hover:bg-zinc-700"
              >
                +Hari
              </button>
            </div>
          </div>

          <div
            className="hidden items-center gap-1 rounded-xl border px-2 py-1 text-[10px] font-semibold lg:flex shrink-0"
            style={{ color: event.color, borderColor: `${event.color}55`, backgroundColor: `${event.color}18` }}
          >
            <Sparkles className="h-3 w-3" />
            <span>{event.name}: {event.badge}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-black/50 px-2 py-1 text-[11px] font-bold text-amber-300">
            <Coins className="h-3 w-3" />
            {state.gold.toLocaleString('id-ID')}g
          </div>
          <div className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-black/50 px-2 py-1 text-[11px] font-bold text-emerald-300">
            <Award className="h-3 w-3" />
            {state.reputation}
          </div>

          <button
            type="button"
            onClick={() => setShowLiveOps(true)}
            className="relative inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-950/35 px-2 text-[11px] font-bold text-rose-200 hover:bg-rose-900/50"
            title="Misi, Login 7 Hari & Forge Pass"
          >
            <ScrollText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Misi</span>
            {claimableCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                {claimableCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowUpgrades(true)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-950/40 px-2 text-[11px] font-semibold text-amber-200 hover:bg-amber-900/50"
          >
            <ArrowUpCircle className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Upgrade</span>
          </button>

          <button
            type="button"
            onClick={() => setState((prev) => ({ ...prev, audio: { ...prev.audio, muted: !prev.audio.muted } }))}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-zinc-800 bg-black/50 text-amber-300"
            title="Mute / Unmute"
          >
            {state.audio.muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900/70 text-zinc-200 hover:border-amber-400"
            title="Save & Pengaturan"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Simulated Live World Feed Ticker */}
      <WorldFeedTicker
        items={worldFeed}
        visible={state.uiPrefs.showTicker}
        onToggle={() => setState((prev) => ({ ...prev, uiPrefs: { showTicker: !prev.uiPrefs.showTicker } }))}
      />

      {/* Main Content */}
      <main className="compact-main flex-1 overflow-hidden p-2.5 min-h-0">
        {activeTab === 'forge' && (
          <ForgeCanvas
            state={state}
            onStartForge={handleStartForge}
            onCompleteForge={handleCompleteForge}
            onToast={pushToast}
          />
        )}
        {activeTab === 'shop' && (
          <ShopTab
            state={state}
            onSellItem={handleSellItem}
            onNegotiate={handleNegotiate}
            onBuyMaterial={handleBuyMaterial}
            onListAuction={handleListAuction}
            onClaimAuction={handleClaimAuction}
            onBuyBlackMarket={handleBuyBlackMarket}
            onToast={pushToast}
          />
        )}
        {activeTab === 'inventory' && (
          <InventoryTab
            state={state}
            onToggleLock={handleToggleLock}
            onEnhance={handleEnhance}
            onReforge={handleReforge}
            onSalvageOne={handleSalvageOne}
            onAutoSalvage={handleAutoSalvage}
            onToast={pushToast}
          />
        )}
        {activeTab === 'expedition' && (
          <ExpeditionTab
            state={state}
            onEquipItem={handleEquipItem}
            onAutoEquipHero={handleAutoEquipHero}
            onStartExpedition={handleStartExpedition}
            onClaimExpedition={handleClaimExpedition}
            onChallengeAbyss={handleChallengeAbyss}
            onAttackBoss={handleAttackBoss}
            onClaimBossReward={handleClaimBossReward}
            onToast={pushToast}
          />
        )}
      </main>

      {/* Bottom 4-Tab Nav */}
      <nav className="compact-nav z-30 grid grid-cols-4 gap-1.5 border-t border-amber-500/25 bg-[#121019]/95 px-2.5 py-1.5 backdrop-blur-md shrink-0">
        <NavButton active={activeTab === 'forge'} icon={<Anvil className="h-4 w-4" />} label="Bengkel Tempa" onClick={() => setActiveTab('forge')} />
        <NavButton active={activeTab === 'shop'} icon={<Store className="h-4 w-4" />} label="Toko Senjata" badge={state.customers.length} onClick={() => setActiveTab('shop')} />
        <NavButton active={activeTab === 'inventory'} icon={<Backpack className="h-4 w-4" />} label="Inventori & +15" badge={state.inventory.length} onClick={() => setActiveTab('inventory')} />
        <NavButton
          active={activeTab === 'expedition'}
          icon={<Compass className="h-4 w-4" />}
          label="Ekspedisi Hero"
          badge={completedExpCount > 0 ? completedExpCount : state.expeditions.length || undefined}
          badgeTone={completedExpCount > 0 ? 'emerald' : 'sky'}
          onClick={() => setActiveTab('expedition')}
        />
      </nav>

      {/* Toast stack */}
      <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`whitespace-nowrap rounded-xl border px-3.5 py-1.5 text-xs font-semibold shadow-xl backdrop-blur-md ${
              t.tone === 'jade'
                ? 'border-emerald-400/60 bg-emerald-950/90 text-emerald-100'
                : t.tone === 'crimson'
                  ? 'border-rose-400/60 bg-rose-950/90 text-rose-100'
                  : 'border-amber-400/60 bg-amber-950/90 text-amber-100'
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>

      {/* Modals & Drawers */}
      {showLiveOps && (
        <LiveOpsDrawer
          state={state}
          onClose={() => setShowLiveOps(false)}
          onClaimMission={handleClaimMission}
          onClaimLogin={handleClaimLogin}
          onClaimPassLevel={handleClaimPassLevel}
          onClaimAchievement={handleClaimAchievement}
          onSelectTitle={(titleId) => setState((prev) => ({ ...prev, activeTitleId: titleId }))}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal
          state={state}
          playerTeamCp={totalRosterCp}
          onRenameWorkshop={(name) => {
            setState((prev) => ({ ...prev, workshopName: name }));
            pushToast(`Nama bengkel diubah menjadi “${name}”!`, 'jade');
          }}
          onClose={() => setShowLeaderboard(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          state={state}
          lastSavedAt={lastSavedAt}
          onManualSave={() => {
            persistNow();
            pushToast('Progres berhasil disimpan!', 'jade');
          }}
          onImportState={(next) => {
            setState(next);
            persistNow(next);
            pushToast('Data save berhasil dipulihkan!', 'jade');
          }}
          onResetState={() => {
            services.save.clear();
            const fresh = createInitialState();
            setState(fresh);
            persistNow(fresh);
            pushToast('Data game direset ke awal.', 'amber');
          }}
          onAudioChange={(patch) => setState((prev) => ({ ...prev, audio: { ...prev.audio, ...patch } }))}
          onToast={pushToast}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showUpgrades && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="obsidian-glass w-full max-w-lg rounded-2xl border border-amber-500/40 p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-amber-200">Upgrade Bengkel</h2>
                <p className="text-[11px] text-zinc-400">Tingkatkan kualitas tempa, harga toko, dan kecepatan idle.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowUpgrades(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(Object.keys(WORKSHOP_META) as WorkshopKey[]).map((key) => {
                const meta = WORKSHOP_META[key];
                const lv = state.upgrades[key];
                const maxed = lv >= meta.maxLevel;
                const cost = getUpgradeCost(key, lv);
                return (
                  <div key={key} className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-black/50 p-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-amber-300">{meta.name}</span>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200">
                          Lv {lv}/{meta.maxLevel}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-zinc-400">{meta.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={maxed || state.gold < cost}
                      onClick={() => handleBuyUpgrade(key)}
                      className={`mt-2.5 min-h-[38px] w-full rounded-xl text-xs font-bold ${
                        maxed
                          ? 'bg-emerald-950/50 text-emerald-300 border border-emerald-500/30'
                          : state.gold >= cost
                            ? 'bg-gradient-to-r from-amber-600 to-orange-500 text-black hover:brightness-110'
                            : 'bg-zinc-800 text-zinc-500'
                      }`}
                    >
                      {maxed ? 'Maksimal' : `Upgrade (${cost}g)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {offlineReward && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="obsidian-glass w-full max-w-sm rounded-2xl border border-emerald-400/50 p-5 text-center shadow-2xl">
            <h2 className="font-display text-lg font-bold text-emerald-300">Hadiah Idle Offline!</h2>
            <p className="mt-1 text-xs text-zinc-300">
              Murid bengkelmu bekerja selama {Math.round(offlineReward.secondsAway / 60)} menit saat kamu pergi.
            </p>
            <div className="my-3 rounded-xl bg-black/50 p-3 space-y-1.5 text-sm">
              <div className="font-bold text-amber-300">+{offlineReward.gold} Gold</div>
              {(Object.entries(offlineReward.materials) as [MaterialId, number][]).map(([k, v]) => (
                <div key={k} className="inline-flex items-center gap-1.5 mx-2 text-xs text-zinc-200">
                  <img src={MATERIAL_MAP[k].icon} alt={MATERIAL_MAP[k].shortName} className="h-4 w-4" />+{v}{' '}
                  {MATERIAL_MAP[k].shortName}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                audioEngine.playCoins();
                setState((prev) => {
                  const nextMats = { ...prev.materials };
                  (Object.entries(offlineReward.materials) as [MaterialId, number][]).forEach(([k, v]) => {
                    nextMats[k] = (nextMats[k] ?? 0) + v;
                  });
                  return { ...prev, gold: prev.gold + offlineReward.gold, materials: nextMats };
                });
                setOfflineReward(null);
              }}
              className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 text-xs font-bold text-black hover:brightness-110"
            >
              Klaim Semua
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const NavButton: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  badgeTone?: 'amber' | 'emerald' | 'sky';
  onClick: () => void;
}> = ({ active, icon, label, badge, badgeTone = 'amber', onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`relative flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-1 text-xs font-bold transition-all ${
      active
        ? 'border-amber-400/80 bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 text-amber-200 shadow-inner'
        : 'border-zinc-800/80 bg-black/40 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
    }`}
  >
    {icon}
    <span className="truncate">{label}</span>
    {badge !== undefined && badge > 0 && (
      <span
        className={`rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
          badgeTone === 'emerald'
            ? 'bg-emerald-500 text-black'
            : badgeTone === 'sky'
              ? 'bg-sky-500 text-black'
              : 'bg-amber-500/90 text-black'
        }`}
      >
        {badge}
      </span>
    )}
  </button>
);

// Re-export HEROES reference check not needed; prevent unused import if any
void HEROES;

export default App;
