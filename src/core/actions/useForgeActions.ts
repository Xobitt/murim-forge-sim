import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  EVENT_MAP,
  GEM_META,
  MARKET_EVENTS,
  PASS_XP_REWARDS,
  RARITY_META,
  addForgePassXp,
  adjustForgeQuality,
  advanceDailyMission,
  ascendGemPure,
  ascendItemPure,
  autoFuseAllGemsPure,
  batchAscendGemsPure,
  batchAscendItemsPure,
  batchForgePure,
  batchFuseGemPure,
  canAffordMaterials,
  createCraftedItem,
  enhanceItemPure,
  equipGemFormationOnHeroPure,
  equipGemFormationPure,
  executeAutoReforgeUntilTargetPure,
  executeGachaReforgePure,
  extractSpiritGemsPure,
  fuseAllGems,
  fuseThreeGems,
  getActiveBuffEffects,
  getActiveTitle,
  getItemMaxSockets,
  getSalvageYield,
  incrementQuestProgressPure,
  inheritGearPure,
  salvageAutoPure,
  salvageBulkItemsPure,
  transferEnhanceLevelPure,
  transmuteSpiritGemsPure,
  unsocketAllGemsPure,
  type SalvageBulkOptions,
} from '../engine';
import { services } from '../../services';
import type {
  AutoFuseGemsSummary,
  AutoReforgeSummary,
  AutoReforgeTargetConfig,
  BatchAscensionSummary,
  BatchForgeSummary,
  BatchFuseGemResult,
  BlueprintDef,
  CraftedItem,
  GameState,
  GearInheritanceOptions,
  GearInheritancePreview,
  GemExtractionSummary,
  GemFormationId,
  GemKind,
  GemTransmuteSummary,
  MaterialId,
  RarityId,
  SubStat,
  SubStatGrade,
  TransferEnhancePreview,
} from '../types';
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
    const adjQuality = adjustForgeQuality(qualityScore, buffs.forgeQualityBonus);
    const item = createCraftedItem(
      blueprint,
      adjQuality,
      stateRef.current.upgrades.anvil,
      undefined,
      stateRef.current.upgrades.furnace,
      luckBonus,
    );
    setState((prev) => {
      const prevCodex = prev.codex ?? { discoveredBlueprints: {}, claimedEntryIds: [] };
      const prevStage = prevCodex.discoveredBlueprints?.[blueprint.id] ?? 0;
      const nextStage: 1 | 2 = item.rarity === 'mythic' ? 2 : prevStage >= 2 ? 2 : 1;
      const nextCodex =
        nextStage > prevStage
          ? {
              ...prevCodex,
              discoveredBlueprints: { ...(prevCodex.discoveredBlueprints ?? {}), [blueprint.id]: nextStage },
            }
          : prevCodex;
      let next: GameState = {
        ...prev,
        inventory: [item, ...prev.inventory],
        mastery: { ...prev.mastery, [blueprint.id]: (prev.mastery[blueprint.id] ?? 0) + 1 },
        codex: nextCodex,
        stats: { ...prev.stats, totalForged: prev.stats.totalForged + 1 },
      };
      next = advanceDailyMission(next, 'forge', 1);
      next = addForgePassXp(next, PASS_XP_REWARDS.forge);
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
    const roll = Math.random() * 100;
    const res = enhanceItemPure(stateRef.current, itemId, useStabilizer, roll);
    if (!res) return null;
    stateRef.current = res.state;
    setState((prev) => {
      const r = enhanceItemPure(prev, itemId, useStabilizer, roll);
      if (!r) return prev;
      let next = advanceDailyMission(r.state, 'enhance', 1);
      next = addForgePassXp(next, r.passXp);
      return next;
    });
    if (res.success && (res.level === 10 || res.level % 15 === 0)) {
      services.worldFeed.broadcastEvent({
        tag: 'Bengkel',
        text: `${stateRef.current.workshopName} menembus +${res.level} pada ${res.itemName}!`,
        color: res.level >= 15 ? '#fb7185' : '#10b981',
      });
    }
    return { success: res.success, level: res.level, milestone: res.milestone };
  }, [setState, stateRef]);

  const handleAscendItem = useCallback((itemId: string, sacrificeIds: string[], useStarSeal = false) => {
    const roll = Math.random() * 100;
    const res = ascendItemPure(stateRef.current, itemId, sacrificeIds, roll, useStarSeal);
    if (!res.ok) return res;
    const dk = services.time.getDailyKey();
    const wk = services.time.getWeeklyKey();
    const progressed = incrementQuestProgressPure(res.state, 'ascension', 1, dk, wk);
    stateRef.current = progressed;
    setState((prev) => {
      const r = ascendItemPure(prev, itemId, sacrificeIds, roll, useStarSeal);
      return r.ok ? incrementQuestProgressPure(r.state, 'ascension', 1, dk, wk) : prev;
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

  const handleToggleSubStatLock = useCallback((itemId: string, lineIndex: number) => {
    const item = stateRef.current.inventory.find((i) => i.id === itemId);
    if (!item || !item.subStats?.[lineIndex]) return;
    const nextState: GameState = {
      ...stateRef.current,
      inventory: stateRef.current.inventory.map((it) => {
        if (it.id !== itemId) return it;
        const nextSubs = (it.subStats ?? []).map((s, idx) =>
          idx === lineIndex ? { ...s, locked: !s.locked } : s,
        );
        return { ...it, subStats: nextSubs };
      }),
    };
    stateRef.current = nextState;
    setState(nextState);
  }, [setState, stateRef]);

  const handleRollReforge = useCallback(
    (
      itemId: string,
      maxRolls: 1 | 10 = 1,
      preferredKeys?: SubStat['key'][],
    ): { ok: true; rollsUsed: number; stoppedOnGrade: SubStatGrade | null } | { ok: false; error: string } => {
      const item = stateRef.current.inventory.find((i) => i.id === itemId);
      if (!item) return { ok: false, error: 'Equipment tidak ditemukan.' };
      const lockedIndices = (item.subStats ?? [])
        .map((s, idx) => (s.locked ? idx : -1))
        .filter((idx) => idx >= 0);
      const res = executeGachaReforgePure(stateRef.current, itemId, lockedIndices, maxRolls, Math.random, preferredKeys);
      if (!res.ok) return res;
      stateRef.current = res.state;
      setState(res.state);
      return { ok: true, rollsUsed: res.rollsUsed, stoppedOnGrade: res.stoppedOnGrade };
    },
    [setState, stateRef],
  );

  const handleApplyReforge = useCallback((itemId: string, accept: boolean) => {
    const nextState: GameState = {
      ...stateRef.current,
      inventory: stateRef.current.inventory.map((it) => {
        if (it.id !== itemId) return it;
        if (!accept || !it.pendingReforge) return { ...it, pendingReforge: null };
        return { ...it, subStats: it.pendingReforge, pendingReforge: null };
      }),
    };
    stateRef.current = nextState;
    setState(nextState);
  }, [setState, stateRef]);

  const handleSocketGem = useCallback((itemId: string, gemId: string) => {
    setState((prev) => {
      const gem = prev.gems.find((g) => g.id === gemId);
      const item = prev.inventory.find((it) => it.id === itemId);
      if (!gem || !item) return prev;
      const maxSock = getItemMaxSockets(item.rarity, item.tier);
      if ((item.gems?.length ?? 0) >= maxSock) return prev;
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

  const handleEquipGemFormation = useCallback(
    (itemId: string, formationId: GemFormationId): boolean => {
      const res = equipGemFormationPure(stateRef.current, itemId, formationId);
      if (!res.ok) {
        pushToast(res.error, 'amber');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      const gemDesc = res.pickedGems
        .map((g) => `T${g.tier}${(g.stars ?? 0) > 0 ? `★${g.stars}` : ''}`)
        .join('·');
      pushToast(
        res.status === 'upgrade'
          ? `Upgrade batu ${res.formation.name} (${gemDesc})!`
          : `✦ ${res.formation.name} aktif (${gemDesc})!`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleUnsocketAllGems = useCallback(
    (itemId: string): boolean => {
      const res = unsocketAllGemsPure(stateRef.current, itemId);
      if (!res.ok) {
        pushToast(res.error, 'amber');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      pushToast(`${res.removedCount} Batu Roh dilepas ke Laci Batu.`, 'amber');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleEquipGemFormationOnHero = useCallback(
    (heroId: string, formationId: GemFormationId): boolean => {
      const res = equipGemFormationOnHeroPure(stateRef.current, heroId, formationId);
      if (!res.ok) {
        pushToast(res.error, 'amber');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      const shortageNote =
        res.skippedShortageCount > 0 ? ` (${res.skippedShortageCount} gear stok batu kurang)` : '';
      pushToast(
        `✦ ${res.formation.name} terpasang pada ${res.equippedCount}/${res.totalEligibleSlots} gear!${shortageNote}`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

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
    const dk = services.time.getDailyKey();
    const wk = services.time.getWeeklyKey();
    const progressed = incrementQuestProgressPure(res.state, 'ascension', 1, dk, wk);
    stateRef.current = progressed;
    setState((prev) => {
      const r = ascendGemPure(prev, gemId, sacrificeIds, roll, useStarSeal);
      return r.ok ? incrementQuestProgressPure(r.state, 'ascension', 1, dk, wk) : prev;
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

  const handleBatchAscendItems = useCallback(
    (opts: {
      mode: 'group' | 'all_star0';
      blueprintId?: string;
      rarity?: RarityId;
      stars?: number;
      maxAttempts: number | 'max';
      useStarSeal?: boolean;
    }): { ok: false; error: string } | { ok: true; summary: BatchAscensionSummary } => {
      const res = batchAscendItemsPure(stateRef.current, opts);
      if (!res.ok) return res;
      const progressed =
        res.summary.attempts > 0
          ? incrementQuestProgressPure(
              res.state,
              'ascension',
              res.summary.attempts,
              services.time.getDailyKey(),
              services.time.getWeeklyKey(),
            )
          : res.state;
      stateRef.current = progressed;
      setState(progressed);
      if (res.summary.successes > 0) {
        audioEngine.playGong('grand');
      } else {
        audioEngine.playShatter();
      }
      return { ok: true, summary: res.summary };
    },
    [setState, stateRef],
  );

  const handleBatchAscendGems = useCallback(
    (opts: {
      kind: GemKind;
      stars: number;
      maxAttempts: number | 'max';
      useStarSeal?: boolean;
    }): { ok: false; error: string } | { ok: true; summary: BatchAscensionSummary } => {
      const res = batchAscendGemsPure(stateRef.current, opts);
      if (!res.ok) return res;
      const progressed =
        res.summary.attempts > 0
          ? incrementQuestProgressPure(
              res.state,
              'ascension',
              res.summary.attempts,
              services.time.getDailyKey(),
              services.time.getWeeklyKey(),
            )
          : res.state;
      stateRef.current = progressed;
      setState(progressed);
      if (res.summary.successes > 0) audioEngine.playGong('grand');
      else audioEngine.playShatter();
      return { ok: true, summary: res.summary };
    },
    [setState, stateRef],
  );

  const handleBatchFuseGems = useCallback(
    (kind: GemKind, tier: number, count: number | 'max'): BatchFuseGemResult => {
      const res = batchFuseGemPure(stateRef.current.gems, kind, tier, count);
      if (res.attempts > 0) {
        stateRef.current = { ...stateRef.current, gems: res.gems };
        setState((prev) => ({ ...prev, gems: res.gems }));
      }
      return res;
    },
    [setState, stateRef],
  );

  const handleAutoFuseAllGems = useCallback(
    (maxTargetTier: 2 | 3 | 4 | 5): AutoFuseGemsSummary => {
      const res = autoFuseAllGemsPure(stateRef.current.gems, maxTargetTier);
      if (res.totalAttempts > 0) {
        stateRef.current = { ...stateRef.current, gems: res.updatedGems };
        setState((prev) => ({ ...prev, gems: res.updatedGems }));
      }
      return res;
    },
    [setState, stateRef],
  );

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

  const handleBulkSalvage = useCallback(
    (options: SalvageBulkOptions): { ok: false; error: string } | { ok: true; count: number } => {
      const res = salvageBulkItemsPure(stateRef.current, options);
      if (!res.ok) {
        pushToast(res.error, 'amber');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playQuench();
      const ore = res.yieldMats.iron_ore ?? 0;
      const stones = res.yieldMats.enhance_stone ?? 0;
      pushToast(
        `Lebur Massal: ${res.count.toLocaleString('id-ID')} item (+${ore.toLocaleString('id-ID')} Besi, +${stones.toLocaleString('id-ID')} Batu+)!`,
        'jade',
      );
      return { ok: true, count: res.count };
    },
    [pushToast, setState, stateRef],
  );

  const handleAutoSalvage = useCallback((): { count: number } => {
    const res = salvageAutoPure(stateRef.current);
    if (res.count === 0) return { count: 0 };
    stateRef.current = res.state;
    setState((prev) => {
      const r = salvageAutoPure(prev);
      return r.count > 0 ? r.state : prev;
    });
    return { count: res.count };
  }, [setState, stateRef]);

  const handleAutoReforgeUntilTarget = useCallback(
    (
      itemId: string,
      targetConfig: AutoReforgeTargetConfig,
      options?: { deferReactCommit?: boolean },
    ): { ok: false; error: string } | { ok: true; summary: AutoReforgeSummary } => {
      const res = executeAutoReforgeUntilTargetPure(stateRef.current, itemId, targetConfig);
      if (!res.ok) return res;
      stateRef.current = res.state;
      if (!options?.deferReactCommit) {
        setState(res.state);
      }
      return {
        ok: true,
        summary: {
          matched: res.matched,
          stopReason: res.stopReason,
          rollsUsed: res.rollsUsed,
          totalEssence: res.totalEssence,
          totalEnhanceStones: res.totalEnhanceStones,
          totalGold: res.totalGold,
          matchedLineIndices: res.matchedLineIndices,
          finalSubStats: res.finalSubStats,
          lockedCount: res.lockedCount,
          lineCount: res.lineCount,
          newlyLockedIndices: res.newlyLockedIndices,
        },
      };
    },
    [setState, stateRef],
  );

  const handleCommitReforgeState = useCallback(() => {
    setState(stateRef.current);
  }, [setState, stateRef]);

  const handleInheritGear = useCallback(
    (
      opts: GearInheritanceOptions,
    ): { ok: false; error: string } | { ok: true; preview: GearInheritancePreview } => {
      const res = inheritGearPure(stateRef.current, opts);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      const parts: string[] = [];
      if (res.preview.transferStars) parts.push(`★${res.preview.targetNewStars}`);
      if (res.preview.transferLevel) parts.push(`+${res.preview.targetNewLevel}`);
      if (res.preview.transferGems) parts.push(`Batu Roh`);
      if (res.preview.transferSubStats) parts.push(`Sub-Stat`);
      const refundNote =
        res.preview.refundedStones > 0 ? ` (+${res.preview.refundedStones} Batu+ refund 80%)` : '';
      const bagNote =
        res.preview.gemsReturnedToBag > 0
          ? ` · ${res.preview.gemsReturnedToBag} Batu kembali ke Laci`
          : '';
      pushToast(
        `Pewarisan Gear berhasil (${parts.join(' · ')})!${refundNote}${bagNote}`,
        'jade',
      );
      return { ok: true, preview: res.preview };
    },
    [pushToast, setState, stateRef],
  );

  const handleTransferEnhance = useCallback(
    (opts: {
      donorId: string;
      targetId: string;
      mode?: 'transfer' | 'swap';
      moveGems?: boolean;
      useScroll?: boolean;
    }): { ok: false; error: string } | { ok: true; preview: TransferEnhancePreview } => {
      const res = transferEnhanceLevelPure(stateRef.current, opts);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      const refundNote = res.preview.refundedStones > 0 ? ` (+${res.preview.refundedStones} Batu+ refund 80%!)` : '';
      pushToast(
        `${res.preview.mode === 'swap' ? 'Tukar' : 'Transfer'} level berhasil! Target kini +${res.preview.targetNewLevel}${refundNote}`,
        'jade',
      );
      return { ok: true, preview: res.preview };
    },
    [pushToast, setState, stateRef],
  );

  const handleExtractGems = useCallback(
    (
      count: 1 | 10,
      focusKind: GemKind | 'all' = 'all',
      currency: 'gold' | 'abyssCoins' = 'gold',
    ): { ok: false; error: string } | { ok: true; summary: GemExtractionSummary } => {
      const res = extractSpiritGemsPure(stateRef.current, count, focusKind, currency);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong(res.highestTier >= 4 ? 'grand' : 'medium');
      return {
        ok: true,
        summary: {
          count: res.count,
          currency: res.currency,
          costPaid: res.costPaid,
          focusKind: res.focusKind,
          gemsGained: res.gemsGained,
          highestTier: res.highestTier,
        },
      };
    },
    [pushToast, setState, stateRef],
  );

  const handleTransmuteGems = useCallback(
    (
      tier: number,
      sourceKind: GemKind,
      targetKind: GemKind | 'random',
      count = 1,
    ): { ok: false; error: string } | { ok: true; summary: GemTransmuteSummary } => {
      const res = transmuteSpiritGemsPure(stateRef.current, tier, sourceKind, targetKind, count);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playAnvilClang(2);
      return {
        ok: true,
        summary: {
          tier: res.tier,
          sourceKind: res.sourceKind,
          targetKind: res.targetKind,
          consumedCount: res.consumedCount,
          goldPaid: res.goldPaid,
          gemsCreated: res.gemsCreated,
        },
      };
    },
    [pushToast, setState, stateRef],
  );

  return {
    handleBatchForge,
    handleStartForge,
    handleCompleteForge,
    handleToggleLock,
    handleEnhance,
    handleInheritGear,
    handleTransferEnhance,
    handleAscendItem,
    handleToggleSubStatLock,
    handleRollReforge,
    handleAutoReforgeUntilTarget,
    handleCommitReforgeState,
    handleApplyReforge,
    handleSocketGem,
    handleUnsocketGem,
    handleEquipGemFormation,
    handleUnsocketAllGems,
    handleEquipGemFormationOnHero,
    handleFuseGems,
    handleBatchFuseGems,
    handleAutoFuseAllGems,
    handleExtractGems,
    handleTransmuteGems,
    handleAscendGem,
    handleBatchAscendItems,
    handleBatchAscendGems,
    handleFuseAllGems,
    handleSalvageOne,
    handleBulkSalvage,
    handleAutoSalvage,
  };
}
