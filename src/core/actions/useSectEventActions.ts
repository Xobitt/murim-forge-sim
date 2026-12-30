import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  attackSectBossPure,
  buySeasonalShopItemPure,
  buySectShopItemPure,
  challengeSeasonalStagePure,
  claimSeasonalMissionPure,
  claimSectBossMilestonePure,
  createOrJoinSectPure,
  donateSectPure,
  leaveSectPure,
  upgradeSectTechPure,
} from '../engine';
import { services } from '../../services';
import type { BattleSimReport, HeroFactionId, SectEmblemId, SectTechKey } from '../types';
import type { ActionDeps } from './types';

/** Thin glue hook for v3.6b Murim Sect/Clan & Rotating Seasonal Events */
export function useSectEventActions({ stateRef, setState, pushToast }: ActionDeps) {
  const handleCreateOrJoinSect = useCallback(
    (opts: {
      mode: 'create' | 'join';
      name?: string;
      emblem?: SectEmblemId;
      factionId?: HeroFactionId;
      presetId?: string;
    }): boolean => {
      const now = services.time.getNowMs();
      const res = createOrJoinSectPure(stateRef.current, {
        ...opts,
        dailyKey: services.time.getDailyKey(now),
        weeklyKey: services.time.getWeeklyKey(now),
      });
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      pushToast(
        opts.mode === 'create'
          ? `Sekte "${res.sectName}" berhasil didirikan! (+120 Koin Sekte)`
          : `Berhasil bergabung ke ${res.sectName}! (+120 Koin Sekte)`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleLeaveSect = useCallback((): boolean => {
    const res = leaveSectPure(stateRef.current);
    if (!res.ok) {
      pushToast(res.error, 'crimson');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    pushToast('Anda telah keluar dari Sekte (Koin & Teknologi Sekte tetap aman).', 'amber');
    return true;
  }, [pushToast, setState, stateRef]);

  const handleDonateSect = useCallback(
    (kind: 'gold' | 'essence'): boolean => {
      const now = services.time.getNowMs();
      const res = donateSectPure(
        stateRef.current,
        kind,
        services.time.getDailyKey(now),
        services.time.getWeeklyKey(now),
      );
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong(res.leveledUp ? 'grand' : 'medium');
      pushToast(
        `Donasi Sekte sukses: +${res.coinsGained} Koin Sekte & +${res.xpGained} XP${res.leveledUp ? ' · SEKTE NAIK LEVEL!' : ''}`,
        res.leveledUp ? 'amber' : 'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleUpgradeSectTech = useCallback(
    (techKey: SectTechKey): boolean => {
      const res = upgradeSectTechPure(stateRef.current, techKey);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      pushToast(`${res.techDef.name} naik ke Lv.${res.newLevel}/${res.techDef.maxLevel}!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleAttackSectBoss = useCallback((): { ok: false; error: string } | { ok: true; report: BattleSimReport } => {
    const now = services.time.getNowMs();
    const res = attackSectBossPure(
      stateRef.current,
      services.time.getDailyKey(now),
      services.time.getWeeklyKey(now),
      (now ^ 0x5ec7) >>> 0,
    );
    if (!res.ok) {
      pushToast(res.error, 'crimson');
      return res;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playGong('grand');
    pushToast(
      `Boss Sekte: ${res.damage.toLocaleString('id-ID')} DMG · +${res.coinsEarned} Koin Sekte (Kolektif ${res.collectivePct}%)!`,
      'amber',
    );
    return { ok: true, report: res.report };
  }, [pushToast, setState, stateRef]);

  const handleClaimSectBossMilestone = useCallback(
    (milestoneId: string): boolean => {
      const now = services.time.getNowMs();
      const res = claimSectBossMilestonePure(
        stateRef.current,
        milestoneId,
        services.time.getDailyKey(now),
        services.time.getWeeklyKey(now),
      );
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      pushToast(`Milestone Boss Sekte (${res.milestone.pctThreshold}%) diklaim!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleBuySectShop = useCallback(
    (itemId: string, choiceId?: string, count = 1): boolean => {
      const now = services.time.getNowMs();
      const res = buySectShopItemPure(
        stateRef.current,
        itemId,
        choiceId,
        services.time.getDailyKey(now),
        services.time.getWeeklyKey(now),
        count,
      );
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playCoins();
      pushToast(
        `Toko Sekte: membeli ${res.rewardLabel} (${res.totalCost.toLocaleString('id-ID')} Koin Sekte)!`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleClaimSeasonalMission = useCallback(
    (missionId: string): boolean => {
      const res = claimSeasonalMissionPure(stateRef.current, missionId, services.time.getDailyKey());
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      pushToast(
        `Misi Event diklaim: +${res.mission.rewardEventCoins} Koin Event & +${res.mission.rewardJade} Giok!`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleChallengeSeasonalStage = useCallback(
    (stageId: string): { ok: false; error: string } | { ok: true; report: BattleSimReport; won: boolean } => {
      const now = services.time.getNowMs();
      const res = challengeSeasonalStagePure(
        stateRef.current,
        stageId,
        services.time.getDailyKey(now),
        (now ^ 0x36e7) >>> 0,
      );
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong(res.won ? 'grand' : 'medium');
      pushToast(
        res.won
          ? `${res.stage.title} MENANG! +${res.eventCoinsGained} Koin Event${res.jadeGained > 0 ? ` & +${res.jadeGained} Giok` : ''}!`
          : `${res.stage.title} kalah — cek petunjuk taktis & Laporan Tempur!`,
        res.won ? 'jade' : 'crimson',
      );
      return { ok: true, report: res.report, won: res.won };
    },
    [pushToast, setState, stateRef],
  );

  const handleBuySeasonalShop = useCallback(
    (itemId: string, choiceId?: string): boolean => {
      const res = buySeasonalShopItemPure(stateRef.current, itemId, choiceId, services.time.getDailyKey());
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      pushToast(`Toko Event: menukar ${res.rewardLabel}!`, 'amber');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  return {
    handleCreateOrJoinSect,
    handleLeaveSect,
    handleDonateSect,
    handleUpgradeSectTech,
    handleAttackSectBoss,
    handleClaimSectBossMilestone,
    handleBuySectShop,
    handleClaimSeasonalMission,
    handleChallengeSeasonalStage,
    handleBuySeasonalShop,
  };
}
