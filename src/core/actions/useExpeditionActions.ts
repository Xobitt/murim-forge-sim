import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  HERO_MAP,
  MAX_HERO_STARS,
  PASS_XP_REWARDS,
  POTION_MAP,
  ROLE_MAP,
  SQUAD_UNLOCK_CONFIG,
  WEAPON_CLASS_META,
  addForgePassXp,
  applyExpeditionClaimPure,
  applyMetaTeamCompPure,
  applySquadPresetPure,
  autoEquipHeroPure,
  buildExpedition,
  calcWorldBossDamage,
  canHeroEquipItem,
  canUnlockSquad,
  claimAbyssDailySweepPure,
  claimAbyssMilestonePure,
  claimAllAbyssMilestonesPure,
  claimAllWorldBossMilestonesPure,
  claimWorldBossMilestonePure,
  equipWithInheritancePure,
  getHeroAwakeningInfo,
  getHeroRequiredWeaponClass,
  incrementQuestProgressPure,
  runAbyssBattle,
  saveSquadPresetPure,
  setSquadSlotHeroPure,
  upgradeHeroSkillPure,
} from '../engine';
import { services } from '../../services';
import type {
  DungeonDifficulty,
  GameState,
  GearInheritanceOptions,
  GearInheritancePreview,
  SlotId,
  SquadId,
  SquadPresetId,
  SquadState,
} from '../types';
import type { ActionDeps } from './types';

function consumeOrRestockQiPill(prev: GameState): {
  useQi: boolean;
  gold: number;
  potions: GameState['potions'];
} {
  let useQi = false;
  let gold = prev.gold;
  const potions = { ...prev.potions };
  if (prev.automation.autoPotionQi) {
    if ((potions.qi_pill ?? 0) > 0) {
      potions.qi_pill -= 1;
      useQi = true;
    } else if (prev.automation.autoRestockPotions && gold >= 1000 + POTION_MAP.qi_pill.buyPrice) {
      gold -= POTION_MAP.qi_pill.buyPrice;
      useQi = true;
    }
  }
  return { useQi, gold, potions };
}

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
    pushToast(`Regu ${squadId} resmi dibuka! Bebas isi 4 slot dari 18 Pendekar.`, 'amber');
    return true;
  }, [pushToast, setState, stateRef]);

  const handleSetSquadSlot = useCallback(
    (squadId: SquadId, slotIndex: number, heroId: string | null): boolean => {
      const res = setSquadSlotHeroPure(stateRef.current, squadId, slotIndex, heroId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      if (heroId) {
        const hName = HERO_MAP[heroId]?.name ?? heroId;
        pushToast(
          res.swappedFromSquadId
            ? `${hName} dipindahkan dari Regu ${res.swappedFromSquadId} ke Regu ${squadId} (Slot ${slotIndex + 1})!`
            : `${hName} dipasang di Regu ${squadId} (Slot ${slotIndex + 1})!`,
          'jade',
        );
      } else {
        pushToast(`Slot ${slotIndex + 1} Regu ${squadId} dikosongkan.`, 'amber');
      }
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleSaveSquadPreset = useCallback(
    (presetId: SquadPresetId, squadId: SquadId): boolean => {
      const res = saveSquadPresetPure(stateRef.current, presetId, squadId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      pushToast(`Formasi & Pusaka Regu ${squadId} disimpan ke ${res.preset.name}!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleApplySquadPreset = useCallback(
    (presetId: SquadPresetId, squadId: SquadId): boolean => {
      const res = applySquadPresetPure(stateRef.current, presetId, squadId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      pushToast(
        res.skippedCount > 0
          ? `${res.preset.name} diterapkan ke Regu ${squadId} (${res.skippedCount} Hero sedang misi dilewati).`
          : `${res.preset.name} diterapkan ke Regu ${squadId}!`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleApplyMetaTeamComp = useCallback(
    (heroIds: string[], compName: string, squadId: SquadId = 1): boolean => {
      const res = applyMetaTeamCompPure(stateRef.current, heroIds, squadId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      const missNote =
        res.missingHeroNames.length > 0
          ? ` (belum direkrut: ${res.missingHeroNames.join(', ')})`
          : '';
      pushToast(`Komposisi "${compName}" diterapkan (${res.appliedCount}/6 Pendekar)!${missNote}`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleEquipItem = useCallback((heroId: string, slot: SlotId, itemId: string | null) => {
    if (itemId) {
      const candidate = stateRef.current.inventory.find((i) => i.id === itemId);
      if (candidate && !canHeroEquipItem(heroId, candidate)) {
        const hero = HERO_MAP[heroId];
        const roleName = hero ? ROLE_MAP[hero.roleId]?.name ?? hero.role : 'Hero';
        const reqMeta = WEAPON_CLASS_META[getHeroRequiredWeaponClass(heroId)];
        pushToast(
          `${hero?.name ?? 'Hero'} (${roleName}) hanya bisa memakai ${reqMeta.name}!`,
          'crimson',
        );
        return;
      }
    }
    setState((prev) => {
      if (itemId) {
        const candidate = prev.inventory.find((i) => i.id === itemId);
        if (!candidate || candidate.slot !== slot || !canHeroEquipItem(heroId, candidate)) {
          return prev;
        }
      }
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
  }, [pushToast, setState, stateRef]);

  const handleEquipWithInheritance = useCallback(
    (
      heroId: string,
      slot: SlotId,
      candidateId: string,
      inheritOpts?: Omit<GearInheritanceOptions, 'donorId' | 'targetId'> | null,
    ): { ok: false; error: string } | { ok: true; preview: GearInheritancePreview | null } => {
      const res = equipWithInheritancePure(stateRef.current, heroId, slot, candidateId, inheritOpts);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      if (res.preview) {
        audioEngine.playGong('grand');
        const parts: string[] = [];
        if (res.preview.transferStars) parts.push(`★${res.preview.targetNewStars}`);
        if (res.preview.transferLevel) parts.push(`+${res.preview.targetNewLevel}`);
        if (res.preview.transferGems) parts.push('Batu Roh');
        if (res.preview.transferSubStats) parts.push('Sub-Stat');
        const bagNote =
          res.preview.gemsReturnedToBag > 0
            ? ` · ${res.preview.gemsReturnedToBag} Batu masuk Laci`
            : '';
        pushToast(`Dipasang & diwariskan (${parts.join(' · ')})!${bagNote}`, 'jade');
      }
      return { ok: true, preview: res.preview };
    },
    [pushToast, setState, stateRef],
  );

  const handleAutoEquipHero = useCallback((heroId: string) => {
    setState((prev) => autoEquipHeroPure(prev, heroId));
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
    if (info.stars >= MAX_HERO_STARS || info.shards < info.costNext) return false;
    const nextStars = info.stars + 1;
    stateRef.current = {
      ...stateRef.current,
      heroAwakening: { ...stateRef.current.heroAwakening, [heroId]: { stars: nextStars, shards: info.shards - info.costNext } },
    };
    setState((prev) => {
      const i = getHeroAwakeningInfo(prev, heroId);
      if (i.stars >= MAX_HERO_STARS || i.shards < i.costNext) return prev;
      return {
        ...prev,
        heroAwakening: { ...prev.heroAwakening, [heroId]: { stars: i.stars + 1, shards: i.shards - i.costNext } },
      };
    });
    playRepeatSfx('gong');
    if (!opts?.silent) {
      const hName = HERO_MAP[heroId]?.name ?? heroId;
      pushToast(
        nextStars === 1
          ? `${hName} berhasil direkrut (★1) dan siap bergabung ke Regu!`
          : nextStars >= 6
            ? `${hName} mencapai Transendensi Merah ★${nextStars}!`
            : `${hName} bangkit ke ★${nextStars}!`,
        nextStars >= 6 ? 'crimson' : nextStars === 1 ? 'jade' : 'amber',
      );
    }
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
        const qi = consumeOrRestockQiPill(prev);
        const diff = difficulty ?? prev.selectedDungeonDifficulty ?? 'normal';
        return {
          ...prev,
          gold: qi.gold,
          potions: qi.potions,
          expeditions: [buildExpedition(prev, dungeonId, heroIds, qi.useQi, squadId, diff), ...prev.expeditions],
        };
      });
    },
    [setState],
  );

  const handleClaimExpedition = useCallback((expeditionId: string) => {
    setState((prev) => applyExpeditionClaimPure(prev, [expeditionId]).state);
    pushToast('Hadiah ekspedisi diklaim!', 'amber');
  }, [pushToast, setState]);

  const handleClaimAllExpeditions = useCallback(() => {
    const doneNow = stateRef.current.expeditions.filter((e) => e.completed);
    if (doneNow.length <= 0) return;
    const totalGold = doneNow.reduce((sum, exp) => sum + (exp.rewardGold ?? 0), 0);
    const ids = doneNow.map((e) => e.id);
    setState((prev) => applyExpeditionClaimPure(prev, ids).state);
    audioEngine.playCoins();
    pushToast(`Klaim Semua: ${doneNow.length} ekspedisi (+${totalGold.toLocaleString('id-ID')}g + Loot)!`, 'jade');
  }, [pushToast, setState, stateRef]);

  const handleClaimAbyssDailySweep = useCallback((): boolean => {
    const res = claimAbyssDailySweepPure(stateRef.current);
    if (!res.ok) {
      pushToast(res.error, 'crimson');
      return false;
    }
    const nextState = incrementQuestProgressPure(
      res.state,
      'abyss',
      1,
      services.time.getDailyKey(),
      services.time.getWeeklyKey(),
    );
    stateRef.current = nextState;
    setState(nextState);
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
      const qi = consumeOrRestockQiPill(prev);
      const res = runAbyssBattle(prev, floor, heroIds, qi.useQi);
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
        gold: qi.gold + res.rewardGold,
        skillBooks: (prev.skillBooks ?? 0) + res.rewardSkillBooks,
        abyssCoins: (prev.abyssCoins ?? 0) + res.rewardAbyssCoins,
        lastBattleReport: res.battleReport,
        potions: qi.potions,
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
      const dk = services.time.getDailyKey();
      const wk = services.time.getWeeklyKey();
      next = incrementQuestProgressPure(next, 'abyss', 1, dk, wk);
      if (res.won) {
        next = incrementQuestProgressPure(next, 'arena_or_raid', 1, dk, wk);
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
      const qi = consumeOrRestockQiPill(prev);
      const { damage: dmg, barsBroken, maxEnragePhase, battleReport } = calcWorldBossDamage(
        prev,
        heroIds,
        Math.random,
        qi.useQi,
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
      const bossNext = addForgePassXp(
        {
          ...prev,
          gold: qi.gold,
          potions: qi.potions,
          bossMedals: (prev.bossMedals ?? 0) + medalsGain,
          lastBattleReport: battleReport,
          worldBoss: res.boss,
          stats: { ...prev.stats, totalBossDamage: prev.stats.totalBossDamage + dmg },
        },
        PASS_XP_REWARDS.worldBoss,
      );
      return incrementQuestProgressPure(
        bossNext,
        'world_boss',
        1,
        services.time.getDailyKey(),
        services.time.getWeeklyKey(),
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
    handleSetSquadSlot,
    handleSaveSquadPreset,
    handleApplySquadPreset,
    handleApplyMetaTeamComp,
    handleEquipItem,
    handleEquipWithInheritance,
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
