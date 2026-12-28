import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { services } from '../services';
import type { WorldFeedItem } from './types';

interface TickContextValue {
  nowTs: number;
  worldFeed: WorldFeedItem[];
}

const TickContext = createContext<TickContextValue | null>(null);

/**
 * Isolated 1-second clock & live World Feed context so rapid ticks never
 * force re-renders of heavy Equipment / Gem grids or static screens.
 */
export const TickProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [worldFeed, setWorldFeed] = useState<WorldFeedItem[]>([]);

  useEffect(() => {
    const iv = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, []);

  useEffect(() => {
    const unsub = services.worldFeed.subscribeFeed(setWorldFeed);
    services.worldFeed.startSimulatedTicker();
    return () => {
      unsub();
      services.worldFeed.stopSimulatedTicker();
    };
  }, []);

  const value = useMemo(() => ({ nowTs, worldFeed }), [nowTs, worldFeed]);
  return <TickContext.Provider value={value}>{children}</TickContext.Provider>;
};

export function useTick(): TickContextValue {
  const ctx = useContext(TickContext);
  if (!ctx) throw new Error('useTick must be used within TickProvider');
  return ctx;
}
