import {
  buildArenaLeaderboardPure,
  generateArenaOpponentsPure,
  getArenaLeague,
} from '../../core/engine';
import type { IArenaService } from '../types';

export const localArenaService: IArenaService = {
  getOpponents(rating, playerSquadCp, seed) {
    return generateArenaOpponentsPure(rating, playerSquadCp, seed);
  },
  getLeaderboard(playerRating, playerName, playerCp) {
    return buildArenaLeaderboardPure(playerRating, playerName, playerCp);
  },
  resolveRankRewards(rating) {
    const league = getArenaLeague(rating);
    return {
      league,
      dailyJade: league.dailyJade,
      dailyCoins: league.dailyCoins,
    };
  },
};
