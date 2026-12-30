import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from './audio';
import {
  ACHIEVEMENTS,
  EVENT_MAP,
  LOGIN_REWARDS_7D,
  MARKET_EVENTS,
  getAchievementMetric,
  getActiveSmithTitle,
  getCodexGlobalBonus,
  getQuestClaimableCountsPure,
  getReputationLevel,
  getTotalRosterCp,
  hasFreeGoldExchangeAvailable,
} from './engine';
import { services } from '../services';
import { useArenaRaidActions } from './actions/useArenaRaidActions';
import { useBillingActions } from './actions/useBillingActions';
import { useExpeditionActions } from './actions/useExpeditionActions';
import { useForgeActions } from './actions/useForgeActions';
import { useGachaActions } from './actions/useGachaActions';
import { useLiveOpsActions } from './actions/useLiveOpsActions';
import { useProgressionActions } from './actions/useProgressionActions';
import { useSectEventActions } from './actions/useSectEventActions';
import { useShopAuctionActions } from './actions/useShopAuctionActions';
import { useSimulationLoops } from './actions/useSimulationLoops';
import type { ActionDeps, ModalKey, ToastItem } from './actions/types';
import type { ForgeSubTab, GameState, MaterialId, OfflineReward, TabId } from './types';

export type { ModalKey, ToastItem };

function useGameController() {
  const [boot] = useState(() => services.save.load());
  const [state, setState] = useState<GameState>(boot.state);
  const stateRef = useRef(state);
  stateRef.current = state;

  const lastSavedAtRef = useRef<number>(boot.state.savedAt || Date.now());
  const [lastSavedAt, setLastSavedAt] = useState<number>(boot.state.savedAt || Date.now());
  const [offlineReward, setOfflineReward] = useState<OfflineReward | null>(boot.offlineReward);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [forgeSubTab, setForgeSubTab] = useState<ForgeSubTab>('craft');
  const [forgeSelectedItemId, setForgeSelectedItemId] = useState<string | null>(null);
  const [forgeSelectedGemId, setForgeSelectedGemId] = useState<string | null>(null);
  const lastRepeatSfxRef = useRef(0);
  const debounceSaveRef = useRef<number | null>(null);
  const isFirstMountRef = useRef(true);
  const [modals, setModals] = useState<Record<ModalKey, boolean>>({
    autoHub: false,
    relic: false,
    inbox: false,
    liveOps: false,
    leaderboard: false,
    settings: false,
    upgrades: false,
    topUp: false,
    codex: false,
    goldExchange: false,
    gacha: false,
    sect: false,
    seasonalEvent: false,
  });
  const [inspectItemId, setInspectItemId] = useState<string | null>(null);
  const [statGuideFocus, setStatGuideFocus] = useState<{ statKey?: string; heroId?: string } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const lastToastRef = useRef<{ msg: string; at: number }>({ msg: '', at: 0 });

  const openItemInfo = useCallback((itemId: string) => setInspectItemId(itemId), []);
  const closeItemInfo = useCallback(() => setInspectItemId(null), []);
  const openStatGuide = useCallback((statKey?: string, heroId?: string) => {
    setStatGuideFocus({ statKey, heroId });
  }, []);
  const closeStatGuide = useCallback(() => setStatGuideFocus(null), []);
  const openAlchemy = useCallback(() => {
    setForgeSubTab('alchemy');
    setActiveTab('forge');
  }, []);

  const setModal = useCallback((key: ModalKey, open: boolean) => {
    if (key === 'settings' && open) {
      setLastSavedAt(lastSavedAtRef.current);
    }
    setModals((prev) => ({ ...prev, [key]: open }));
  }, []);

  const closeTopModal = useCallback(() => {
    if (statGuideFocus) {
      setStatGuideFocus(null);
      return;
    }
    if (inspectItemId) {
      setInspectItemId(null);
      return;
    }
    setModals((prev) => {
      const order: ModalKey[] = ['seasonalEvent', 'sect', 'gacha', 'goldExchange', 'topUp', 'codex', 'settings', 'relic', 'inbox', 'leaderboard', 'liveOps', 'autoHub', 'upgrades'];
      const openKey = order.find((k) => prev[k]);
      return openKey ? { ...prev, [openKey]: false } : prev;
    });
  }, [inspectItemId, statGuideFocus]);

  const pushToast = useCallback((msg: string, tone: 'amber' | 'jade' | 'crimson' = 'amber') => {
    const now = Date.now();
    if (lastToastRef.current.msg === msg && now - lastToastRef.current.at < 1000) return;
    lastToastRef.current = { msg, at: now };
    const id = now + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, msg, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const playRepeatSfx = useCallback((kind: 'coins' | 'quench' | 'gong') => {
    const now = Date.now();
    if (now - lastRepeatSfxRef.current < 140) return;
    lastRepeatSfxRef.current = now;
    if (kind === 'coins') audioEngine.playCoins();
    else if (kind === 'quench') audioEngine.playQuench();
    else audioEngine.playGong('medium');
  }, []);

  const persistNow = useCallback((target?: GameState, syncDisplay = false) => {
    if (debounceSaveRef.current !== null) {
      window.clearTimeout(debounceSaveRef.current);
      debounceSaveRef.current = null;
    }
    const ts = services.save.save(target ?? stateRef.current);
    lastSavedAtRef.current = ts;
    if (syncDisplay) setLastSavedAt(ts);
  }, []);

  useEffect(() => {
    if (boot.migratedFromV1) {
      pushToast('Save dimigrasi mulus ke v3.6 (Schema v18) + Paket Starter Paviliun Gacha!', 'jade');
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

  // Debounced auto-save (~1500ms) so 1s simulation ticks & 60ms Hold-to-Repeat never spam JSON.stringify/setState
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    if (debounceSaveRef.current !== null) {
      window.clearTimeout(debounceSaveRef.current);
    }
    debounceSaveRef.current = window.setTimeout(() => {
      debounceSaveRef.current = null;
      const ts = services.save.save(stateRef.current);
      lastSavedAtRef.current = ts;
    }, 1500);
    return () => {
      if (debounceSaveRef.current !== null) {
        window.clearTimeout(debounceSaveRef.current);
        debounceSaveRef.current = null;
      }
    };
  }, [state]);

  useEffect(() => {
    const iv = window.setInterval(() => persistNow(), 20_000);
    return () => window.clearInterval(iv);
  }, [persistNow]);

  const deps = useMemo<ActionDeps>(
    () => ({ stateRef, setState, pushToast, playRepeatSfx, persistNow }),
    [persistNow, playRepeatSfx, pushToast],
  );

  const billingActions = useBillingActions(deps);
  const arenaRaidActions = useArenaRaidActions(deps);
  const forgeActions = useForgeActions(deps);
  const gachaActions = useGachaActions(deps);
  const shopAuctionActions = useShopAuctionActions(deps);
  const expeditionActions = useExpeditionActions(deps);
  const liveOpsActions = useLiveOpsActions(deps);
  const progressionActions = useProgressionActions(deps);
  const sectEventActions = useSectEventActions(deps);

  useSimulationLoops({
    deps,
    claimAllInternal: liveOpsActions.claimAllInternal,
    autoShop: state.automation.autoShop,
    autoClimbAbyss: state.automation.autoClimbAbyss,
  });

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

  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];
  const repLv = getReputationLevel(state.reputation);
  // Narrow dependencies so gold/auction/expedition/toast ticks never recompute all 12 Heroes, Codex, or Top 50!
  const totalRosterCp = useMemo(
    () => getTotalRosterCp(state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state.inventory,
      state.heroLoadouts,
      state.heroAwakening,
      state.squads,
      state.heroMeridians,
      state.heroPillsConsumed,
      state.innerArts,
      state.artifacts,
      state.sect,
      state.codex,
      state.clearedDungeons,
      state.abyssTower.highestFloor,
      state.activeTitleId,
    ],
  );
  const playerRank = useMemo(
    () => services.leaderboard.submitPlayerScore(state, totalRosterCp).rank,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.workshopName, state.reputation, state.day, totalRosterCp],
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

  const questClaimCounts = useMemo(
    () => getQuestClaimableCountsPure(state, services.time.getDailyKey(), services.time.getWeeklyKey()),
    [
      state.dailyMissions,
      state.dailyActivityPoints,
      state.claimedDailyMilestones,
      state.weeklyQuests,
      state.weeklyActivityPoints,
      state.claimedWeeklyMilestones,
    ],
  );

  const hasFreeGoldExchange = useMemo(
    () => hasFreeGoldExchangeAvailable(state, services.time.getDailyKey()),
    [state.goldExchange],
  );

  const claimableCount = useMemo(() => {
    const today = services.time.getDailyKey();
    let count = questClaimCounts.total;
    if (state.loginStreak.lastClaimDate !== today && state.loginStreak.dayIndex < LOGIN_REWARDS_7D.length) count += 1;
    count += Array.from({ length: state.forgePass.level }, (_, i) => i + 1).filter(
      (lv) => !state.forgePass.claimedLevels.includes(lv),
    ).length;
    count += ACHIEVEMENTS.filter(
      (a) => getAchievementMetric(state, a.metric) >= a.target && !state.achievements.claimedIds.includes(a.id),
    ).length;
    return count;
  }, [questClaimCounts.total, state.achievements, state.forgePass, state.loginStreak, state.stats, state.abyssTower.highestFloor, state.reputation]);

  const unreadMailCount = state.inbox.filter((m) => !m.claimed).length;
  const completedExpCount = state.expeditions.filter((e) => e.completed).length;
  const codexSummary = useMemo(
    () => getCodexGlobalBonus(state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.codex, state.inventory, state.heroAwakening, state.clearedDungeons, state.abyssTower.highestFloor],
  );
  const smithTitle = useMemo(
    () => getActiveSmithTitle(state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.codex, state.inventory, state.heroAwakening, state.clearedDungeons, state.abyssTower.highestFloor],
  );
  const vipInfo = useMemo(() => services.billing.getVipInfo(state.vipPoints), [state.vipPoints]);
  const hasAvailableDailyTopUp = useMemo(
    () =>
      services.billing
        .getCatalog()
        .some((p) => Boolean(p.dailyLimited) && services.billing.canPurchaseToday(state, p.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.dailyTopUpClaims, state.topUpHistory],
  );

  const { claimAllInternal: _unusedClaim, ...publicLiveOps } = liveOpsActions;
  void _unusedClaim;

  return useMemo(
    () => ({
      state,
      event,
      repLv,
      totalRosterCp,
      playerRank,
      activeAutoCount,
      claimableCount,
      questClaimCounts,
      hasFreeGoldExchange,
      unreadMailCount,
      completedExpCount,
      codexSummary,
      smithTitle,
      vipInfo,
      hasAvailableDailyTopUp,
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
      openAlchemy,
      inspectItemId,
      openItemInfo,
      closeItemInfo,
      statGuideFocus,
      openStatGuide,
      closeStatGuide,
      modals,
      setModal,
      closeTopModal,
      toasts,
      pushToast,
      persistNow,
      handleClaimOfflineReward,
      ...billingActions,
      ...arenaRaidActions,
      ...forgeActions,
      ...gachaActions,
      ...shopAuctionActions,
      ...expeditionActions,
      ...publicLiveOps,
      ...progressionActions,
      ...sectEventActions,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state,
      event,
      repLv,
      totalRosterCp,
      playerRank,
      activeAutoCount,
      claimableCount,
      questClaimCounts,
      hasFreeGoldExchange,
      unreadMailCount,
      completedExpCount,
      codexSummary,
      smithTitle,
      vipInfo,
      hasAvailableDailyTopUp,
      lastSavedAt,
      offlineReward,
      activeTab,
      forgeSubTab,
      forgeSelectedItemId,
      forgeSelectedGemId,
      inspectItemId,
      statGuideFocus,
      modals,
      toasts,
      persistNow,
      handleClaimOfflineReward,
      billingActions,
      arenaRaidActions,
      forgeActions,
      gachaActions,
      shopAuctionActions,
      expeditionActions,
      liveOpsActions,
      progressionActions,
      sectEventActions,
    ],
  );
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
