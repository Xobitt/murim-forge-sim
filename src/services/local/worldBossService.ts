import { createInitialWorldBoss } from '../../core/engine';
import type { GameState, WorldBossState } from '../../core/types';
import type { IWorldBossService } from '../types';

export const localWorldBossService: IWorldBossService = {
  getBossState(state: GameState): WorldBossState {
    return state.worldBoss;
  },
  tickBoss(boss: WorldBossState, now = Date.now(), scaleCp = 0): WorldBossState {
    if (now >= boss.endsAt) {
      // cycleId ONLY increments when the World Boss HP actually hits 0 (defeated).
      const nextCycle = boss.currentHp <= 0 ? boss.cycleId + 1 : boss.cycleId;
      return createInitialWorldBoss(nextCycle, scaleCp);
    }
    // Gentle simulated rival DPS every tick
    if (boss.currentHp > 0 && Math.random() < 0.25) {
      const rIdx = Math.floor(Math.random() * boss.rivalDamages.length);
      const bump = 1200 + Math.floor(Math.random() * 4800);
      const rivals = boss.rivalDamages.map((r, i) => (i === rIdx ? { ...r, damage: r.damage + bump } : r));
      return {
        ...boss,
        currentHp: Math.max(0, boss.currentHp - bump),
        rivalDamages: rivals,
      };
    }
    return boss;
  },
  submitDamage(boss: WorldBossState, _playerName: string, damage: number) {
    const nextHp = Math.max(0, boss.currentHp - damage);
    const updated: WorldBossState = {
      ...boss,
      currentHp: nextHp,
      attacksLeft: Math.max(0, boss.attacksLeft - 1),
      playerDamage: boss.playerDamage + damage,
    };
    return { boss: updated, killed: nextHp === 0 };
  },
  getPlayerRank(boss: WorldBossState, playerName: string): number {
    const entries = [
      ...boss.rivalDamages,
      { name: playerName, sect: 'Pemain', damage: boss.playerDamage, isPlayer: true },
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
