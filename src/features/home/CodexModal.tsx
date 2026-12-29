import React, { useEffect, useMemo, useState } from 'react';
import { Award, BookOpen, CheckCheck, CheckCircle2, Lock, Sparkles, Swords, Trophy, Users, X } from 'lucide-react';
import { getActiveSmithTitle, getCodexEntries, getCodexGlobalBonus } from '../../core/engine';
import type { CodexEntryDef, GameState } from '../../core/types';

interface Props {
  state: GameState;
  onClaimEntry: (entryId: string) => boolean;
  onClaimAll: () => boolean;
  onClose: () => void;
}

function formatBonusTags(b: CodexEntryDef['bonus']): string[] {
  const out: string[] = [];
  if (b.atkPct) out.push(`+${b.atkPct}% ATK`);
  if (b.hpPct) out.push(`+${b.hpPct}% HP`);
  if (b.defPct) out.push(`+${b.defPct}% DEF`);
  if (b.critDmgPct) out.push(`+${b.critDmgPct}% CritDMG`);
  if (b.armorPenPct) out.push(`+${b.armorPenPct}% Pen`);
  if (b.finalDmgPct) out.push(`+${b.finalDmgPct}% FinalDMG`);
  return out;
}

/** Lazy-loaded Murim Codex Archive & Smith Title Progression Modal */
export const CodexModal: React.FC<Props> = ({ state, onClaimEntry, onClaimAll, onClose }) => {
  const [cat, setCat] = useState<'forge' | 'heroes' | 'conquest'>('forge');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const entries = useMemo(() => getCodexEntries(state), [state]);
  const summary = useMemo(() => getCodexGlobalBonus(state), [state]);
  const smithTitle = useMemo(() => getActiveSmithTitle(state), [state]);

  const catEntries = useMemo(
    () =>
      entries
        .filter((e) => e.category === cat)
        .sort((a, b) => {
          const score = (x: CodexEntryDef) => (x.unlocked && !x.claimed ? 3 : !x.unlocked ? 2 : 1);
          return score(b) - score(a);
        }),
    [cat, entries],
  );

  const countReady = (c: 'forge' | 'heroes' | 'conquest') =>
    entries.filter((e) => e.category === c && e.unlocked && !e.claimed).length;

  const progressPct = smithTitle.next
    ? Math.min(
        100,
        Math.round(
          ((smithTitle.points - smithTitle.current.minPoints) /
            Math.max(1, smithTitle.next.minPoints - smithTitle.current.minPoints)) *
            100,
        ),
      )
    : 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2.5 backdrop-blur-sm">
      <div className="obsidian-glass murim-ornate flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-500/50 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-amber-500/25 px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="rpg-slot flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/60 text-amber-300">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-bold text-amber-200">
                  Kitab Koleksi &amp; Gelar Empu
                </h2>
                <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${smithTitle.current.badgeCls}`}>
                  {smithTitle.current.name}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                <span>
                  Poin Koleksi: <strong className="text-amber-300">{smithTitle.points}</strong>
                  {smithTitle.next ? ` / ${smithTitle.next.minPoints} (${smithTitle.next.name})` : ' (Gelar Puncak!)'}
                </span>
                <span>·</span>
                <span>
                  Diklaim: <strong className="text-emerald-300">{summary.claimedCount}/{summary.totalEntries}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {summary.claimableCount > 0 && (
              <button
                type="button"
                onClick={() => onClaimAll()}
                className="btn-murim-jade inline-flex min-h-[34px] items-center gap-1 rounded-xl px-3 text-[11px] font-bold"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Klaim Semua ({summary.claimableCount})</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Tutup Kitab Koleksi"
              onClick={onClose}
              className="btn-murim-obsidian flex h-9 w-9 items-center justify-center rounded-xl"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Smith Title Progress & Global Bonus Strip */}
        <div className="border-b border-zinc-800 bg-black/55 px-4 py-2 space-y-1.5 shrink-0">
          <div className="flex items-center gap-2">
            <Award className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
              <div
                className="h-full bg-gradient-to-r from-amber-500 via-orange-400 to-rose-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-[10px] font-bold text-amber-200 shrink-0">{progressPct}%</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold">
            <span className="text-zinc-400 font-normal inline-flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-amber-400" /> Bonus Global 12 Hero:
            </span>
            <span className="text-rose-300">+{summary.atkPct}% ATK</span>
            <span className="text-emerald-300">+{summary.hpPct}% HP</span>
            <span className="text-sky-300">+{summary.defPct}% DEF</span>
            <span className="text-orange-300">+{summary.critDmgPct}% CritDMG</span>
            <span className="text-amber-300">+{summary.armorPenPct}% Pen</span>
            <span className="text-purple-300">+{summary.finalDmgPct}% FinalDMG</span>
          </div>
        </div>

        {/* 3 Category Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-zinc-800 bg-black/40 p-2 shrink-0">
          {(
            [
              { id: 'forge', label: 'Ensiklopedia Tempa', icon: <Swords className="h-3.5 w-3.5" /> },
              { id: 'heroes', label: 'Arsip Pendekar', icon: <Users className="h-3.5 w-3.5" /> },
              { id: 'conquest', label: 'Catatan Penaklukan', icon: <Trophy className="h-3.5 w-3.5" /> },
            ] as const
          ).map((t) => {
            const ready = countReady(t.id);
            const active = cat === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setCat(t.id)}
                className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border px-2 text-[10px] sm:text-xs font-bold transition-all ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'btn-murim-obsidian text-zinc-400'
                }`}
              >
                {t.icon}
                <span className="truncate">{t.label}</span>
                {ready > 0 && (
                  <span className="shrink-0 rounded-full bg-rose-500 px-1.5 text-[9px] font-black text-white">
                    {ready}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Entries Grid */}
        <div className="flex-1 overflow-y-auto p-3 min-h-0">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {catEntries.map((e) => {
              const tags = formatBonusTags(e.bonus);
              return (
                <div
                  key={e.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-all ${
                    e.claimed
                      ? 'border-emerald-500/35 bg-emerald-950/20 opacity-85'
                      : e.unlocked
                        ? 'border-amber-400/70 bg-amber-950/35 shadow-[0_0_12px_rgba(245,158,11,0.18)]'
                        : 'border-zinc-800/90 bg-black/50 opacity-70'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="rpg-slot flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-700 p-1">
                      <img
                        src={e.icon}
                        alt={e.title}
                        className={`h-9 w-9 ${
                          e.isPortrait ? 'rounded-full object-cover object-top' : 'object-contain'
                        } ${!e.unlocked ? 'grayscale opacity-50' : ''}`}
                      />
                    </div>
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-[11px] font-bold text-[#f2ece1]">{e.title}</div>
                      <div className="text-[9px] text-zinc-400 line-clamp-1">{e.desc}</div>
                      <div className="mt-1 flex flex-wrap gap-1 text-[8px] font-bold">
                        <span className="rounded bg-amber-950/70 border border-amber-500/35 px-1 text-amber-300">
                          +{e.points} Poin
                        </span>
                        {tags.map((tg) => (
                          <span key={tg} className="rounded bg-black/70 border border-zinc-700 px-1 text-emerald-300">
                            {tg}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {e.claimed ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                  ) : e.unlocked ? (
                    <button
                      type="button"
                      onClick={() => onClaimEntry(e.id)}
                      className="btn-murim-gold min-h-[30px] shrink-0 rounded-lg px-2.5 text-[10px] font-bold"
                    >
                      Klaim
                    </button>
                  ) : (
                    <span className="shrink-0 text-zinc-600">
                      <Lock className="h-4 w-4" />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
