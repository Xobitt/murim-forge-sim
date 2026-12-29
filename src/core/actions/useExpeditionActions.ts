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
  getHeroAwakeningInfo,
  getItemPowerScore,
  runAbyssBattle,
  upgradeHeroSkillPure,
} from '../engine';
import { services } from '../../services';
import type { GameState, MaterialId, SlotId, SquadId, SquadState } from '../types';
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
  }, [setState]);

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
        skillBooks: (prev.skillBooks ?? 0) + (exp.rewardSkillBooks ?? 0),
        lastBattleReport: exp.battleReport ?? prev.lastBattleReport,
        materials: nextMats,
        heroAwakening: nextAwk,
        gems: [...(exp.rewardGems ?? []), ...prev.gems],
        relicChest: { ...prev.relicChest, tickets: prev.relicChest.tickets + (exp.rewardTickets ?? 0) },
        clearedDungeons: nextCleared,
        expeditions: prev.expeditions.filter((e) => e.id !== expeditionId),
        stats: { ...prev.stats, totalExpeditions: prev.stats.totalExpeditions + 1 },
      };
      next = advanceDailyMission(next, 'expedition', 1);
      next = addForgePassXp(next, PASS_XP_REWARDS.expedition);
      return next;
    });
    pushToast('Hadiah ekspedisi diklaim!', 'amber');
  }, [pushToast, setState]);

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
      if (prev.worldBoss.attacksLeft <= 0 || prev.worldBoss.currentHp <= 0) return prev;
      const { damage: dmg, battleReport } = calcWorldBossDamage(prev, heroIds);
      const res = services.worldBoss.submitDamage(prev.worldBoss, prev.workshopName, dmg);
      services.worldFeed.broadcastEvent({
        tag: 'Boss',
        text: `${prev.workshopName} mencatat ${dmg.toLocaleString('id-ID')} damage ke ${prev.worldBoss.name}!`,
        color: '#f97316',
      });
      const medalsGain = Math.max(5, Math.min(15, 5 + Math.floor(dmg / 25000)));
      pushToast(
        `Serangan Boss: ${dmg.toLocaleString('id-ID')} DMG (${battleReport.reactionsTriggered} Reaksi Qi · +${medalsGain} Lencana Boss)!`,
        'amber',
      );
      return addForgePassXp(
        {
          ...prev,
          bossMedals: (prev.bossMedals ?? 0) + medalsGain,
          lastBattleReport: battleReport,
          worldBoss: res.boss,
          stats: { ...prev.stats, totalBossDamage: prev.stats.totalBossDamage + dmg },
        },
        PASS_XP_REWARDS.worldBoss,
      );
    });
  }, [pushToast, setState]);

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
    handleStartExpedition,
    handleClaimExpedition,
    handleChallengeAbyss,
    handleAttackBoss,
    handleClaimBossReward,
  };
}
