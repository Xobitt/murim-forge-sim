import { createInitialWorldBoss } from '../../core/engine';
import type { GameState, WorldBossState } from '../../core/types';
import type { IWorldBossService } from '../types';

export const localWorldBossService: IWorldBossService = {
  getBossState(state: GameState): WorldBossState {
    return state.worldBoss;
  },
  tickBoss(boss: WorldBossState, now = Date.now(), scaleCp = 0): WorldBossState {
    if (now >= boss.endsAt) {
      // Advance cycleId when player participated (bestDamage > 0) or legacy boss reached 0 HP; AFK keeps current cycleId
      const participated = Math.max(boss.bestDamage ?? 0, boss.playerDamage ?? 0) > 0 || boss.currentHp <= 0;
      const nextCycle = participated ? boss.cycleId + 1 : boss.cycleId;
      return createInitialWorldBoss(nextCycle, scaleCp);
    }
    // Gentle simulated rival best-record progression (never kills Unlimited HP boss!)
    if (Math.random() < 0.2) {
      const rIdx = Math.floor(Math.random() * boss.rivalDamages.length);
      const barRef = Math.max(40_000, boss.barHp ?? Math.round(boss.maxHp / 10));
      const bump = Math.max(1500, Math.round(barRef * (0.04 + Math.random() * 0.08)));
      const rivals = boss.rivalDamages.map((r, i) => (i === rIdx ? { ...r, damage: r.damage + bump } : r));
      return {
        ...boss,
        rivalDamages: rivals,
      };
    }
    return boss;
  },
  submitDamage(
    boss: WorldBossState,
    _playerName: string,
    damage: number,
    opts?: { barsBroken?: number; maxEnragePhase?: number },
  ) {
    const prevBest = Math.max(boss.bestDamage ?? 0, boss.playerDamage ?? 0);
    const bestDamage = Math.max(prevBest, damage);
    const isNewRecord = damage > prevBest;
    const barHp = Math.max(10_000, boss.barHp ?? Math.round(boss.maxHp / 10));
    const remBarHp = Math.max(1, barHp - (damage % barHp));
    const updated: WorldBossState = {
      ...boss,
      // Unlimited HP Mode: Boss never dies at 0 HP; visual bar wraps cleanly for next attempt
      currentHp: remBarHp,
      attacksLeft: Math.max(0, boss.attacksLeft - 1),
      bestDamage,
      playerDamage: bestDamage,
      barsBroken: Math.max(boss.barsBroken ?? 0, opts?.barsBroken ?? Math.floor(damage / barHp)),
      maxEnragePhase: Math.max(boss.maxEnragePhase ?? 0, opts?.maxEnragePhase ?? Math.floor(damage / barHp)),
    };
    return { boss: updated, killed: false, isNewRecord };
  },
  getPlayerRank(boss: WorldBossState, playerName: string): number {
    const score = Math.max(boss.bestDamage ?? 0, boss.playerDamage ?? 0);
    const entries = [
      ...boss.rivalDamages,
      { name: playerName, sect: 'Pemain', damage: score, isPlayer: true },
    ].sort((a, b) => b.damage - a.damage);
    const idx = entries.findIndex((e) => e.isPlayer);
    return idx >= 0 ? idx + 1 : entries.length;
  },
  getTierReward(rank: number, cycleId = 1) {
    const scale = 1 + Math.max(0, cycleId - 1) * 0.35;
    if (rank === 1) {
      return {
        label: 'Rank #1',
        gold: Math.round(1600 * scale),
        stones: Math.round(8 * scale),
        demonCores: 3 + Math.floor(cycleId / 2),
        phoenix: 2 + Math.floor(cycleId / 3),
        stabilizer: 1 + (cycleId >= 3 ? 1 : 0),
        starSeal: 2,
        skillBooks: 6,
        bossMedals: 25,
      };
    }
    if (rank <= 2) {
      return {
        label: 'Rank #2',
        gold: Math.round(1100 * scale),
        stones: Math.round(6 * scale),
        demonCores: 2,
        phoenix: 1,
        stabilizer: 1,
        starSeal: 1,
        skillBooks: 4,
        bossMedals: 18,
      };
    }
    if (rank <= 3) {
      return {
        label: 'Rank #3',
        gold: Math.round(800 * scale),
        stones: Math.round(4 * scale),
        demonCores: 1,
        phoenix: 1,
        stabilizer: 0,
        starSeal: 1,
        skillBooks: 3,
        bossMedals: 12,
      };
    }
    return {
      label: `Rank #${rank}`,
      gold: Math.round(520 * scale),
      stones: Math.round(3 * scale),
      demonCores: 1,
      phoenix: 0,
      stabilizer: 0,
      starSeal: 0,
      skillBooks: 2,
      bossMedals: 8,
    };
  },
};
