import React, { useMemo } from 'react';
import { CheckCircle2, Gem, Lock, Scale, Sparkles, Star } from 'lucide-react';
import {
  GEM_META,
  HERO_MAP,
  RARITY_META,
  SUBSTAT_GRADE_META,
  compareTwoItemsPure,
} from '../core/engine';
import type { CraftedItem } from '../core/types';

interface Props {
  leftItem: CraftedItem;
  rightItem: CraftedItem;
  leftLabel?: string;
  rightLabel?: string;
  heroId?: string | null;
  compact?: boolean;
}

/**
 * Reusable 3-Block Side-by-Side Equipment Comparison Panel (v3.6.3c):
 * 1) Pure Base Stats (+0 ★0) — instantly flags identical Q100 base stats OR highlights Q%/Tier gains
 * 2) 4 Sub-Stat Lines (B–SSS) side-by-side with Hero build priority match highlights
 * 3) Spirit Gems, Active Stone Seal & CP Summary
 */
export const GearComparePanel: React.FC<Props> = ({
  leftItem,
  rightItem,
  leftLabel = 'Saat Ini',
  rightLabel = 'Pembanding',
  heroId,
  compact = false,
}) => {
  const report = useMemo(
    () => compareTwoItemsPure(leftItem, rightItem, heroId),
    [heroId, leftItem, rightItem],
  );
  const hero = heroId ? HERO_MAP[heroId] : null;

  return (
    <div
      className={`rounded-xl border border-sky-500/35 bg-black/65 space-y-2 ${
        compact ? 'p-2 text-[9.5px]' : 'p-2.5 text-[10px]'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-zinc-800/90 pb-1.5">
        <span className="inline-flex items-center gap-1 font-display font-bold text-sky-200">
          <Scale className="h-3.5 w-3.5 text-sky-300" />
          Perbandingan Gear ({leftLabel} vs {rightLabel})
        </span>
        <div className="flex flex-wrap items-center gap-1.5 text-[9px]">
          <span className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.2 font-bold text-zinc-300">
            Q{report.qualityLeft}% →{' '}
            <strong
              className={
                report.qualityDelta > 0
                  ? 'text-emerald-300'
                  : report.qualityDelta < 0
                    ? 'text-rose-300'
                    : 'text-amber-200'
              }
            >
              Q{report.qualityRight}%
              {report.qualityDelta !== 0 ? ` (${report.qualityDelta > 0 ? '+' : ''}${report.qualityDelta}%)` : ''}
            </strong>
          </span>
          {hero && (
            <span className="rounded border border-amber-400/50 bg-amber-950/50 px-1.5 py-0.2 font-bold text-amber-200">
              Fokus: {hero.name}
            </span>
          )}
        </div>
      </div>

      {/* Block 1: Pure Base Stats (+0 ★0) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-zinc-400">
          <span>1. Stat Dasar Murni (+0 ★0 · Dari Blueprint × Rarity × Q%)</span>
          <span className="text-[8.5px] font-semibold normal-case text-zinc-500">
            T{leftItem.tier} {RARITY_META[leftItem.rarity].label} vs T{rightItem.tier}{' '}
            {RARITY_META[rightItem.rarity].label}
          </span>
        </div>

        {report.baseStatsIdentical ? (
          <div className="rounded-lg border border-sky-500/35 bg-sky-950/25 px-2.5 py-1.5 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-sky-200">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sky-300" />
              <span>
                Stat Dasar 100% IDENTIK (T{leftItem.tier} {RARITY_META[leftItem.rarity].label} Q{report.qualityLeft}%) — Pembeda utama ada di Sub-Stat &amp; Batu Roh!
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[9px] text-zinc-300">
              {report.baseStatRows.map((r) => (
                <span key={r.key} className="rounded border border-zinc-800 bg-black/60 px-1.5 py-0.2">
                  {r.label}: <strong className="text-zinc-100">{r.left.toLocaleString('id-ID')}{r.suffix}</strong>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {report.baseStatRows.map((r) => (
              <div
                key={r.key}
                className="flex items-center justify-between rounded-lg border border-zinc-800 bg-black/55 px-2 py-1 text-[9.5px]"
              >
                <span className="text-zinc-400 font-semibold">{r.label}</span>
                <span className="font-bold text-zinc-200">
                  {r.left.toLocaleString('id-ID')}{r.suffix} →{' '}
                  <strong className={r.delta > 0 ? 'text-emerald-300' : r.delta < 0 ? 'text-rose-300' : 'text-zinc-200'}>
                    {r.right.toLocaleString('id-ID')}{r.suffix}
                  </strong>
                  {r.delta !== 0 && (
                    <span className={`ml-1 text-[8.5px] ${r.delta > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      ({r.delta > 0 ? '+' : ''}{r.delta.toLocaleString('id-ID')}{r.suffix})
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Block 2: 4 Sub-Stat Lines (Side-by-Side) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-purple-300">
          <span className="inline-flex items-center gap-1">
            <Sparkles className="h-3 w-3" /> 2. Potensi Sub-Stat (B–SSS)
          </span>
          {hero && <span className="text-[8.5px] font-normal normal-case text-amber-300">★ = Prioritas {hero.name}</span>}
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {/* Left Subs */}
          <div className="rounded-lg border border-amber-500/25 bg-black/55 p-1.5 space-y-1">
            <div className="flex items-center justify-between gap-1 text-[9px] font-bold text-amber-200">
              <span className="truncate">{leftLabel} (★{leftItem.stars ?? 0} +{leftItem.enhanceLevel})</span>
              {report.leftHeroMatch && report.leftHeroMatch.compatible && (
                <span className="shrink-0 rounded border border-amber-400/50 bg-amber-950/60 px-1 py-0.2 text-[8px] text-amber-200">
                  {report.leftHeroMatch.verdictLabel}
                </span>
              )}
            </div>
            {report.leftSubs.length > 0 ? (
              <div className="space-y-0.5">
                {report.leftSubs.map((entry, idx) => (
                  <div
                    key={`${entry.sub.key}_${idx}`}
                    className={`flex items-center justify-between gap-1 rounded px-1.5 py-0.5 text-[9px] ${
                      entry.matchesHero
                        ? 'border border-amber-400/40 bg-amber-950/25 text-zinc-100'
                        : 'border border-zinc-800/80 bg-zinc-950/70 text-zinc-400'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 min-w-0">
                      <span className={`rounded border px-1 text-[7.5px] font-black ${SUBSTAT_GRADE_META[entry.grade].badgeCls}`}>
                        {entry.grade}
                      </span>
                      <span className="truncate">{entry.sub.label}</span>
                      {entry.matchesHero && <Star className="h-2.5 w-2.5 shrink-0 fill-amber-400 text-amber-400" />}
                    </span>
                    <span className="inline-flex items-center gap-0.5 shrink-0 font-bold" style={{ color: entry.gradeColor }}>
                      +{entry.sub.value}{entry.sub.suffix}
                      {entry.sub.locked && <Lock className="h-2.5 w-2.5 text-amber-300" />}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[9px] text-zinc-500">Tanpa sub-stat.</div>
            )}
          </div>

          {/* Right Subs */}
          <div className="rounded-lg border border-emerald-500/30 bg-black/55 p-1.5 space-y-1">
            <div className="flex items-center justify-between gap-1 text-[9px] font-bold text-emerald-200">
              <span className="truncate">{rightLabel} (★{rightItem.stars ?? 0} +{rightItem.enhanceLevel})</span>
              {report.rightHeroMatch && report.rightHeroMatch.compatible && (
                <span className="shrink-0 rounded border border-emerald-400/50 bg-emerald-950/60 px-1 py-0.2 text-[8px] text-emerald-200">
                  {report.rightHeroMatch.verdictLabel}
                </span>
              )}
            </div>
            {report.rightSubs.length > 0 ? (
              <div className="space-y-0.5">
                {report.rightSubs.map((entry, idx) => (
                  <div
                    key={`${entry.sub.key}_${idx}`}
                    className={`flex items-center justify-between gap-1 rounded px-1.5 py-0.5 text-[9px] ${
                      entry.matchesHero
                        ? 'border border-emerald-400/45 bg-emerald-950/25 text-zinc-100'
                        : 'border border-zinc-800/80 bg-zinc-950/70 text-zinc-400'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 min-w-0">
                      <span className={`rounded border px-1 text-[7.5px] font-black ${SUBSTAT_GRADE_META[entry.grade].badgeCls}`}>
                        {entry.grade}
                      </span>
                      <span className="truncate">{entry.sub.label}</span>
                      {entry.matchesHero && <Star className="h-2.5 w-2.5 shrink-0 fill-emerald-400 text-emerald-400" />}
                    </span>
                    <span className="inline-flex items-center gap-0.5 shrink-0 font-bold" style={{ color: entry.gradeColor }}>
                      +{entry.sub.value}{entry.sub.suffix}
                      {entry.sub.locked && <Lock className="h-2.5 w-2.5 text-amber-300" />}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[9px] text-zinc-500">Tanpa sub-stat.</div>
            )}
          </div>
        </div>
      </div>

      {/* Block 3: Spirit Gems & CP Strip */}
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 border-t border-zinc-800/80 pt-1.5 text-[9px]">
        <div className="flex flex-wrap items-center justify-between gap-1 text-zinc-300">
          <span className="inline-flex items-center gap-1">
            <Gem className="h-3 w-3 text-amber-300" />
            {(leftItem.gems?.length ?? 0) > 0 ? (
              <span className="inline-flex flex-wrap items-center gap-1">
                {leftItem.gems!.map((gm) => (
                  <span key={gm.id} className="inline-flex items-center gap-0.5 rounded bg-zinc-900 px-1 py-0.2">
                    <img src={GEM_META[gm.kind].icon} alt={gm.kind} className="h-2.5 w-2.5 object-contain" />
                    T{gm.tier}{(gm.stars ?? 0) > 0 ? `★${gm.stars}` : ''}
                  </span>
                ))}
                {report.leftSealName && <strong className="text-purple-300">· {report.leftSealName}</strong>}
              </span>
            ) : (
              <span className="text-zinc-500">Tanpa Batu</span>
            )}
          </span>
          <strong className="text-amber-300">CP {report.leftCp.toLocaleString('id-ID')}</strong>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1 text-zinc-300">
          <span className="inline-flex items-center gap-1">
            <Gem className="h-3 w-3 text-emerald-300" />
            {(rightItem.gems?.length ?? 0) > 0 ? (
              <span className="inline-flex flex-wrap items-center gap-1">
                {rightItem.gems!.map((gm) => (
                  <span key={gm.id} className="inline-flex items-center gap-0.5 rounded bg-zinc-900 px-1 py-0.2">
                    <img src={GEM_META[gm.kind].icon} alt={gm.kind} className="h-2.5 w-2.5 object-contain" />
                    T{gm.tier}{(gm.stars ?? 0) > 0 ? `★${gm.stars}` : ''}
                  </span>
                ))}
                {report.rightSealName && <strong className="text-purple-300">· {report.rightSealName}</strong>}
              </span>
            ) : (
              <span className="text-zinc-500">Tanpa Batu</span>
            )}
          </span>
          <strong className={report.cpDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
            CP {report.rightCp.toLocaleString('id-ID')} ({report.cpDelta >= 0 ? '+' : ''}
            {report.cpDelta.toLocaleString('id-ID')})
          </strong>
        </div>
      </div>
    </div>
  );
};
