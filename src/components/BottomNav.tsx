import React from 'react';
import { Anvil, Backpack, Compass, Home, Store, Users } from 'lucide-react';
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
      icon: <Home className="h-4 w-4 shrink-0" />,
      badge: homeBadge > 0 ? homeBadge : undefined,
      badgeTone: 'rose',
    },
    { id: 'forge', label: 'Tempa', icon: <Anvil className="h-4 w-4 shrink-0" /> },
    { id: 'heroes', label: 'Hero', icon: <Users className="h-4 w-4 shrink-0" /> },
    { id: 'shop', label: 'Toko', icon: <Store className="h-4 w-4 shrink-0" />, badge: state.customers.length },
    { id: 'inventory', label: 'Inventori', icon: <Backpack className="h-4 w-4 shrink-0" />, badge: state.inventory.length },
    {
      id: 'expedition',
      label: 'Ekspedisi',
      icon: <Compass className="h-4 w-4 shrink-0" />,
      badge: completedExpCount > 0 ? completedExpCount : state.expeditions.length || undefined,
      badgeTone: completedExpCount > 0 ? 'emerald' : 'sky',
    },
  ];

  return (
    <nav className="compact-nav z-30 grid shrink-0 grid-cols-6 gap-1 border-t border-amber-500/30 bg-gradient-to-b from-[#17131e] to-[#0c0a10] px-1.5 py-1.5 backdrop-blur-md">
      {tabs.map((t) => {
        const active = activeTab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`relative flex min-h-[42px] items-center justify-center gap-1 rounded-xl border px-1 text-[10px] sm:text-[11px] lg:text-xs font-bold transition-all ${
              active
                ? 'border-amber-400/85 bg-gradient-to-b from-amber-500/28 to-orange-700/18 text-amber-200 shadow-[inset_0_1px_0_rgba(255,230,170,0.28),0_0_12px_rgba(245,158,11,0.22)]'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            {t.icon}
            <span className="truncate">{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span
                className={`hidden sm:inline-flex rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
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
