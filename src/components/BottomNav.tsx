import React from 'react';
import { Anvil, Backpack, Compass, Home, Store } from 'lucide-react';
import { useGame } from '../core/GameContext';
import type { TabId } from '../core/types';

export const BottomNav: React.FC = () => {
  const { activeTab, setActiveTab, state, claimableCount, unreadMailCount, completedExpCount } = useGame();
  const homeBadge = claimableCount + unreadMailCount;

  const tabs: {
    id: TabId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    badgeTone?: 'amber' | 'emerald' | 'sky' | 'rose';
  }[] = [
    {
      id: 'home',
      label: 'Beranda',
      icon: <Home className="h-4 w-4" />,
      badge: homeBadge > 0 ? homeBadge : undefined,
      badgeTone: 'rose',
    },
    { id: 'forge', label: 'Tempa', icon: <Anvil className="h-4 w-4" /> },
    { id: 'shop', label: 'Toko', icon: <Store className="h-4 w-4" />, badge: state.customers.length },
    { id: 'inventory', label: 'Inventori', icon: <Backpack className="h-4 w-4" />, badge: state.inventory.length },
    {
      id: 'expedition',
      label: 'Ekspedisi',
      icon: <Compass className="h-4 w-4" />,
      badge: completedExpCount > 0 ? completedExpCount : state.expeditions.length || undefined,
      badgeTone: completedExpCount > 0 ? 'emerald' : 'sky',
    },
  ];

  return (
    <nav className="compact-nav z-30 grid grid-cols-5 gap-1 border-t border-amber-500/25 bg-[#121019]/95 px-2 py-1.5 backdrop-blur-md shrink-0">
      {tabs.map((t) => {
        const active = activeTab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`relative flex min-h-[42px] items-center justify-center gap-1 rounded-xl border px-1 text-[11px] lg:text-xs font-bold transition-all ${
              active
                ? 'border-amber-400/80 bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 text-amber-200 shadow-inner'
                : 'border-zinc-800/80 bg-black/40 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
            }`}
          >
            {t.icon}
            <span className="truncate">{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
                  t.badgeTone === 'rose'
                    ? 'bg-rose-500 text-white'
                    : t.badgeTone === 'emerald'
                      ? 'bg-emerald-500 text-black'
                      : t.badgeTone === 'sky'
                        ? 'bg-sky-500 text-black'
                        : 'bg-amber-500/90 text-black'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
};
