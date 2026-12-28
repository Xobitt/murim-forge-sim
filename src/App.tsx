import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anvil,
  ArrowUpCircle,
  Backpack,
  Bot,
  Calendar,
  Coins,
  Compass,
  FlaskConical,
  Gift,
  Mail,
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
  GEM_META,
  HERO_MAP,
  LOGIN_REWARDS_7D,
  MARKET_EVENTS,
  MATERIAL_MAP,
  POTION_MAP,
  POTIONS,
  RARITY_META,
  REDEEM_CODES,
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
  fuseThreeGems,
  generateBlackMarketOffers,
  generateCustomer,
  getAchievementMetric,
  getActiveBuffEffects,
  getActiveTitle,
  getEnhanceInfo,
  getForgePassReward,
  getHeroAwakeningInfo,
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
} from './game/engine';
import { services } from './services';
import type {
  AutomationSettings,
  BlackMarketOffer,
  BlueprintDef,
  BuffPotionId,
  CraftedItem,
  GameState,
  GemKind,
  MaterialId,
  OfflineReward,
  PotionId,
  RelicPullResult,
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
import { AutoHubModal } from './components/AutoHubModal';
import { AlchemyModal } from './components/AlchemyModal';
import { RelicChestModal } from './components/RelicChestModal';
import { InboxModal } from './components/InboxModal';

interface Toast {
  id: number;
  msg: string;
  tone: 'amber' | 'jade' | 'crimson';
}

const RARITY_RANK: Record<string, number> = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };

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
  const [showAutoHub, setShowAutoHub] = useState(false);
  const [showAlchemy, setShowAlchemy] = useState(false);
  const [showRelic, setShowRelic] = useState(false);
  const [showInbox, setShowInbox] = useState(false);
  const [worldFeed, setWorldFeed] = useState<WorldFeedItem[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [nowTs, setNowTs] = useState(Date.now());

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
      pushToast('Save berhasil dimigrasi mulus ke Murim Forge v2.1 (Schema v3)!', 'jade');
    }
  }, [boot.migratedFromV1, pushToast]);

  useEffect(() => {
    const unsub = services.worldFeed.subscribeFeed(setWorldFeed);
    services.worldFeed.startSimulatedTicker();
    return () => {
      unsub();
      services.worldFeed.stopSimulatedTicker();
    };
  }, []);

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
    const onHide = () => persistNow();
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener('beforeunload', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [persistNow]);

  // === BATCH CLAIM ALL HELPER (used by manual button & Auto-Claim) ===
  const claimAllInternal = useCallback((prev: GameState): { next: GameState; count: number; goldGained: number } => {
    let count = 0;
    let goldGained = 0;
    let next = prev;
    const nextMats = { ...prev.materials };
    const nextPotions = { ...prev.potions };
    let nextStab = prev.consumables.stabilizer ?? 0;
    let nextReforge = prev.consumables.reforgeCrystal ?? 0;
    let nextTickets = prev.relicChest.tickets;
    let nextTitle = prev.activeTitleId;

    // 1. Daily Missions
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

    // 2. Forge Pass Levels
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

    // 3. Achievements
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

    // 4. Inbox
    const inbox = next.inbox.map((m) => {
      if (m.claimed) return m;
      count += 1;
      goldGained += m.rewardGold ?? 0;
      nextMats.enhance_stone = (nextMats.enhance_stone ?? 0) + (m.rewardStones ?? 0);
      nextTickets += m.rewardTickets ?? 0;
      nextStab += m.rewardStabilizer ?? 0;
      nextReforge += m.rewardReforge ?? 0;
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
        consumables: { stabilizer: nextStab, reforgeCrystal: nextReforge },
        relicChest: { ...next.relicChest, tickets: nextTickets },
        activeTitleId: nextTitle,
        dailyMissions: { ...next.dailyMissions, missions },
        forgePass: { ...next.forgePass, claimedLevels },
        achievements: { unlockedIds: unlockedAch, claimedIds: claimedAch },
        inbox,
      },
    };
  }, []);

  // === MAIN 1s TICK: Expeditions, Auto-Raid, Auctions, Black Market, World Boss, Buffs, Auto-Claim ===
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowTs(now);

      let batchToastMsg: string | null = null;
      let autoStopAbyssMsg: string | null = null;

      setState((prev) => {
        let changed = false;
        let next = prev;

        // 1. Expeditions complete
        if (next.expeditions.some((e) => !e.completed && now >= e.startedAt + e.durationMs)) {
          changed = true;
          next = {
            ...next,
            expeditions: next.expeditions.map((e) =>
              !e.completed && now >= e.startedAt + e.durationMs ? resolveExpedition(next, e) : e,
            ),
          };
        }

        // 2. Auto-Raid: auto-claim completed expeditions & relaunch immediately
        if (next.automation.autoRaid) {
          const completed = next.expeditions.filter((e) => e.completed);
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
              expeditions: next.expeditions.filter((e) => !e.completed),
              raidSession: {
                dungeonId: next.automation.autoRaidDungeonId,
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

          // Launch next raid if idle
          if (next.expeditions.length === 0) {
            const heroIds = next.automation.autoRaidHeroIds.length > 0 ? next.automation.autoRaidHeroIds : ['kael', 'vex'];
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
            const exp = buildExpedition(next, next.automation.autoRaidDungeonId, heroIds, useQi);
            changed = true;
            next = { ...next, potions: nextPotions, expeditions: [exp] };
          }
        }

        // 3. Auto-Claim batch (Misi, Pass, Achievement, Inbox)
        if (next.automation.autoClaim) {
          const res = claimAllInternal(next);
          if (res.count > 0) {
            changed = true;
            next = res.next;
            batchToastMsg = `Auto-Claim: ${res.count} hadiah (+${res.goldGained}g)!`;
          }
        }

        // 4. Auto-Potion Elixir Renewal + Auto-Restock (>= 1000g safe floor)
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

        // 5. Auctions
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

        // 6. Black Market restock
        if (now >= next.blackMarket.nextRestockAt) {
          changed = true;
          next = {
            ...next,
            blackMarket: { nextRestockAt: now + 3 * 60 * 1000, offers: generateBlackMarketOffers(next.day) },
          };
        }

        // 7. World Boss tick
        const tickedBoss = services.worldBoss.tickBoss(next.worldBoss, now);
        if (tickedBoss !== next.worldBoss) {
          changed = true;
          next = { ...next, worldBoss: tickedBoss };
        }

        // 8. Auto-Salvage (keep inventory tidy when > 18 items)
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
      if (autoStopAbyssMsg) pushToast(autoStopAbyssMsg, 'crimson');
    }, 1000);
    return () => window.clearInterval(timer);
  }, [claimAllInternal, pushToast]);

  // === AUTO-SHOP LOOP (2.5s) ===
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

        // Strategy behavior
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

  // === AUTO-CLIMB ABYSS LOOP (2.2s, auto-stops on defeat) ===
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

  const activeBuffList = (['dragon_elixir', 'luck_elixir', 'merchant_elixir'] as BuffPotionId[])
    .map((id) => ({ id, expiresAt: state.activeBuffs[id] ?? 0, def: POTION_MAP[id] }))
    .filter((b) => b.expiresAt > nowTs);

  // === HANDLERS ===
  const handlePatchAutomation = useCallback((patch: Partial<AutomationSettings>) => {
    setState((prev) => ({ ...prev, automation: { ...prev.automation, ...patch } }));
  }, []);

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

  const handleBuyMaterial = useCallback((materialId: MaterialId, qty: number) => {
    const total = MATERIAL_MAP[materialId].buyPrice * qty;
    setState((prev) =>
      prev.gold < total
        ? prev
        : { ...prev, gold: prev.gold - total, materials: { ...prev.materials, [materialId]: (prev.materials[materialId] ?? 0) + qty } },
    );
  }, []);

  const handleListAuction = useCallback((itemId: string, startPrice: number) => {
    setState((prev) => {
      const item = prev.inventory.find((i) => i.id === itemId && !i.locked && !i.equippedBy);
      if (!item) return prev;
      const listing = services.auction.createListing(item, Math.round(startPrice * getActiveBuffEffects(prev).shopPriceMult));
      return {
        ...prev,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
        auction: { ...prev.auction, listings: [listing, ...prev.auction.listings] },
      };
    });
    pushToast('Item dititipkan di Rumah Lelang (45 detik)!', 'jade');
  }, [pushToast]);

  const handleClaimAuction = useCallback((listingId: string) => {
    setState((prev) => {
      const res = services.auction.claimSold(prev, listingId);
      if (!res) return prev;
      return {
        ...prev,
        gold: prev.gold + res.goldGained,
        auction: {
          listings: prev.auction.listings.filter((l) => l.id !== listingId),
          history: [{ id: listingId, itemName: res.itemName, soldPrice: res.goldGained, winner: res.winner, at: Date.now() }, ...prev.auction.history.slice(0, 15)],
        },
        stats: { ...prev.stats, auctionsWon: prev.stats.auctionsWon + 1 },
      };
    });
    pushToast('Hasil lelang berhasil diklaim!', 'amber');
  }, [pushToast]);

  const handleBuyBlackMarket = useCallback((offer: BlackMarketOffer) => {
    setState((prev) => {
      const live = prev.blackMarket.offers.find((o) => o.id === offer.id);
      if (!live || live.stock <= 0 || prev.gold < live.price) return prev;
      const nextMats = { ...prev.materials };
      const nextCons = { ...prev.consumables };
      let nextInv = prev.inventory;
      if (live.kind === 'material' && live.materialId) nextMats[live.materialId] = (nextMats[live.materialId] ?? 0) + live.qty;
      else if (live.kind === 'stabilizer') nextCons.stabilizer = (nextCons.stabilizer ?? 0) + live.qty;
      else if (live.kind === 'reforge') nextCons.reforgeCrystal = (nextCons.reforgeCrystal ?? 0) + live.qty;
      else if (live.kind === 'chest') {
        const bp = BLUEPRINTS[Math.floor(Math.random() * BLUEPRINTS.length)];
        const rarity = Math.random() < 0.08 ? 'mythic' : Math.random() < 0.35 ? 'legendary' : 'epic';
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
  }, [pushToast]);

  const handleToggleLock = useCallback((itemId: string) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, locked: !it.locked } : it)),
    }));
  }, []);

  const handleEnhance = useCallback((itemId: string, useStabilizer: boolean) => {
    const target = stateRef.current.inventory.find((i) => i.id === itemId);
    if (!target || target.enhanceLevel >= 15) return null;
    const consumingStab = useStabilizer && target.enhanceLevel >= 9 && (stateRef.current.consumables.stabilizer ?? 0) > 0;
    const info = getEnhanceInfo(target, consumingStab);
    if (stateRef.current.gold < info.goldCost || (stateRef.current.materials.enhance_stone ?? 0) < info.stoneCost) return null;

    const success = Math.random() * 100 <= info.effectiveChance;
    const newLevel = success ? target.enhanceLevel + 1 : target.enhanceLevel;
    const newPity = success ? 0 : Math.min(100, (target.enhancePity ?? 0) + 20);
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
    if (success && (newLevel === 10 || newLevel === 15)) {
      services.worldFeed.broadcastEvent({
        tag: 'Bengkel',
        text: `${stateRef.current.workshopName} menembus +${newLevel} pada ${target.name}!`,
        color: newLevel === 15 ? '#fb7185' : '#10b981',
      });
    }
    return { success, level: newLevel, milestone: info.isMilestone };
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
        it.id === itemId
          ? { ...it, subStats: accept && it.pendingReforge ? it.pendingReforge : it.subStats, pendingReforge: null }
          : it,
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
      const target = prev.inventory.find((i) => i.id === itemId);
      const gem = target?.gems?.find((g) => g.id === gemId);
      if (!gem) return prev;
      return {
        ...prev,
        gems: [gem, ...prev.gems],
        inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, gems: (it.gems ?? []).filter((g) => g.id !== gemId) } : it)),
      };
    });
  }, []);

  const handleFuseGems = useCallback((kind: GemKind, tier: number): boolean => {
    let ok = false;
    setState((prev) => {
      const res = fuseThreeGems(prev.gems, kind, tier);
      if (!res) return prev;
      ok = true;
      return { ...prev, gems: res.gems };
    });
    return ok;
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

  const handleAwakenHero = useCallback((heroId: string) => {
    setState((prev) => {
      const info = getHeroAwakeningInfo(prev, heroId);
      if (info.stars >= 5 || info.shards < info.costNext) return prev;
      pushToast(`${HERO_MAP[heroId].name} bangkit ke ★${info.stars + 1}!`, 'amber');
      return {
        ...prev,
        heroAwakening: {
          ...prev.heroAwakening,
          [heroId]: { stars: info.stars + 1, shards: info.shards - info.costNext },
        },
      };
    });
  }, [pushToast]);

  const handleStartExpedition = useCallback((dungeonId: string, heroIds: string[]) => {
    setState((prev) => {
      let useQi = false;
      const nextPotions = { ...prev.potions };
      if (prev.automation.autoPotionQi && (nextPotions.qi_pill ?? 0) > 0) {
        nextPotions.qi_pill -= 1;
        useQi = true;
      }
      return { ...prev, potions: nextPotions, expeditions: [buildExpedition(prev, dungeonId, heroIds, useQi), ...prev.expeditions] };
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
        consumables: { stabilizer: (prev.consumables.stabilizer ?? 0) + res.rewardStabilizer, reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + res.rewardReforge },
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
      const reward = services.worldBoss.getTierReward(rank);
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
            rewardMaterials: { demon_core: reward.demonCores, phoenix_ingot: reward.phoenix },
          },
          ...prev.inbox,
        ],
        worldBoss: { ...prev.worldBoss, claimedCycle: true },
      };
    });
    pushToast('Hadiah World Boss dikirim ke Kotak Surat!', 'jade');
  }, [pushToast]);

  // === ALCHEMY ===
  const handleUsePotion = useCallback((id: BuffPotionId) => {
    setState((prev) => {
      if ((prev.potions[id] ?? 0) <= 0) return prev;
      const expiresAt = Math.max(Date.now(), prev.activeBuffs[id] ?? 0) + POTION_MAP[id].durationSec * 1000;
      return { ...prev, potions: { ...prev.potions, [id]: prev.potions[id] - 1 }, activeBuffs: { ...prev.activeBuffs, [id]: expiresAt } };
    });
    audioEngine.playQuench();
    pushToast(`${POTION_MAP[id].name} aktif selama 5 menit!`, 'jade');
  }, [pushToast]);

  const handleCraftPotion = useCallback((id: PotionId) => {
    const def = POTION_MAP[id];
    setState((prev) => {
      if (!canAffordMaterials(prev.materials, def.craftMaterials)) return prev;
      const nextMats = { ...prev.materials };
      (Object.entries(def.craftMaterials) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = Math.max(0, (nextMats[k] ?? 0) - v);
      });
      if (id === 'stabilizer') {
        return { ...prev, materials: nextMats, consumables: { ...prev.consumables, stabilizer: (prev.consumables.stabilizer ?? 0) + 1 } };
      }
      return { ...prev, materials: nextMats, potions: { ...prev.potions, [id]: (prev.potions[id] ?? 0) + 1 } };
    });
    audioEngine.playQuench();
    pushToast(`Berhasil meracik ${def.name}!`, 'jade');
  }, [pushToast]);

  const handleBuyPotion = useCallback((id: PotionId) => {
    const def = POTION_MAP[id];
    setState((prev) => {
      if (prev.gold < def.buyPrice) return prev;
      if (id === 'stabilizer') {
        return { ...prev, gold: prev.gold - def.buyPrice, consumables: { ...prev.consumables, stabilizer: (prev.consumables.stabilizer ?? 0) + 1 } };
      }
      return { ...prev, gold: prev.gold - def.buyPrice, potions: { ...prev.potions, [id]: (prev.potions[id] ?? 0) + 1 } };
    });
    audioEngine.playCoins();
    pushToast(`Membeli ${def.name} (${def.buyPrice}g)`, 'amber');
  }, [pushToast]);

  // === RELIC CHEST PULL ===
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
        },
        relicChest: {
          tickets: prev.relicChest.tickets - (useTickets ? count : 0),
          pity: pull.newPity,
          totalPulls: prev.relicChest.totalPulls + count,
        },
      };
    });
    audioEngine.playGong(count === 10 ? 'grand' : 'medium');
    return pull.results;
  }, []);

  // === INBOX & REDEEM CODES ===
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
        },
        relicChest: { ...prev.relicChest, tickets: prev.relicChest.tickets + (reward.tickets ?? 0) },
        redeemedCodes: [...prev.redeemedCodes, code],
      };
    });
    audioEngine.playGong('medium');
    return { ok: true, msg: `Berhasil! Hadiah ${reward.label} masuk ke akun.` };
  }, []);

  const handleBuyUpgrade = useCallback((key: WorkshopKey) => {
    const meta = WORKSHOP_META[key];
    const current = state.upgrades[key];
    if (current >= meta.maxLevel) return;
    const cost = getUpgradeCost(key, current);
    if (state.gold < cost) {
      pushToast('Gold tidak cukup untuk upgrade bengkel!', 'crimson');
      return;
    }
    audioEngine.playGong('medium');
    setState((prev) => ({ ...prev, gold: prev.gold - cost, upgrades: { ...prev.upgrades, [key]: current + 1 } }));
    pushToast(`${meta.name} naik ke Level ${current + 1}!`, 'jade');
  }, [pushToast, state.gold, state.upgrades]);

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
        consumables: { stabilizer: (prev.consumables.stabilizer ?? 0) + (r.stabilizer ?? 0), reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + (r.reforge ?? 0) },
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
        consumables: { stabilizer: (prev.consumables.stabilizer ?? 0) + (reward.stabilizer ?? 0), reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + (reward.reforge ?? 0) },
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

  const completedExpCount = state.expeditions.filter((e) => e.completed).length;

  return (
    <div className="app-safe-shell flex h-[100dvh] flex-col overflow-hidden bg-[#0b0b0f] text-[#f2ece1]">
      {/* Compact Single-Row Responsive Header */}
      <header className="compact-header z-30 flex items-center justify-between gap-1.5 border-b border-amber-500/25 bg-gradient-to-r from-[#121019] via-[#171420] to-[#121019] px-2 py-1 shadow-lg shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/60 bg-amber-500/15 text-amber-300">
            <Anvil className="h-3.5 w-3.5" />
          </div>
          <div className="leading-tight min-w-0">
            <div className="flex items-center gap-1">
              <h1 className="truncate font-display text-[11px] lg:text-sm font-bold text-amber-200 max-w-[110px] sm:max-w-none">
                {state.workshopName}
              </h1>
              <button
                type="button"
                onClick={() => setShowLeaderboard(true)}
                className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 px-1 py-0.2 text-[9px] font-bold text-emerald-300"
              >
                <Trophy className="h-2.5 w-2.5" />#{playerRank}
              </button>
            </div>
            <div className="flex items-center gap-1 text-[9px] text-zinc-400">
              <Calendar className="h-2.5 w-2.5 text-amber-400/80" />
              <span>H{state.day} · Rep.{repLv}</span>
              <button type="button" onClick={handleNextDay} className="rounded bg-zinc-800 px-1 text-[8px] text-amber-300">
                +H
              </button>
            </div>
          </div>

          <div
            className="hidden items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold xl:flex shrink-0"
            style={{ color: event.color, borderColor: `${event.color}55`, backgroundColor: `${event.color}18` }}
          >
            <Sparkles className="h-3 w-3" /> {event.name}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-black/50 px-1.5 py-1 text-[10px] lg:text-xs font-bold text-amber-300">
            <Coins className="h-3 w-3" />
            {state.gold.toLocaleString('id-ID')}g
          </div>

          <button
            type="button"
            onClick={() => setShowAutoHub(true)}
            className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold ${
              activeAutoCount > 0
                ? 'border-emerald-400/70 bg-emerald-950/60 text-emerald-200'
                : 'border-zinc-700 bg-zinc-900/70 text-zinc-300'
            }`}
            title="Auto Hub"
          >
            <Bot className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">AUTO</span> {activeAutoCount}/7
          </button>

          <button
            type="button"
            onClick={() => setShowAlchemy(true)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-950/35 px-1.5 text-[10px] font-bold text-amber-200"
            title="Alkimia & Potion"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Alkimia</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRelic(true)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-950/35 px-1.5 text-[10px] font-bold text-purple-200"
            title="Peti Relik"
          >
            <Gift className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Relik</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInbox(true)}
            className="relative min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900/70 text-amber-200"
            title="Kotak Surat & Kode Redeem"
          >
            <Mail className="h-3.5 w-3.5" />
            {unreadMailCount > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500" />}
          </button>

          <button
            type="button"
            onClick={() => setShowLiveOps(true)}
            className="relative inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-950/35 px-1.5 text-[10px] font-bold text-rose-200"
            title="Misi, Pass & Gelar"
          >
            <ScrollText className="h-3.5 w-3.5" />
            {claimableCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                {claimableCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowUpgrades(true)}
            className="hidden sm:flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-amber-500/40 bg-amber-950/40 text-amber-200"
            title="Upgrade Bengkel"
          >
            <ArrowUpCircle className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setState((prev) => ({ ...prev, audio: { ...prev.audio, muted: !prev.audio.muted } }))}
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-zinc-800 bg-black/50 text-amber-300"
            title="Mute"
          >
            {state.audio.muted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900/70 text-zinc-200"
            title="Save & Pengaturan"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <WorldFeedTicker
        items={worldFeed}
        visible={state.uiPrefs.showTicker}
        onToggle={() => setState((prev) => ({ ...prev, uiPrefs: { showTicker: !prev.uiPrefs.showTicker } }))}
      />

      {/* Active Elixir Buff Bar */}
      {activeBuffList.length > 0 && (
        <div className="flex items-center gap-2 border-b border-amber-500/20 bg-black/60 px-2.5 py-0.5 text-[10px] shrink-0 overflow-x-auto">
          {activeBuffList.map((b) => {
            const rem = Math.max(0, Math.ceil((b.expiresAt - nowTs) / 1000));
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setShowAlchemy(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 font-bold"
                style={{ borderColor: `${b.def.color}66`, color: b.def.color, backgroundColor: `${b.def.color}18` }}
              >
                <FlaskConical className="h-2.5 w-2.5" />
                {b.def.shortName} · {Math.floor(rem / 60)}:{String(rem % 60).padStart(2, '0')}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content */}
      <main className="compact-main flex-1 overflow-hidden p-2.5 min-h-0">
        {activeTab === 'forge' && (
          <ForgeCanvas
            state={state}
            onStartForge={handleStartForge}
            onCompleteForge={handleCompleteForge}
            onPatchAutomation={handlePatchAutomation}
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
            onPatchAutomation={handlePatchAutomation}
            onOpenAlchemy={() => setShowAlchemy(true)}
            onToast={pushToast}
          />
        )}
        {activeTab === 'inventory' && (
          <InventoryTab
            state={state}
            onToggleLock={handleToggleLock}
            onEnhance={handleEnhance}
            onRollReforge={handleRollReforge}
            onApplyReforge={handleApplyReforge}
            onSocketGem={handleSocketGem}
            onUnsocketGem={handleUnsocketGem}
            onFuseGems={handleFuseGems}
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
            onAwakenHero={handleAwakenHero}
            onStartExpedition={handleStartExpedition}
            onClaimExpedition={handleClaimExpedition}
            onChallengeAbyss={handleChallengeAbyss}
            onAttackBoss={handleAttackBoss}
            onClaimBossReward={handleClaimBossReward}
            onPatchAutomation={handlePatchAutomation}
            onOpenRelicChest={() => setShowRelic(true)}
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
      {showAutoHub && (
        <AutoHubModal
          state={state}
          onPatchAutomation={handlePatchAutomation}
          onToggleElixirAuto={(id) =>
            setState((prev) => ({
              ...prev,
              automation: {
                ...prev.automation,
                autoPotionElixirs: { ...prev.automation.autoPotionElixirs, [id]: !prev.automation.autoPotionElixirs[id] },
              },
            }))
          }
          onClose={() => setShowAutoHub(false)}
        />
      )}

      {showAlchemy && (
        <AlchemyModal
          state={state}
          onUsePotion={handleUsePotion}
          onCraftPotion={handleCraftPotion}
          onBuyPotion={handleBuyPotion}
          onToggleAutoRestock={() => handlePatchAutomation({ autoRestockPotions: !state.automation.autoRestockPotions })}
          onToggleAutoQi={() => handlePatchAutomation({ autoPotionQi: !state.automation.autoPotionQi })}
          onClose={() => setShowAlchemy(false)}
        />
      )}

      {showRelic && <RelicChestModal state={state} onPull={handleRelicPull} onClose={() => setShowRelic(false)} />}

      {showInbox && (
        <InboxModal
          state={state}
          onClaimMail={handleClaimMail}
          onClaimAllMail={handleClaimAllRewards}
          onRedeemCode={handleRedeemCode}
          onClose={() => setShowInbox(false)}
        />
      )}

      {showLiveOps && (
        <LiveOpsDrawer
          state={state}
          onClose={() => setShowLiveOps(false)}
          onClaimMission={handleClaimMission}
          onClaimLogin={handleClaimLogin}
          onClaimPassLevel={handleClaimPassLevel}
          onClaimAchievement={handleClaimAchievement}
          onClaimAllRewards={handleClaimAllRewards}
          onToggleAutoClaim={() => handlePatchAutomation({ autoClaim: !state.automation.autoClaim })}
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
              <button type="button" onClick={() => setShowUpgrades(false)} className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800">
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
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200">Lv {lv}/{meta.maxLevel}</span>
                      </div>
                      <p className="mt-1 text-[10px] text-zinc-400">{meta.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={maxed || state.gold < cost}
                      onClick={() => handleBuyUpgrade(key)}
                      className={`mt-2.5 min-h-[38px] w-full rounded-xl text-xs font-bold ${
                        maxed ? 'bg-emerald-950/50 text-emerald-300 border border-emerald-500/30' : state.gold >= cost ? 'bg-gradient-to-r from-amber-600 to-orange-500 text-black' : 'bg-zinc-800 text-zinc-500'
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
            <p className="mt-1 text-xs text-zinc-300">Murid bengkelmu bekerja selama {Math.round(offlineReward.secondsAway / 60)} menit.</p>
            <div className="my-3 rounded-xl bg-black/50 p-3 space-y-1.5 text-sm">
              <div className="font-bold text-amber-300">+{offlineReward.gold} Gold</div>
              {(Object.entries(offlineReward.materials) as [MaterialId, number][]).map(([k, v]) => (
                <div key={k} className="inline-flex items-center gap-1.5 mx-2 text-xs text-zinc-200">
                  <img src={MATERIAL_MAP[k].icon} alt={MATERIAL_MAP[k].shortName} className="h-4 w-4" />+{v} {MATERIAL_MAP[k].shortName}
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
              className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 text-xs font-bold text-black"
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
          badgeTone === 'emerald' ? 'bg-emerald-500 text-black' : badgeTone === 'sky' ? 'bg-sky-500 text-black' : 'bg-amber-500/90 text-black'
        }`}
      >
        {badge}
      </span>
    )}
  </button>
);

void POTIONS;
void GEM_META;

export default App;
