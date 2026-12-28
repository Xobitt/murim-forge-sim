import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  EVENT_MAP,
  GEM_META,
  MARKET_EVENTS,
  RARITY_META,
  addForgePassXp,
  advanceDailyMission,
  ascendGemPure,
  ascendItemPure,
  batchForgePure,
  canAffordMaterials,
  createCraftedItem,
  fuseAllGems,
  fuseThreeGems,
  getActiveBuffEffects,
  getActiveTitle,
  getEnhanceInfo,
  getItemMaxEnhance,
  getSalvageYield,
  rollReforgeCandidate,
} from '../engine';
import { services } from '../../services';
import type { BatchForgeSummary, BlueprintDef, CraftedItem, GameState, GemKind, MaterialId } from '../types';
import type { ActionDeps } from './types';

export function useForgeActions({ stateRef, setState, pushToast }: ActionDeps) {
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
  }, [pushToast, setState, stateRef]);

  const handleStartForge = useCallback((blueprint: BlueprintDef): boolean => {
    const currentMats = stateRef.current.materials;
    if (!canAffordMaterials(currentMats, blueprint.materials)) return false;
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
  }, [setState, stateRef]);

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
  }, [setState, stateRef]);

  const handleToggleLock = useCallback((itemId: string) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, locked: !it.locked } : it)),
    }));
  }, [setState]);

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
  }, [setState, stateRef]);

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
  }, [setState, stateRef]);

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
  }, [setState, stateRef]);

  const handleApplyReforge = useCallback((itemId: string, accept: boolean) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((it) =>
        it.id === itemId ? { ...it, subStats: accept && it.pendingReforge ? it.pendingReforge : it.subStats, pendingReforge: null } : it,
      ),
    }));
  }, [setState]);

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
  }, [setState]);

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
  }, [setState]);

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
  }, [setState, stateRef]);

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
  }, [setState, stateRef]);

  const handleFuseAllGems = useCallback((): number => {
    const res = fuseAllGems(stateRef.current.gems);
    if (res.fusedCount === 0) return 0;
    stateRef.current = { ...stateRef.current, gems: res.gems };
    setState((prev) => {
      const r = fuseAllGems(prev.gems);
      return r.fusedCount > 0 ? { ...prev, gems: r.gems } : prev;
    });
    return res.fusedCount;
  }, [setState, stateRef]);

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
  }, [setState]);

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
  }, [setState]);

  return {
    handleBatchForge,
    handleStartForge,
    handleCompleteForge,
    handleToggleLock,
    handleEnhance,
    handleAscendItem,
    handleRollReforge,
    handleApplyReforge,
    handleSocketGem,
    handleUnsocketGem,
    handleFuseGems,
    handleAscendGem,
    handleFuseAllGems,
    handleSalvageOne,
    handleAutoSalvage,
  };
}
