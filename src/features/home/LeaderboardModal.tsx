import React, { useState } from 'react';
import { Crown, Pencil, Trophy, X } from 'lucide-react';
import { services } from '../../services';
import type { GameState, LeaderboardEntry } from '../../core/types';

interface Props {
  state: GameState;
  playerTeamCp: number;
  onRenameWorkshop: (name: string) => void;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<Props> = ({ state, playerTeamCp, onRenameWorkshop, onClose }) => {
  const [nameDraft, setNameDraft] = useState(state.workshopName);
  const rankings: LeaderboardEntry[] = services.leaderboard.getTopRankings(state, playerTeamCp);
  const me = rankings.find((r) => r.isPlayer);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim().slice(0, 28);
    if (cleaned) onRenameWorkshop(cleaned);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="obsidian-glass flex max-h-[88dvh] w-full max-w-xl flex-col rounded-2xl border border-amber-500/40 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-amber-500/25 px-4 py-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="font-display text-base font-bold text-amber-200">Papan Peringkat Murim (Top 50)</h2>
              <p className="text-[10px] text-zinc-400">
                Posisi Anda: <strong className="text-emerald-300">#{me?.rank ?? 50}</strong> ·{' '}
                {services.leaderboard.getRankBonusLabel(me?.rank ?? 50)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Rename Workshop form */}
        <form onSubmit={handleSaveName} className="flex items-center gap-2 border-b border-zinc-800 bg-black/40 px-4 py-2.5">
          <Pencil className="h-4 w-4 text-amber-400 shrink-0" />
          <input
            type="text"
            value={nameDraft}
            maxLength={28}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="Nama Bengkel Anda..."
            className="flex-1 min-h-[38px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-100 outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            className="min-h-[38px] rounded-lg bg-amber-500 px-3 text-xs font-bold text-black hover:bg-amber-400"
          >
            Simpan
          </button>
        </form>

        {/* Rankings list */}
        <div className="flex-1 space-y-1 overflow-y-auto p-3 min-h-0">
          {rankings.map((r) => (
            <div
              key={`${r.rank}_${r.name}`}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                r.isPlayer
                  ? 'border-emerald-400/80 bg-emerald-950/35 ring-1 ring-emerald-400/40'
                  : r.rank <= 3
                    ? 'border-amber-500/35 bg-amber-950/20'
                    : 'border-zinc-800/80 bg-black/35'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-8 shrink-0 text-center font-display font-bold ${
                    r.rank === 1
                      ? 'text-amber-300'
                      : r.rank === 2
                        ? 'text-slate-200'
                        : r.rank === 3
                          ? 'text-orange-300'
                          : 'text-zinc-400'
                  }`}
                >
                  {r.rank === 1 ? <Crown className="inline h-4 w-4" /> : `#${r.rank}`}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-bold text-[#f2ece1]">{r.name}</span>
                    {r.isPlayer && (
                      <span className="rounded bg-emerald-600/80 px-1 py-0.2 text-[9px] font-bold text-black">
                        ANDA
                      </span>
                    )}
                    {r.title && (
                      <span className="hidden rounded bg-zinc-800 px-1.5 py-0.2 text-[9px] text-amber-300 sm:inline">
                        {r.title}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {r.sect} · CP Regu {r.power.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>
              <div className="shrink-0 text-right font-display font-bold text-amber-300">
                {r.score.toLocaleString('id-ID')}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
