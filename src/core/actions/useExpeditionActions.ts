import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  HERO_MAP,
  PASS_XP_REWARDS,
  SLOT_ORDER,
  SQUAD_UNLOCK_CONFIG,
  addForgePassXp,
  advanceDailyMission,
  buildExpedition,
  calcWorldBossDamage,
  canUnlockSquad,
  claimAbyssDailySweepPure,
  claimAbyssMilestonePure,
  claimAllAbyssMilestonesPure,
  claimAllWorldBossMilestonesPure,
  claimWorldBossMilestonePure,
  getHeroAwakeningInfo,
  getItemPowerScore,
  runAbyssBattle,
  upgradeHeroSkillPure,
} from '../engine';
import { services } from '../../services';
import type { DungeonDifficulty, GameState, MaterialId, SlotId, SquadId, SquadState } from '../types';
import type { ActionDeps } from './types';

export function useExpeditionActions({ stateRef, setState, pushToast, playRepeatSfx }: ActionDeps) {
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
  }, [setState]);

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
  }, [pushToast, setState, stateRef]);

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
  }, [setState]);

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
  }, [setState]);

  const handleUnequipAllHero = useCallback((heroId: string) => {
    setState((prev) => {
      const nextLoadouts = { ...prev.heroLoadouts, [heroId]: {} };
      return {
        ...prev,
        heroLoadouts: nextLoadouts,
        inventory: prev.inventory.map((it) => (it.equippedBy === heroId ? { ...it, equippedBy: null } : it)),
      };
    });
  }, [setState]);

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
  }, [playRepeatSfx, pushToast, setState, stateRef]);

  const handleUpgradeHeroSkill = useCallback(
    (heroId: string, slotIndex: 0 | 1 | 2, opts?: { silent?: boolean }): boolean => {
      const res = upgradeHeroSkillPure(stateRef.current, heroId, slotIndex);
      if (!res.ok) {
        if (!opts?.silent) pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      playRepeatSfx('gong');
      if (!opts?.silent) pushToast(`${res.skillName} naik ke Lv.${res.newLevel}!`, 'jade');
      return true;
    },
    [playRepeatSfx, pushToast, setState, stateRef],
  );

  const handleSetDungeonDifficulty = useCallback((difficulty: DungeonDifficulty) => {
    setState((prev) => ({ ...prev, selectedDungeonDifficulty: difficulty }));
  }, [setState]);

  const handleStartExpedition = useCallback(
    (dungeonId: string, heroIds: string[], squadId: SquadId = 1, difficulty?: DungeonDifficulty) => {
      setState((prev) => {
        let useQi = false;
        const nextPotions = { ...prev.potions };
        if (prev.automation.autoPotionQi && (nextPotions.qi_pill ?? 0) > 0) {
          nextPotions.qi_pill -= 1;
          useQi = true;
        }
        const diff = difficulty ?? prev.selectedDungeonDifficulty ?? 'normal';
        return {
          ...prev,
          potions: nextPotions,
          expeditions: [buildExpedition(prev, dungeonId, heroIds, useQi, squadId, diff), ...prev.expeditions],
        };
      });
    },
    [setState],
  );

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
      const nextDungeonClears = { ...(prev.dungeonClears ?? {}) };
      if (exp.won) {
        nextCleared[exp.dungeonId] = (nextCleared[exp.dungeonId] ?? 0) + 1;
        const diff: DungeonDifficulty = exp.difficulty ?? 'normal';
        const curDiffMap = { ...(nextDungeonClears[exp.dungeonId] ?? {}) };
        curDiffMap[diff] = (curDiffMap[diff] ?? 0) + 1;
        nextDungeonClears[exp.dungeonId] = curDiffMap;
      }
      let next: GameState = {
        ...prev,
        gold: prev.gold + (exp.rewardGold ?? 0),
        skillBooks: (prev.skillBooks ?? 0) + (exp.rewardSkillBooks ?? 0),
        abyssCoins: (prev.abyssCoins ?? 0) + (exp.rewardAbyssCoins ?? 0),
        transferScrolls: (prev.transferScrolls ?? 0) + (exp.rewardTransferScrolls ?? 0),
        consumables: {
          ...prev.consumables,
          reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + (exp.rewardReforge ?? 0),
        },
        lastBattleReport: exp.battleReport ?? prev.lastBattleReport,
        materials: nextMats,
        heroAwakening: nextAwk,
        gems: [...(exp.rewardGems ?? []), ...prev.gems],
        relicChest: { ...prev.relicChest, tickets: prev.relicChest.tickets + (exp.rewardTickets ?? 0) },
        clearedDungeons: nextCleared,
        dungeonClears: nextDungeonClears,
        expeditions: prev.expeditions.filter((e) => e.id !== expeditionId),
        stats: { ...prev.stats, totalExpeditions: prev.stats.totalExpeditions + 1 },
      };
      next = advanceDailyMission(next, 'expedition', 1);
      next = addForgePassXp(next, PASS_XP_REWARDS.expedition);
      return next;
    });
    pushToast('Hadiah ekspedisi diklaim!', 'amber');
  }, [pushToast, setState]);

  const handleClaimAllExpeditions = useCallback(() => {
    const doneNow = stateRef.current.expeditions.filter((e) => e.completed);
    const doneCount = doneNow.length;
    if (doneCount <= 0) return;
    const totalGold = doneNow.reduce((sum, exp) => sum + (exp.rewardGold ?? 0), 0);
    setState((prev) => {
      const done = prev.expeditions.filter((e) => e.completed);
      if (done.length === 0) return prev;
      const nextMats = { ...prev.materials };
      const nextAwk = { ...prev.heroAwakening };
      const nextCleared = { ...prev.clearedDungeons };
      const nextDungeonClears = { ...(prev.dungeonClears ?? {}) };
      let nextGems = [...prev.gems];
      let goldSum = 0;
      let booksSum = 0;
      let coinsSum = 0;
      let scrollsSum = 0;
      let reforgeSum = 0;
      let ticketsSum = 0;
      let lastReport = prev.lastBattleReport;

      done.forEach((exp) => {
        goldSum += exp.rewardGold ?? 0;
        booksSum += exp.rewardSkillBooks ?? 0;
        coinsSum += exp.rewardAbyssCoins ?? 0;
        scrollsSum += exp.rewardTransferScrolls ?? 0;
        reforgeSum += exp.rewardReforge ?? 0;
        ticketsSum += exp.rewardTickets ?? 0;
        if (exp.battleReport) lastReport = exp.battleReport;
        (Object.entries(exp.rewardMaterials ?? {}) as [MaterialId, number][]).forEach(([k, v]) => {
          nextMats[k] = (nextMats[k] ?? 0) + v;
        });
        (exp.rewardShards ?? []).forEach((sh) => {
          const cur = nextAwk[sh.heroId] ?? { stars: 1, shards: 0 };
          nextAwk[sh.heroId] = { ...cur, shards: cur.shards + sh.amount };
        });
        if (exp.rewardGems?.length) nextGems = [...exp.rewardGems, ...nextGems];
        if (exp.won) {
          nextCleared[exp.dungeonId] = (nextCleared[exp.dungeonId] ?? 0) + 1;
          const diff: DungeonDifficulty = exp.difficulty ?? 'normal';
          const curDiffMap = { ...(nextDungeonClears[exp.dungeonId] ?? {}) };
          curDiffMap[diff] = (curDiffMap[diff] ?? 0) + 1;
          nextDungeonClears[exp.dungeonId] = curDiffMap;
        }
      });
      let next: GameState = {
        ...prev,
        gold: prev.gold + goldSum,
        skillBooks: (prev.skillBooks ?? 0) + booksSum,
        abyssCoins: (prev.abyssCoins ?? 0) + coinsSum,
        transferScrolls: (prev.transferScrolls ?? 0) + scrollsSum,
        consumables: {
          ...prev.consumables,
          reforgeCrystal: (prev.consumables.reforgeCrystal ?? 0) + reforgeSum,
        },
        lastBattleReport: lastReport,
        materials: nextMats,
        heroAwakening: nextAwk,
        gems: nextGems,
        relicChest: { ...prev.relicChest, tickets: prev.relicChest.tickets + ticketsSum },
        clearedDungeons: nextCleared,
        dungeonClears: nextDungeonClears,
        expeditions: prev.expeditions.filter((e) => !e.completed),
        stats: { ...prev.stats, totalExpeditions: prev.stats.totalExpeditions + done.length },
      };
      next = advanceDailyMission(next, 'expedition', done.length);
      next = addForgePassXp(next, PASS_XP_REWARDS.expedition * done.length);
      return next;
    });
    audioEngine.playCoins();
    pushToast(`Klaim Semua: ${doneCount} ekspedisi (+${totalGold.toLocaleString('id-ID')}g + Loot)!`, 'jade');
  }, [pushToast, setState, stateRef]);

  const handleClaimAbyssDailySweep = useCallback((): boolean => {
    const res = claimAbyssDailySweepPure(stateRef.current);
    if (!res.ok) {
      pushToast(res.error, 'crimson');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playCoins();
    pushToast(
      `Sapu Harian Abyss: +${res.abyssCoins} Koin Abyss · +${res.skillBooks} Kitab · +${res.gold.toLocaleString('id-ID')}g!`,
      'jade',
    );
    return true;
  }, [pushToast, setState, stateRef]);

  const handleClaimAbyssMilestone = useCallback(
    (floor: number): boolean => {
      const res = claimAbyssMilestonePure(stateRef.current, floor);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      pushToast(
        `Milestone Abyss Lt.${floor}: +${res.milestone.abyssCoins} Koin · +${res.milestone.starSeal} Segel ★ · +${res.milestone.skillBooks} Kitab!`,
        'amber',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleClaimAllAbyssMilestones = useCallback((): boolean => {
    const res = claimAllAbyssMilestonesPure(stateRef.current);
    if (res.claimedCount <= 0) {
      pushToast('Belum ada Milestone Lantai Abyss siap diklaim.', 'amber');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playGong('grand');
    pushToast(
      `Klaim ${res.claimedCount} Milestone Abyss: +${res.abyssCoins} Koin · +${res.starSeal} Segel ★ · +${res.skillBooks} Kitab!`,
      'jade',
    );
    return true;
  }, [pushToast, setState, stateRef]);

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
          highestFloor: res.won ? Math.max(prev.abyssTower.highestFloor, floor) : prev.abyssTower.highestFloor,
          currentFloor: res.won ? floor + 1 : floor,
          lastRunLog: res.logs,
        },
      };
      if (res.won) {
        next = advanceDailyMission(next, 'expedition', 1);
        next = addForgePassXp(next, PASS_XP_REWARDS.abyss);
        pushToast(`Lantai ${floor} ditaklukkan! +${res.rewardGold}g`, 'jade');
      } else {
        pushToast(`Kalah di Lantai ${floor}. Tingkatkan CP regu!`, 'crimson');
      }
      return next;
    });
  }, [pushToast, setState]);

  const handleAttackBoss = useCallback((heroIds: string[]) => {
    setState((prev) => {
      if (prev.worldBoss.attacksLeft <= 0) return prev;
      let useQi = false;
      const nextPotions = { ...prev.potions };
      if (prev.automation.autoPotionQi && (nextPotions.qi_pill ?? 0) > 0) {
        nextPotions.qi_pill -= 1;
        useQi = true;
      }
      const { damage: dmg, barsBroken, maxEnragePhase, battleReport } = calcWorldBossDamage(
        prev,
        heroIds,
        Math.random,
        useQi,
      );
      const res = services.worldBoss.submitDamage(prev.worldBoss, prev.workshopName, dmg, {
        barsBroken,
        maxEnragePhase,
      });
      services.worldFeed.broadcastEvent({
        tag: 'Boss',
        text: `${prev.workshopName} mencatat ${dmg.toLocaleString('id-ID')} DMG (Fase Murka ×${maxEnragePhase}) ke ${prev.worldBoss.name}!`,
        color: '#f97316',
      });
      const medalsGain = Math.max(6, Math.min(20, 6 + Math.floor(barsBroken * 1.5)));
      pushToast(
        `${res.isNewRecord ? 'REKOR BARU! ' : ''}${dmg.toLocaleString('id-ID')} DMG · Fase Murka ×${maxEnragePhase} · +${medalsGain} Lencana Boss!`,
        res.isNewRecord ? 'jade' : 'amber',
      );
      return addForgePassXp(
        {
          ...prev,
          potions: nextPotions,
          bossMedals: (prev.bossMedals ?? 0) + medalsGain,
          lastBattleReport: battleReport,
          worldBoss: res.boss,
          stats: { ...prev.stats, totalBossDamage: prev.stats.totalBossDamage + dmg },
        },
        PASS_XP_REWARDS.worldBoss,
      );
    });
  }, [pushToast, setState]);

  const handleClaimBossMilestone = useCallback(
    (milestoneId: string): boolean => {
      const res = claimWorldBossMilestonePure(stateRef.current, milestoneId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playCoins();
      pushToast(
        `Milestone ${res.milestone.label}: +${res.milestone.bossMedals} Lencana Boss · +${res.milestone.skillBooks} Kitab${res.milestone.starSeal > 0 ? ` · +${res.milestone.starSeal} Segel ★` : ''}!`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleClaimAllBossMilestones = useCallback((): boolean => {
    const res = claimAllWorldBossMilestonesPure(stateRef.current);
    if (res.claimedCount <= 0) {
      pushToast('Belum ada Milestone Damage World Boss yang siap diklaim.', 'amber');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playGong('medium');
    pushToast(
      `Klaim ${res.claimedCount} Milestone Boss: +${res.bossMedals} Lencana · +${res.skillBooks} Kitab${res.starSeal > 0 ? ` · +${res.starSeal} Segel ★` : ''}!`,
      'jade',
    );
    return true;
  }, [pushToast, setState, stateRef]);

  const handleClaimBossReward = useCallback(() => {
    setState((prev) => {
      const best = Math.max(prev.worldBoss.bestDamage ?? 0, prev.worldBoss.playerDamage ?? 0);
      if (prev.worldBoss.claimedCycle || best <= 0) return prev;
      const rank = services.worldBoss.getPlayerRank(prev.worldBoss, prev.workshopName);
      const reward = services.worldBoss.getTierReward(rank, prev.worldBoss.cycleId);
      return {
        ...prev,
        inbox: [
          {
            id: `boss_${prev.worldBoss.cycleId}_${Date.now()}`,
            title: `Hadiah World Boss (${reward.label})`,
            sender: 'Dewan Murim',
            body: `Selamat atas peringkat ${reward.label} melawan ${prev.worldBoss.name} (Rekor ${best.toLocaleString('id-ID')} DMG)!`,
            createdAt: Date.now(),
            claimed: false,
            rewardGold: reward.gold,
            rewardStones: reward.stones,
            rewardTickets: 1,
            rewardStabilizer: reward.stabilizer,
            rewardStarSeal: reward.starSeal,
            rewardSkillBooks: reward.skillBooks,
            rewardBossMedals: reward.bossMedals,
            rewardMaterials: { demon_core: reward.demonCores, phoenix_ingot: reward.phoenix },
          },
          ...prev.inbox,
        ],
        worldBoss: { ...prev.worldBoss, claimedCycle: true },
      };
    });
    pushToast('Hadiah World Boss dikirim ke Kotak Surat!', 'jade');
  }, [pushToast, setState]);

  return {
    handlePatchSquad,
    handleUnlockSquad,
    handleEquipItem,
    handleAutoEquipHero,
    handleUnequipAllHero,
    handleAwakenHero,
    handleUpgradeHeroSkill,
    handleSetDungeonDifficulty,
    handleStartExpedition,
    handleClaimExpedition,
    handleClaimAllExpeditions,
    handleChallengeAbyss,
    handleClaimAbyssDailySweep,
    handleClaimAbyssMilestone,
    handleClaimAllAbyssMilestones,
    handleAttackBoss,
    handleClaimBossMilestone,
    handleClaimAllBossMilestones,
    handleClaimBossReward,
  };
}
