import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  buyArenaTicketPure,
  claimAllWeeklyRaidMilestonesPure,
  claimArenaDailySalaryPure,
  claimWeeklyRaidMilestonePure,
  fightArenaOpponentPure,
  refreshArenaOpponentsPure,
  runDailyRaidPure,
  runWeeklyRaidRelayPure,
  setArenaSquadPure,
} from '../engine';
import { services } from '../../services';
import type { ArenaOpponent, BattleSimReport, DailyRaidRoomId, SquadId } from '../types';
import type { ActionDeps } from './types';

/** Thin glue hook for v3.5 Part 2: Murim Arena 4v4 + Daily & Weekly Relay Raids */
export function useArenaRaidActions({ stateRef, setState, pushToast }: ActionDeps) {
  const handleFightArena = useCallback(
    (opponent: ArenaOpponent): { ok: false; error: string } | { ok: true; report: BattleSimReport; won: boolean } => {
      const dk = services.time.getDailyKey();
      const wk = services.time.getWeeklyKey();
      const seed = (Date.now() ^ (opponent.rating * 131)) >>> 0;
      const res = fightArenaOpponentPure(stateRef.current, opponent, dk, wk, seed);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong(res.won ? 'grand' : 'medium');
      if (res.won) {
        services.worldFeed.broadcastEvent({
          tag: 'Dunia',
          text: `${res.state.workshopName} menundukkan ${opponent.sectName} di Arena Murim (+${res.ratingDelta} Rating)!`,
          color: '#fbbf24',
        });
      }
      pushToast(
        res.won
          ? `MENANG Arena! +${res.ratingDelta} Rating · +${res.coinsGained} Koin Arena · +${res.goldGained.toLocaleString('id-ID')}g`
          : `Kalah Arena (${res.ratingDelta} Rating) · Hiburan +${res.coinsGained} Koin Arena`,
        res.won ? 'jade' : 'amber',
      );
      return { ok: true, report: res.report, won: res.won };
    },
    [pushToast, setState, stateRef],
  );

  const handleRefreshArenaOpponents = useCallback(() => {
    const next = refreshArenaOpponentsPure(stateRef.current, services.time.getDailyKey());
    stateRef.current = next;
    setState(next);
    pushToast('Daftar 3 lawan Arena diperbarui!', 'amber');
  }, [pushToast, setState, stateRef]);

  const handleBuyArenaTicket = useCallback((): boolean => {
    const res = buyArenaTicketPure(stateRef.current, services.time.getDailyKey());
    if (!res.ok) {
      pushToast(res.error, 'crimson');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playCoins();
    pushToast('Berhasil membeli +1 Tiket Arena (-20 Giok Abadi)!', 'jade');
    return true;
  }, [pushToast, setState, stateRef]);

  const handleClaimArenaSalary = useCallback((): boolean => {
    const res = claimArenaDailySalaryPure(stateRef.current, services.time.getDailyKey());
    if (!res.ok) {
      pushToast(res.error, 'crimson');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playGong('medium');
    pushToast(
      `Gaji Liga ${res.league.name}: +${res.jadeGained} Giok Abadi · +${res.coinsGained} Koin Arena!`,
      'amber',
    );
    return true;
  }, [pushToast, setState, stateRef]);

  const handleSetArenaSquad = useCallback(
    (role: 'attack' | 'defense', squadId: SquadId): boolean => {
      const res = setArenaSquadPure(stateRef.current, role, squadId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      pushToast(
        role === 'attack' ? `Regu Serang Arena diatur ke Regu ${squadId}.` : `Regu Bertahan Arena diatur ke Regu ${squadId}.`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleRunDailyRaid = useCallback(
    (
      roomId: DailyRaidRoomId,
      tier: 1 | 2 | 3 | 4 | 5,
      squadId: SquadId,
      sweep = false,
    ): { ok: false; error: string } | { ok: true; won: boolean; report: BattleSimReport | null } => {
      const dk = services.time.getDailyKey();
      const wk = services.time.getWeeklyKey();
      const res = runDailyRaidPure(stateRef.current, roomId, tier, squadId, dk, wk, {
        sweep,
        seed: (Date.now() ^ (tier * 977)) >>> 0,
      });
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }
      stateRef.current = res.state;
      setState(res.state);
      if (!res.won) {
        pushToast(`Kalah di Raid T${tier} (tiket aman, tidak terpotong). Cek laporan DPS!`, 'crimson');
        return { ok: true, won: false, report: res.report };
      }
      audioEngine.playCoins();
      const parts: string[] = [];
      if (res.goldGained > 0) parts.push(`+${res.goldGained.toLocaleString('id-ID')}g`);
      if (res.skillBooksGained > 0) parts.push(`+${res.skillBooksGained} Kitab`);
      if (res.innerArtDustGained > 0) parts.push(`+${res.innerArtDustGained} Debu Kitab`);
      if (res.innerArtDropped) parts.push(`+1 Kitab Nei Gong T${res.innerArtDropped.tier}`);
      if (res.abyssCoinsGained > 0) parts.push(`+${res.abyssCoinsGained} Koin Abyss`);
      if (res.stonesGained > 0) parts.push(`+${res.stonesGained} Batu+`);
      if (res.reforgeGained > 0) parts.push(`+${res.reforgeGained} Reforge`);
      if (res.gemDropped) parts.push(`+1 Batu T${res.gemDropped.tier}`);
      pushToast(`${res.swept ? 'Sapu Instan' : 'Menang Raid'} T${tier}: ${parts.join(' · ')}!`, 'jade');
      return { ok: true, won: true, report: res.report };
    },
    [pushToast, setState, stateRef],
  );

  const handleRunWeeklyRaidRelay = useCallback((): boolean => {
    const dk = services.time.getDailyKey();
    const wk = services.time.getWeeklyKey();
    const res = runWeeklyRaidRelayPure(stateRef.current, dk, wk, Date.now() >>> 0);
    if (!res.ok) {
      pushToast(res.error, 'crimson');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playGong('grand');
    services.worldFeed.broadcastEvent({
      tag: 'Boss',
      text: `${res.state.workshopName} mencatat ${res.bestTotalDamage.toLocaleString('id-ID')} Total Skor Estafet 3 Regu di Raid Mingguan!`,
      color: '#c084fc',
    });
    pushToast(
      `${res.isNewRecord ? 'REKOR BARU! ' : ''}Estafet 3 Regu: ${res.runTotalDamage.toLocaleString('id-ID')} DMG (Terbaik: ${res.bestTotalDamage.toLocaleString('id-ID')})!`,
      res.isNewRecord ? 'jade' : 'amber',
    );
    return true;
  }, [pushToast, setState, stateRef]);

  const handleClaimWeeklyRaidMilestone = useCallback(
    (milestoneId: string): boolean => {
      const res = claimWeeklyRaidMilestonePure(
        stateRef.current,
        milestoneId,
        services.time.getDailyKey(),
        services.time.getWeeklyKey(),
      );
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('medium');
      pushToast(`Peti Raid Mingguan diklaim: ${res.milestone.label}!`, 'amber');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleClaimAllWeeklyRaidMilestones = useCallback((): boolean => {
    const res = claimAllWeeklyRaidMilestonesPure(
      stateRef.current,
      services.time.getDailyKey(),
      services.time.getWeeklyKey(),
    );
    if (res.claimedCount <= 0) {
      pushToast('Belum ada Peti Milestone Raid Mingguan siap diklaim.', 'amber');
      return false;
    }
    stateRef.current = res.state;
    setState(res.state);
    audioEngine.playGong('grand');
    pushToast(
      `Klaim ${res.claimedCount} Peti Mingguan: +${res.jadeGained} Giok${res.starSealGained > 0 ? ` · +${res.starSealGained} Segel ★` : ''}${res.medalsGained > 0 ? ` · +${res.medalsGained} Lencana` : ''}!`,
      'jade',
    );
    return true;
  }, [pushToast, setState, stateRef]);

  return {
    handleFightArena,
    handleRefreshArenaOpponents,
    handleBuyArenaTicket,
    handleClaimArenaSalary,
    handleSetArenaSquad,
    handleRunDailyRaid,
    handleRunWeeklyRaidRelay,
    handleClaimWeeklyRaidMilestone,
    handleClaimAllWeeklyRaidMilestones,
  };
}
