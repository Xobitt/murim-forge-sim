import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { GameState } from '../types';

export interface ToastItem {
  id: number;
  msg: string;
  tone: 'amber' | 'jade' | 'crimson';
}

export type ModalKey =
  | 'autoHub'
  | 'relic'
  | 'inbox'
  | 'liveOps'
  | 'leaderboard'
  | 'settings'
  | 'upgrades'
  | 'topUp'
  | 'codex'
  | 'goldExchange'
  | 'gacha'
  | 'sect'
  | 'seasonalEvent';

export interface ActionDeps {
  stateRef: MutableRefObject<GameState>;
  setState: Dispatch<SetStateAction<GameState>>;
  pushToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
  playRepeatSfx: (kind: 'coins' | 'quench' | 'gong') => void;
  persistNow: (target?: GameState) => void;
}
