import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  ACHIEVEMENTS,
  BLUEPRINTS,
  LOGIN_REWARDS_7D,
  POTION_MAP,
  REDEEM_CODES,
  TITLE_MAP,
  WORKSHOP_META,
  addForgePassXp,
  advanceDayPure,
  canAffordMaterials,
  craftPotionBatchPure,
  createCraftedItem,
  createInitialState,
  getAchievementMetric,
  getForgePassReward,
  getTodayKey,
  getUpgradeCost,
  rollRelicChestBatchPure,
  transmuteMaterialPure,
} from '../engine';
import { services } from '../../services';
import type {
  AutomationSettings,
  BuffPotionId,
  GameState,
  MaterialId,
  PotionId,
  RelicBatchPullSummary,
  WorkshopKey,
} from '../types';
import type { ActionDeps } from './types';

export function useLiveOpsActions({ stateRef, setState, pushToast, playRepeatSfx, persistNow }: ActionDeps) {
  const claimAllInternal = useCallback((prev: GameState): { next: GameState; count: number; goldGained: number } => {
    let count = 0;
    let goldGained = 0;
    let next = prev;
    const nextMats = { ...prev.materials };
    const nextPotions = { ...prev.potions };
    let nextStab = prev.consumables.stabilizer ?? 0;
    let nextReforge = prev.consumables.reforgeCrystal ?? 0;
    let nextStarSeal = prev.consumables.starSeal ?? 0;
    let nextJade = prev.jadeCurrency ?? 0;
    let nextSkillBooks = prev.skillBooks ?? 0;
    let nextAbyssCoins = prev.abyssCoins ?? 0;
    let nextBossMedals = prev.bossMedals ?? 0;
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
      nextJade += m.rewardJade ?? 0;
      nextSkillBooks += m.rewardSkillBooks ?? 0;
      nextAbyssCoins += m.rewardAbyssCoins ?? 0;
      nextBossMedals += m.rewardBossMedals ?? 0;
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
        jadeCurrency: nextJade,
        skillBooks: nextSkillBooks,
        abyssCoins: nextAbyssCoins,
        bossMedals: nextBossMedals,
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

  const handlePatchAutomation = useCallback((patch: Partial<AutomationSettings>) => {
    setState((prev) => {
      const nextAuto = { ...prev.automation, ...patch };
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
  }, [setState]);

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
  }, [playRepeatSfx, pushToast, setState, stateRef]);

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
  }, [playRepeatSfx, pushToast, setState, stateRef]);

  const handleCraftPotionBatch = useCallback(
    (id: PotionId, count: number | 'max'): boolean => {
      const res = craftPotionBatchPure(stateRef.current, id, count);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong(res.crafted >= 10 ? 'grand' : 'medium');
      pushToast(`Meracik ${res.crafted}× ${POTION_MAP[id].name}!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleTransmuteMaterial = useCallback(
    (recipeId: string, count: number | 'max'): boolean => {
      const res = transmuteMaterialPure(stateRef.current, recipeId, count);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong(res.times >= 10 ? 'grand' : 'medium');
      pushToast(`Transmutasi ${res.times}× selesai (+${res.totalOut.toLocaleString('id-ID')} hasil)!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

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
  }, [playRepeatSfx, pushToast, setState, stateRef]);

  const handleRelicPull = useCallback(
    (count: number, currency: 'ticket' | 'gold'): RelicBatchPullSummary | null => {
      const res = rollRelicChestBatchPure(stateRef.current, count, currency);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return null;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong(res.summary.byRarity.mythic > 0 || count >= 10 ? 'grand' : 'medium');
      return res.summary;
    },
    [pushToast, setState, stateRef],
  );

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
        jadeCurrency: (prev.jadeCurrency ?? 0) + (m.rewardJade ?? 0),
        skillBooks: (prev.skillBooks ?? 0) + (m.rewardSkillBooks ?? 0),
        abyssCoins: (prev.abyssCoins ?? 0) + (m.rewardAbyssCoins ?? 0),
        bossMedals: (prev.bossMedals ?? 0) + (m.rewardBossMedals ?? 0),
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
  }, [pushToast, setState]);

  const handleClaimAllRewards = useCallback(() => {
    const res = claimAllInternal(stateRef.current);
    if (res.count === 0) {
      pushToast('Tidak ada hadiah siap klaim saat ini.', 'amber');
      return;
    }
    setState(res.next);
    audioEngine.playCoins();
    pushToast(`Klaim Semua: ${res.count} hadiah (+${res.goldGained}g)!`, 'jade');
  }, [claimAllInternal, pushToast, setState, stateRef]);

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
  }, [setState, stateRef]);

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
  }, [playRepeatSfx, pushToast, setState, stateRef]);

  const handleNextDay = useCallback(() => {
    setState((prev) => {
      const res = advanceDayPure(prev);
      pushToast(`Hari ${res.state.day}: ${res.nextEventName} (${res.nextEventBadge})`, 'amber');
      return res.state;
    });
  }, [pushToast, setState]);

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
  }, [pushToast, setState]);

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
  }, [pushToast, setState]);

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
  }, [pushToast, setState]);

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
  }, [pushToast, setState]);

  const handleImportState = useCallback((next: GameState) => {
    setState(next);
    persistNow(next);
    pushToast('Data save berhasil dipulihkan!', 'jade');
  }, [persistNow, pushToast, setState]);

  const handleResetState = useCallback(() => {
    services.save.clear();
    const fresh = createInitialState();
    setState(fresh);
    persistNow(fresh);
    pushToast('Data game direset ke awal.', 'amber');
  }, [persistNow, pushToast, setState]);

  const handleToggleTicker = useCallback(() => {
    setState((prev) => ({ ...prev, uiPrefs: { showTicker: !prev.uiPrefs.showTicker } }));
  }, [setState]);

  const handleAudioChange = useCallback((patch: Partial<GameState['audio']>) => {
    setState((prev) => ({ ...prev, audio: { ...prev.audio, ...patch } }));
  }, [setState]);

  const handleToggleElixirAuto = useCallback((id: BuffPotionId) => {
    setState((prev) => ({
      ...prev,
      automation: {
        ...prev.automation,
        autoPotionElixirs: { ...prev.automation.autoPotionElixirs, [id]: !prev.automation.autoPotionElixirs[id] },
      },
    }));
  }, [setState]);

  const handleRenameWorkshop = useCallback((name: string) => {
    setState((prev) => ({ ...prev, workshopName: name }));
    pushToast(`Nama bengkel diubah menjadi “${name}”!`, 'jade');
  }, [pushToast, setState]);

  const handleSelectTitle = useCallback((titleId: string | null) => {
    setState((prev) => ({ ...prev, activeTitleId: titleId }));
  }, [setState]);

  return {
    claimAllInternal,
    handlePatchAutomation,
    handleUsePotion,
    handleCraftPotion,
    handleCraftPotionBatch,
    handleTransmuteMaterial,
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
    handleImportState,
    handleResetState,
    handleToggleTicker,
    handleAudioChange,
    handleToggleElixirAuto,
    handleRenameWorkshop,
    handleSelectTitle,
  };
}
