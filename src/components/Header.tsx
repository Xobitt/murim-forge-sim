import React from 'react';
import { Anvil, Bot, Coins, Gem, Mail, Plus, Trophy, Volume2, VolumeX } from 'lucide-react';
import { useGame } from '../core/GameContext';
import { useTick } from '../core/TickContext';
import { POTION_MAP, formatDurationCompact } from '../core/engine';
import type { BuffPotionId } from '../core/types';

/** Slim single-row floating Murim Game HUD (~46–50px). Materials are shown contextually per screen. */
export const Header: React.FC = () => {
  const {
    state,
    repLv,
    playerRank,
    smithTitle,
    codexSummary,
    activeAutoCount,
    hasFreeGoldExchange,
    unreadMailCount,
    setModal,
    openAlchemy,
    handleNextDay,
    handleAudioChange,
  } = useGame();
  const { nowTs } = useTick();

  const activeBuffs = (['dragon_elixir', 'luck_elixir', 'merchant_elixir'] as BuffPotionId[])
    .map((id) => ({
      id,
      rem: Math.max(0, Math.ceil(((state.activeBuffs[id] ?? 0) - nowTs) / 1000)),
      def: POTION_MAP[id],
    }))
    .filter((b) => b.rem > 0);

  return (
    <header className="compact-header z-30 flex h-[48px] shrink-0 items-center justify-between gap-2 border-b border-amber-500/30 bg-gradient-to-r from-[#0e0b13] via-[#1a1321] to-[#0e0b13] px-2.5 shadow-[0_6px_18px_rgba(0,0,0,0.72)]">
      {/* Left: Emblem, Name, Rank & Rep */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="rpg-slot flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/60 text-amber-300">
          <Anvil className="h-4 w-4" />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <h1 className="max-w-[125px] truncate font-display text-xs font-bold text-amber-200 sm:max-w-[220px] lg:text-sm">
              {state.workshopName}
            </h1>
            <button
              type="button"
              onClick={() => setModal('leaderboard', true)}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-emerald-500/45 bg-emerald-950/70 px-1.5 py-0.2 text-[9px] font-bold text-emerald-300 hover:bg-emerald-900"
              title="Papan Peringkat Top 50"
            >
              <Trophy className="h-2.5 w-2.5" />#{playerRank}
            </button>
            <button
              type="button"
              onClick={() => setModal('codex', true)}
              className={`relative hidden md:inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.2 text-[9px] font-bold hover:brightness-110 ${smithTitle.current.badgeCls}`}
              title={`Gelar Empu (${smithTitle.points} Poin Koleksi) — Ketuk untuk buka Kitab Koleksi`}
            >
              <span>{smithTitle.current.name}</span>
              {codexSummary.claimableCount > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-ping" />
              )}
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-[9px] text-zinc-400">
            <span className="font-semibold text-zinc-300">Rep Lv.{repLv}</span>
            <span>·</span>
            <span>H.{state.day}</span>
            <button
              type="button"
              onClick={handleNextDay}
              className="rounded border border-amber-500/30 bg-black/50 px-1 text-[8px] font-bold text-amber-300 hover:bg-amber-950/70"
              title="Ganti Hari & Event Pasar"
            >
              +Hari
            </button>
          </div>
        </div>
      </div>

      {/* Right: Buff mini-icons, Gold pill, AUTO, Inbox, Audio */}
      <div className="flex shrink-0 items-center gap-1.5">
        {activeBuffs.length > 0 && (
          <div className="hidden sm:flex items-center gap-1 mr-0.5">
            {activeBuffs.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => openAlchemy()}
                title={`${b.def.name} · ${formatDurationCompact(b.rem)}`}
                className="relative flex h-8 w-8 items-center justify-center rounded-full border bg-black/70 transition-transform hover:scale-105"
                style={{ borderColor: `${b.def.color}aa`, boxShadow: `0 0 8px ${b.def.color}44` }}
              >
                <img src={b.def.icon} alt={b.def.shortName} className="h-5 w-5 object-contain" />
                <span className="absolute -bottom-1 rounded bg-black/95 px-1 text-[7px] font-bold leading-tight text-zinc-100 border border-zinc-700">
                  {b.rem >= 3600 ? `${Math.floor(b.rem / 3600)}j` : `${Math.max(1, Math.ceil(b.rem / 60))}m`}
                </span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => setModal('goldExchange', true)}
          title="Tukar Giok Abadi → Gold (Subsidi Gratis 1×/Hari)"
          className="relative inline-flex min-h-[30px] items-center gap-1 rounded-full border border-amber-400/55 bg-gradient-to-b from-amber-950/75 to-black/80 pl-2 pr-1 text-[10px] sm:text-[11px] font-black text-amber-300 shadow-[inset_0_1px_0_rgba(254,240,138,0.28)] hover:brightness-110 transition-all"
        >
          <Coins className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span>{state.gold.toLocaleString('id-ID')}g</span>
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-black">
            <Plus className="h-3 w-3 stroke-[3]" />
          </span>
          {hasFreeGoldExchange && (
            <span
              className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-black bg-emerald-400"
              aria-label="Subsidi Gold Gratis Tersedia"
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => setModal('topUp', true)}
          title="Paviliun Top-Up & Toko Giok Abadi"
          className="inline-flex min-h-[30px] items-center gap-1 rounded-full border border-emerald-400/60 bg-gradient-to-b from-emerald-950/80 to-black/85 pl-2 pr-1 text-[10px] sm:text-[11px] font-black text-emerald-200 hover:brightness-110 transition-all"
        >
          <Gem className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
          <span>{(state.jadeCurrency ?? 0).toLocaleString('id-ID')}</span>
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-black">
            <Plus className="h-3 w-3 stroke-[3]" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setModal('autoHub', true)}
          className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold transition-all ${
            activeAutoCount > 0
              ? 'border-emerald-400/70 bg-emerald-950/65 text-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.22)]'
              : 'btn-murim-obsidian text-zinc-300'
          }`}
          title="Auto Hub"
        >
          <Bot className="h-3.5 w-3.5" />
          <span>AUTO {activeAutoCount}/7</span>
        </button>

        <button
          type="button"
          onClick={() => setModal('inbox', true)}
          className={`relative flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border ${
            unreadMailCount > 0
              ? 'border-rose-500/60 bg-rose-950/45 text-amber-200'
              : 'btn-murim-obsidian text-zinc-300'
          }`}
          title="Kotak Surat"
        >
          <Mail className="h-3.5 w-3.5" />
          {unreadMailCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
              {unreadMailCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleAudioChange({ muted: !state.audio.muted })}
          className="btn-murim-obsidian flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-amber-300"
          title="Mute / Unmute"
        >
          {state.audio.muted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
      </div>
    </header>
  );
};
