import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  ARTIFACT_MAP,
  HERO_MAP,
  INNER_ART_MAP,
  PERMANENT_PILL_MAP,
  claimAllCodexPure,
  claimCodexEntryPure,
  consumePermanentPillPure,
  convertOverShardsPure,
  craftPermanentPillBatchPure,
  craftPermanentPillPure,
  equipBestInnerArtPure,
  equipInnerArtPure,
  equipSquadArtifactPure,
  extractInnerArtsPure,
  fuseInnerArtBatchPure,
  fuseInnerArtDuplicatePure,
  incrementQuestProgressPure,
  salvageBulkInnerArtsPure,
  salvageInnerArtPure,
  unequipInnerArtPure,
  upgradeArtifactPure,
  upgradeHeroMeridianPure,
  upgradeInnerArtLevelPure,
} from '../engine';
import { services } from '../../services';
import type {
  ArtifactId,
  HeroRoleId,
  InnerArtExtractionSummary,
  PermanentPillId,
  SquadId,
} from '../types';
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
    (artifactId: ArtifactId, payWith: 'currency' | 'cores' = 'currency'): boolean => {
      const res = upgradeArtifactPure(stateRef.current, artifactId, payWith);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      pushToast(
        res.newLevel === 1
          ? `Pusaka "${res.artifact.name}" berhasil dibuka (Lv.1)${res.paidWithCores ? ' via Inti Pusaka' : ''}!`
          : `${res.artifact.name} naik ke Lv.${res.newLevel}${res.paidWithCores ? ' via Inti Pusaka' : ''}!`,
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
          ? `${ARTIFACT_MAP[artifactId].name} dipasang pada Regu Utama!`
          : `Pusaka dilepas dari Regu Utama.`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleEquipInnerArt = useCallback(
    (heroId: string, artUid: string): boolean => {
      const res = equipInnerArtPure(stateRef.current, heroId, artUid);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      const def = INNER_ART_MAP[res.art.bookId];
      pushToast(`${def?.name ?? 'Kitab'} (T${res.art.tier}) dipasang pada ${HERO_MAP[heroId]?.name}!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleEquipBestInnerArt = useCallback(
    (heroId: string, preferredBookId?: string): boolean => {
      const res = equipBestInnerArtPure(stateRef.current, heroId, preferredBookId);
      if (!res.ok) {
        pushToast(res.error, 'amber');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      const def = INNER_ART_MAP[res.art.bookId];
      pushToast(
        `${HERO_MAP[heroId]?.name} otomatis memasang ${def?.name ?? 'Kitab'} T${res.art.tier} ★${res.art.star} Lv.${res.art.level}!`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleUnequipInnerArt = useCallback(
    (heroId: string): boolean => {
      const res = unequipInnerArtPure(stateRef.current, heroId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      pushToast(`Kitab Seni Dalam dilepas dari ${HERO_MAP[heroId]?.name}.`, 'amber');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleUpgradeInnerArt = useCallback(
    (artUid: string, payWith: 'dust' | 'books' = 'dust'): boolean => {
      const res = upgradeInnerArtLevelPure(stateRef.current, artUid, payWith);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      playRepeatSfx('gong');
      const def = INNER_ART_MAP[res.art.bookId];
      pushToast(`${def?.name ?? 'Kitab'} naik ke Lv.${res.art.level}!`, 'jade');
      return true;
    },
    [playRepeatSfx, pushToast, setState, stateRef],
  );

  const handleFuseInnerArt = useCallback(
    (targetUid: string, fodderUid: string): boolean => {
      const res = fuseInnerArtDuplicatePure(stateRef.current, targetUid, fodderUid);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      const def = INNER_ART_MAP[res.art.bookId];
      pushToast(
        res.promotedTier
          ? `PROMOSI TIER! ${def?.name} naik ke T${res.art.tier}!`
          : `Fusi sukses! ${def?.name} (T${res.art.tier}) naik ke ★${res.art.star}!`,
        'amber',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleFuseInnerArtBatch = useCallback(
    (targetUid: string, count: number | 'max' = 1): boolean => {
      const res = fuseInnerArtBatchPure(stateRef.current, targetUid, count);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      const def = INNER_ART_MAP[res.art.bookId];
      pushToast(
        res.promotedTiers > 0
          ? `Fusi ×${res.fusionsDone} selesai! ${def?.name} promosi ke T${res.art.tier} ★${res.art.star} (-${res.goldSpent.toLocaleString('id-ID')}g)!`
          : `Fusi ×${res.fusionsDone} selesai! ${def?.name} (T${res.art.tier}) naik ke ★${res.art.star} (-${res.goldSpent.toLocaleString('id-ID')}g)!`,
        'amber',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleSalvageBulkInnerArts = useCallback(
    (maxTier: 1 | 2 | 3): boolean => {
      const res = salvageBulkInnerArtsPure(stateRef.current, maxTier);
      if (!res.ok) {
        pushToast(res.error, 'amber');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playCoins();
      pushToast(
        `Lebur massal ${res.salvagedCount.toLocaleString('id-ID')} kitab bebas (T1–T${maxTier}) → +${res.dustGained.toLocaleString('id-ID')} Debu Kitab & +${res.goldGained.toLocaleString('id-ID')}g!`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleSalvageInnerArt = useCallback(
    (artUid: string): boolean => {
      const res = salvageInnerArtPure(stateRef.current, artUid);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playCoins();
      pushToast(`Kitab dilebur → +${res.dustGained} Debu Kitab & +${res.goldGained.toLocaleString('id-ID')}g!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleExtractInnerArts = useCallback(
    (
      count: 1 | 10,
      focusRole: HeroRoleId | 'all',
      currency: 'gold' | 'abyssCoins',
    ): { ok: false; error: string } | { ok: true; summary: InnerArtExtractionSummary } => {
      const seed = (services.time.getNowMs() ^ ((stateRef.current.innerArts?.length ?? 0) * 1013)) >>> 0;
      const res = extractInnerArtsPure(stateRef.current, count, focusRole, currency, seed);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong(count === 10 ? 'grand' : 'medium');
      const bestTier = Math.max(...res.summary.obtained.map((b) => b.tier));
      pushToast(`Ekstraksi ${count}× Kitab Seni Dalam selesai (Tertinggi T${bestTier})!`, bestTier >= 4 ? 'amber' : 'jade');
      return { ok: true, summary: res.summary };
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
    handleEquipInnerArt,
    handleEquipBestInnerArt,
    handleUnequipInnerArt,
    handleUpgradeInnerArt,
    handleFuseInnerArt,
    handleFuseInnerArtBatch,
    handleSalvageInnerArt,
    handleSalvageBulkInnerArts,
    handleExtractInnerArts,
  };
}
