import React from 'react';
import { Anvil, Award, Bot, Coins, Mail, Trophy, Volume2, VolumeX } from 'lucide-react';
import { useGame } from '../core/GameContext';

export const Header: React.FC = () => {
  const {
    state,
    repLv,
    playerRank,
    activeAutoCount,
    unreadMailCount,
    setModal,
    handleNextDay,
    handleAudioChange,
  } = useGame();

  return (
    <header className="compact-header z-30 flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/30 bg-gradient-to-r from-[#0f0c14] via-[#1a1420] to-[#0f0c14] px-2.5 py-1.5 shadow-[0_4px_20px_rgba(0,0,0,0.65)]">
      {/* Left: Brand, Rank & Day */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/60 bg-amber-500/15 text-amber-300">
          <Anvil className="h-4 w-4" />
        </div>
        <div className="leading-tight min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate font-display text-xs lg:text-sm font-bold text-amber-200 max-w-[140px] sm:max-w-none">
              {state.workshopName}
            </h1>
            <button
              type="button"
              onClick={() => setModal('leaderboard', true)}
              className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 px-1.5 py-0.2 text-[9px] font-bold text-emerald-300 hover:bg-emerald-900"
              title="Papan Peringkat Top 50"
            >
              <Trophy className="h-2.5 w-2.5" />#{playerRank}
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-[9px] text-zinc-400">
            <span>Hari {state.day} · Rep Lv.{repLv}</span>
            <button
              type="button"
              onClick={handleNextDay}
              className="rounded bg-zinc-800 px-1 text-[8px] text-amber-300 hover:bg-zinc-700"
              title="Ganti Hari & Event Pasar"
            >
              +Hari
            </button>
          </div>
        </div>
      </div>

      {/* Right: Uncluttered Core Status & Quick Icons */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-black/50 px-2 py-1 text-[11px] lg:text-xs font-bold text-amber-300">
          <Coins className="h-3.5 w-3.5" />
          {state.gold.toLocaleString('id-ID')}g
        </div>
        <div className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-black/50 px-2 py-1 text-[11px] font-bold text-emerald-300">
          <Award className="h-3.5 w-3.5" />
          {state.reputation}
        </div>
        <button
          type="button"
          onClick={() => setModal('autoHub', true)}
          className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[10px] lg:text-[11px] font-bold ${
            activeAutoCount > 0
              ? 'border-emerald-400/70 bg-emerald-950/60 text-emerald-200'
              : 'border-zinc-700 bg-zinc-900/70 text-zinc-300'
          }`}
          title="Auto Hub"
        >
          <Bot className="h-3.5 w-3.5" />
          <span>AUTO {activeAutoCount}/7</span>
        </button>
        {unreadMailCount > 0 && (
          <button
            type="button"
            onClick={() => setModal('inbox', true)}
            className="relative min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-rose-500/50 bg-rose-950/40 text-amber-200"
            title="Kotak Surat Baru"
          >
            <Mail className="h-3.5 w-3.5" />
            <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
              {unreadMailCount}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => handleAudioChange({ muted: !state.audio.muted })}
          className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-zinc-800 bg-black/50 text-amber-300"
          title="Mute / Unmute"
        >
          {state.audio.muted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
      </div>
    </header>
  );
};
