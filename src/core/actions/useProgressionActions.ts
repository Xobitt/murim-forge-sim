import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  ARTIFACT_MAP,
  HERO_MAP,
  PERMANENT_PILL_MAP,
  claimAllCodexPure,
  claimCodexEntryPure,
  consumePermanentPillPure,
  convertOverShardsPure,
  craftPermanentPillBatchPure,
  craftPermanentPillPure,
  equipSquadArtifactPure,
  incrementQuestProgressPure,
  upgradeArtifactPure,
  upgradeHeroMeridianPure,
} from '../engine';
import { services } from '../../services';
import type { ArtifactId, PermanentPillId, SquadId } from '../types';
import type { ActionDeps } from './types';

/** Thin glue hook for v3.4.2 Part 2 Progression Systems (Codex, Meridian, Permanent Pills, Squad Artifacts) */
export function useProgressionActions({ stateRef, setState, pushToast, playRepeatSfx }: ActionDeps) {
  const handleClaimCodexEntry = useCallback(
    (entryId: string): boolean => {
      const res = claimCodexEntryPure(stateRef.current, entryId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      pushToast(`Koleksi "${res.entry.title}" diklaim (+${res.entry.points} Poin)!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleClaimAllCodex = useCallback((): boolean => {
    const res = claimAllCodexPure(stateRef.current);
    if (!res.ok) {
      pushToast(res.error, 'amber');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playGong('grand');
    pushToast(`Klaim Semua Koleksi: ${res.claimedCount} entri (+${res.pointsGained} Poin Empu)!`, 'jade');
    return true;
  }, [pushToast, setState, stateRef]);

  const handleUpgradeMeridian = useCallback(
    (heroId: string, payWith: 'abyss' | 'material' = 'material', opts?: { silent?: boolean }): boolean => {
      const res = upgradeHeroMeridianPure(stateRef.current, heroId, payWith);
      if (!res.ok) {
        if (!opts?.silent) pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      if (res.breakthrough) {
        audioEngine.playGong('grand');
        pushToast(`TEROBOSAN ALAM! ${HERO_MAP[heroId]?.name} mencapai ${res.realmName} (${res.newNode}/30)!`, 'amber');
      } else {
        playRepeatSfx('gong');
        if (!opts?.silent) pushToast(`${HERO_MAP[heroId]?.name} Meridian naik ke Titik ${res.newNode}/30!`, 'jade');
      }
      return true;
    },
    [playRepeatSfx, pushToast, setState, stateRef],
  );

  const handleCraftPermanentPill = useCallback(
    (pillId: PermanentPillId, opts?: { silent?: boolean }): boolean => {
      const res = craftPermanentPillPure(stateRef.current, pillId);
      if (!res.ok) {
        if (!opts?.silent) pushToast(res.error, 'crimson');
        return false;
      }
      const nextState = incrementQuestProgressPure(
        res.state,
        'alchemy',
        1,
        services.time.getDailyKey(),
        services.time.getWeeklyKey(),
      );
      stateRef.current = nextState;
      setState(nextState);
      playRepeatSfx('quench');
      if (!opts?.silent) pushToast(`Berhasil meracik ${res.pill.name}!`, 'jade');
      return true;
    },
    [playRepeatSfx, pushToast, setState, stateRef],
  );

  const handleCraftPermanentPillBatch = useCallback(
    (pillId: PermanentPillId, count: number | 'max'): boolean => {
      const res = craftPermanentPillBatchPure(stateRef.current, pillId, count);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      const nextState = incrementQuestProgressPure(
        res.state,
        'alchemy',
        res.crafted,
        services.time.getDailyKey(),
        services.time.getWeeklyKey(),
      );
      stateRef.current = nextState;
      setState(nextState);
      playRepeatSfx('quench');
      pushToast(`Meracik ${res.crafted.toLocaleString('id-ID')}× ${res.pill.name}!`, 'jade');
      return true;
    },
    [playRepeatSfx, pushToast, setState, stateRef],
  );

  const handleConvertOverShards = useCallback(
    (opts: {
      sourceHeroId: string | 'all';
      targetKind: 'skill_book' | 'hero_shard';
      targetHeroId?: string;
      count: number | 'max';
    }): boolean => {
      const res = convertOverShardsPure(stateRef.current, opts);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      pushToast(`Konversi ${res.shardsSpent} Over-Shard → ${res.rewardLabel}!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleConsumePermanentPill = useCallback(
    (heroId: string, pillId: PermanentPillId, amount: number | 'max' = 1): boolean => {
      const res = consumePermanentPillPure(stateRef.current, heroId, pillId, amount);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      playRepeatSfx('gong');
      pushToast(
        `${HERO_MAP[heroId]?.name} meminum ${res.consumed}× ${PERMANENT_PILL_MAP[pillId].shortName} (${res.totalForHero}/30)!`,
        'jade',
      );
      return true;
    },
    [playRepeatSfx, pushToast, setState, stateRef],
  );

  const handleUpgradeArtifact = useCallback(
    (artifactId: ArtifactId): boolean => {
      const res = upgradeArtifactPure(stateRef.current, artifactId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      pushToast(
        res.newLevel === 1
          ? `Pusaka "${res.artifact.name}" berhasil dibuka (Lv.1)!`
          : `${res.artifact.name} naik ke Lv.${res.newLevel}!`,
        'amber',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleEquipSquadArtifact = useCallback(
    (squadId: SquadId, artifactId: ArtifactId | null): boolean => {
      const res = equipSquadArtifactPure(stateRef.current, squadId, artifactId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      pushToast(
        artifactId
          ? `${ARTIFACT_MAP[artifactId].name} dipasang pada Regu ${squadId}!`
          : `Pusaka dilepas dari Regu ${squadId}.`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  return {
    handleClaimCodexEntry,
    handleClaimAllCodex,
    handleUpgradeMeridian,
    handleCraftPermanentPill,
    handleCraftPermanentPillBatch,
    handleConvertOverShards,
    handleConsumePermanentPill,
    handleUpgradeArtifact,
    handleEquipSquadArtifact,
  };
}
