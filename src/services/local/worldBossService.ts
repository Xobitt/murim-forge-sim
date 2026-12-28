import { createInitialWorldBoss } from '../../core/engine';
import type { GameState, WorldBossState } from '../../core/types';
import type { IWorldBossService } from '../types';

export const localWorldBossService: IWorldBossService = {
  getBossState(state: GameState): WorldBossState {
    return state.worldBoss;
  },
  tickBoss(boss: WorldBossState, now = Date.now()): WorldBossState {
    if (now >= boss.endsAt) {
      return createInitialWorldBoss(boss.cycleId + 1);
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
  getTierReward(rank: number) {
    if (rank === 1) {
      return { label: 'Rank #1', gold: 1600, stones: 8, demonCores: 3, phoenix: 2, stabilizer: 1 };
    }
    if (rank <= 2) {
      return { label: 'Rank #2', gold: 1100, stones: 6, demonCores: 2, phoenix: 1, stabilizer: 1 };
    }
    if (rank <= 3) {
      return { label: 'Rank #3', gold: 800, stones: 4, demonCores: 1, phoenix: 1, stabilizer: 0 };
    }
    return { label: `Rank #${rank}`, gold: 520, stones: 3, demonCores: 1, phoenix: 0, stabilizer: 0 };
  },
};
