import React, { useEffect } from 'react';
import { Award, Clock, Flame, Heart, Shield, Sparkles, Swords, X } from 'lucide-react';
import { HERO_MAP, QI_ELEMENT_META, QI_REACTIONS } from '../core/engine';
import type { BattleSimReport, QiReactionId } from '../core/types';
import { RoleBadge } from './EnemyPortrait';

interface Props {
  report: BattleSimReport;
  onClose: () => void;
}

/**
 * Displays deterministic `battleSim.ts` output:
 * - Victory/Defeat, Duration, Total DMG, MVP Hero, Formation
 * - Per-Hero horizontal DPS bars (with Ultimates & Qi Reactions count)
 * - Qi Reactions Breakdown (5 Murim Qi Reactions)
 * - Scrollable 0.5s Timeline of Ultimates, Qi Reactions, Binds & Wave clears
 */
export const BattleReportModal: React.FC<Props> = ({ report, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const getTankTotal = (h: BattleSimReport['heroSummaries'][number]) =>
    (h.damageTaken ?? 0) + (h.damageMitigated ?? 0) + (h.shieldProvided ?? 0);
  const maxHeroDmg = Math.max(1, ...report.heroSummaries.map((h) => h.totalDamage));
  const maxHeroHeal = Math.max(1, ...report.heroSummaries.map((h) => h.totalHeal ?? 0));
  const maxHeroTaken = Math.max(1, ...report.heroSummaries.map((h) => getTankTotal(h)));
  const reactionEntries = (Object.entries(report.reactionBreakdown) as [QiReactionId, number][]).filter(
    ([, cnt]) => cnt > 0,
  );
  const ms = report.mechanicsStats;
  const mechanicBadges: { label: string; value: string; cls: string }[] = ms
    ? [
        ms.bossUltsCast > 0 && { label: 'Ult Boss', value: `${ms.bossUltsCast}×`, cls: 'border-rose-500/50 bg-rose-950/50 text-rose-200' },
        ms.bossShieldsRaised > 0 && { label: 'Perisai Boss', value: `${ms.bossShieldsRaised}×`, cls: 'border-amber-500/50 bg-amber-950/50 text-amber-200' },
        ms.bossBuffsCast > 0 && { label: 'Buff Boss', value: `${ms.bossBuffsCast}×`, cls: 'border-orange-500/50 bg-orange-950/50 text-orange-200' },
        ms.dispelsTriggered > 0 && { label: 'Dispel', value: `${ms.dispelsTriggered}×`, cls: 'border-cyan-500/55 bg-cyan-950/50 text-cyan-200' },
        ms.shieldsShattered > 0 && { label: 'Pecah Perisai', value: `${ms.shieldsShattered}×`, cls: 'border-fuchsia-500/55 bg-fuchsia-950/50 text-fuchsia-200' },
        ms.shieldPierceHits > 0 && { label: 'Tembus Perisai', value: `${ms.shieldPierceHits}×`, cls: 'border-indigo-500/55 bg-indigo-950/50 text-indigo-200' },
        ms.qiDrainedTotal > 0 && { label: 'Curi Qi', value: `${ms.qiDrainedTotal} Qi`, cls: 'border-violet-500/55 bg-violet-950/50 text-violet-200' },
        ms.burnsDetonated > 0 && { label: 'Ledak Bara', value: `${ms.burnsDetonated}×`, cls: 'border-red-500/55 bg-red-950/50 text-red-200' },
        ms.undyingProcs > 0 && { label: 'Kebal Maut', value: `${ms.undyingProcs}×`, cls: 'border-emerald-500/55 bg-emerald-950/50 text-emerald-200' },
        ms.killResets > 0 && { label: 'Kill Reset', value: `${ms.killResets}×`, cls: 'border-yellow-500/55 bg-yellow-950/50 text-yellow-200' },
        ms.ccImmunityBlocks > 0 && { label: 'Kebal CC', value: `${ms.ccImmunityBlocks}×`, cls: 'border-sky-500/55 bg-sky-950/50 text-sky-200' },
        (ms.innerArtProcs ?? 0) > 0 && { label: 'Kitab Aktif', value: `${ms.innerArtProcs}×`, cls: 'border-amber-400/60 bg-amber-950/55 text-amber-200' },
      ].filter((x): x is { label: string; value: string; cls: string } => Boolean(x))
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
      <div className="obsidian-glass murim-ornate flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-500/50 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-500/25 px-4 py-2.5 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md border px-2 py-0.5 text-[10px] font-black uppercase ${
                  report.mode === 'boss' || report.unlimitedHp
                    ? 'border-orange-400/70 bg-orange-950/70 text-orange-200'
                    : report.victory
                      ? 'border-emerald-400/70 bg-emerald-950/70 text-emerald-200'
                      : 'border-rose-400/70 bg-rose-950/70 text-rose-200'
                }`}
              >
                {report.mode === 'boss'
                  ? 'SERANGAN BOSS'
                  : report.mode === 'arena'
                    ? report.victory
                      ? 'MENANG ARENA 6v6'
                      : 'KALAH ARENA 6v6'
                    : report.unlimitedHp
                      ? 'RAID ESTAFET'
                      : report.victory
                        ? 'VICTORY'
                        : 'DEFEAT'}
              </span>
              <h3 className="truncate font-display text-sm font-bold text-amber-200">{report.title}</h3>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-[10px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3 text-sky-300" /> {report.durationSec}d
              </span>
              <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                <Swords className="h-3 w-3" /> {report.totalDamage.toLocaleString('id-ID')} DMG
              </span>
              <span className="inline-flex items-center gap-1 text-purple-300 font-bold">
                <Sparkles className="h-3 w-3" /> {report.reactionsTriggered} Reaksi Qi
              </span>
              {report.unlimitedHp && (
                <span className="rounded border border-rose-400/60 bg-rose-950/60 px-1.5 py-0.2 text-[9px] font-bold text-rose-200">
                  Fase Murka ×{report.maxEnragePhase ?? 0} · {report.barsBroken ?? 0} Bar Pecah
                </span>
              )}
              {report.artifactName && (
                <span className="rounded border border-emerald-400/50 bg-emerald-950/50 px-1.5 py-0.2 text-[9px] font-bold text-emerald-200">
                  Pusaka: {report.artifactName} ({report.artifactTriggers ?? 0}×)
                </span>
              )}
              <span>Formasi: <strong className="text-zinc-200">{report.formationName}</strong></span>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup laporan pertarungan"
            onClick={onClose}
            className="btn-murim-obsidian flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 md:grid-cols-[1.05fr_1fr] md:overflow-hidden min-h-0">
          {/* Left: Per-Hero DPS Bars + Qi Reaction Breakdown */}
          <div className="flex flex-col gap-2.5 overflow-y-auto pr-0.5 min-h-0">
            <div className="rounded-xl border border-zinc-800 bg-black/55 p-2.5 space-y-2">
              <div className="font-display text-xs font-bold text-amber-200 flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5 text-orange-400" /> Kontribusi DPS Regu
              </div>
              <div className="space-y-2.5">
                {report.heroSummaries.map((hs) => {
                  const heroDef = HERO_MAP[hs.heroId];
                  const qiMeta = QI_ELEMENT_META[hs.qiElement];
                  const dmgPct = Math.max(4, Math.round((hs.totalDamage / maxHeroDmg) * 100));
                  const healVal = hs.totalHeal ?? 0;
                  const takenVal = getTankTotal(hs);
                  const tankTip = `Diterima (tanpa overkill): ${(hs.damageTaken ?? 0).toLocaleString('id-ID')} · Mitigasi/Blokir: ${(hs.damageMitigated ?? 0).toLocaleString('id-ID')} · Perisai Tim: ${(hs.shieldProvided ?? 0).toLocaleString('id-ID')}`;
                  const healPct = healVal > 0 ? Math.max(4, Math.round((healVal / maxHeroHeal) * 100)) : 0;
                  const takenPct = takenVal > 0 ? Math.max(4, Math.round((takenVal / maxHeroTaken) * 100)) : 0;
                  const isMvp = hs.heroId === report.mvpHeroId;
                  return (
                    <div key={hs.heroId} className="rounded-xl border border-zinc-800/80 bg-black/45 p-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {heroDef && (
                            <img
                              src={heroDef.portrait}
                              alt={hs.name}
                              className="h-8 w-8 shrink-0 rounded-lg border border-amber-400/50 object-cover object-top"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="truncate font-bold text-[#f2ece1]">{hs.name}</span>
                              {isMvp && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-400/90 px-1 py-0.2 text-[7px] font-black text-black">
                                  <Award className="h-2.5 w-2.5" /> MVP
                                </span>
                              )}
                              {!hs.survived && (
                                <span className="rounded bg-rose-950/90 border border-rose-500/60 px-1 text-[7px] font-bold text-rose-300">
                                  KO
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <RoleBadge roleId={hs.roleId} compact />
                              <span className={`rounded border px-1 text-[7px] font-bold ${qiMeta.bgCls}`}>
                                {qiMeta.name}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono font-bold text-amber-300">
                            {hs.totalDamage.toLocaleString('id-ID')} DMG
                          </div>
                          <div className="text-[8px] text-zinc-400">
                            Ult {hs.ultimatesCast}× · Reaksi {hs.reactionsTriggered}×
                          </div>
                        </div>
                      </div>

                      {/* 3 Visual Meter Bars: Damage Dealt (DPS), Healing Done, Damage Taken */}
                      <div className="space-y-1 text-[8px]">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex w-12 shrink-0 items-center gap-0.5 font-bold text-amber-300">
                            <Swords className="h-2.5 w-2.5" /> DPS
                          </span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-900">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${dmgPct}%`, background: `linear-gradient(90deg, ${qiMeta.color}, #fbbf24)` }}
                            />
                          </div>
                          <span className="w-14 shrink-0 text-right font-mono text-zinc-200">
                            {hs.totalDamage.toLocaleString('id-ID')}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex w-12 shrink-0 items-center gap-0.5 font-bold text-emerald-300">
                            <Heart className="h-2.5 w-2.5" /> Heal
                          </span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-900">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300"
                              style={{ width: `${healPct}%` }}
                            />
                          </div>
                          <span className="w-14 shrink-0 text-right font-mono text-emerald-200">
                            {healVal.toLocaleString('id-ID')}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5" title={tankTip}>
                          <span className="inline-flex w-12 shrink-0 items-center gap-0.5 font-bold text-sky-300">
                            <Shield className="h-2.5 w-2.5" /> Tank
                          </span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-900">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-400"
                              style={{ width: `${takenPct}%` }}
                            />
                          </div>
                          <span className="w-14 shrink-0 text-right font-mono text-sky-200">
                            {takenVal.toLocaleString('id-ID')}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Combat Mechanics Counter Summary (v3.5.12b) */}
            {mechanicBadges.length > 0 && (
              <div className="rounded-xl border border-cyan-500/35 bg-black/55 p-2.5 space-y-1.5">
                <div className="font-display text-xs font-bold text-cyan-200 flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-cyan-400" /> Mekanik Tempur & Counter Aktif
                  </span>
                  {report.replayEvents && report.replayEvents.length > 0 && (
                    <span className="text-[9px] font-mono font-normal text-zinc-400">
                      {report.replayEvents.length} Replay Event
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {mechanicBadges.map((b) => (
                    <span
                      key={b.label}
                      className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${b.cls}`}
                    >
                      {b.label}: {b.value}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Qi Reactions Summary */}
            <div className="rounded-xl border border-purple-500/35 bg-black/55 p-2.5 space-y-1.5">
              <div className="font-display text-xs font-bold text-purple-200 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-purple-400" /> Reaksi Aliran Qi ({report.reactionsTriggered})
              </div>
              {reactionEntries.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {reactionEntries.map(([rid, count]) => {
                    const def = QI_REACTIONS[rid];
                    return (
                      <span
                        key={rid}
                        title={`${def.elementsLabel}: ${def.desc}`}
                        className="rounded-lg border px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          borderColor: `${def.color}70`,
                          backgroundColor: `${def.color}1c`,
                          color: def.color,
                        }}
                      >
                        {def.name} ×{count}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[10px] text-zinc-500">
                  Belum ada Reaksi Qi terpicu — padukan 2 elemen Qi berbeda (misal Bara + Guntur / Embun) di dalam regu!
                </p>
              )}
            </div>
          </div>

          {/* Right: Chronological Timeline Events */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-black/55 p-2.5 min-h-0">
            <div className="mb-1.5 font-display text-xs font-bold text-sky-200 shrink-0">
              Kronologi Pertarungan (Step 0,5d)
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto pr-1 text-[10px] min-h-0">
              {report.timelineEvents.map((ev, i) => (
                <div
                  key={i}
                  className={`flex items-start gap-2 rounded-lg border px-2 py-1 ${
                    ev.kind === 'reaction'
                      ? 'border-purple-500/45 bg-purple-950/35 text-purple-100'
                      : ev.kind === 'ultimate'
                        ? 'border-amber-500/45 bg-amber-950/30 text-amber-100'
                        : ev.kind === 'boss_skill'
                          ? 'border-rose-500/50 bg-rose-950/35 text-rose-100'
                          : ev.kind === 'mechanic'
                            ? 'border-cyan-500/50 bg-cyan-950/35 text-cyan-100'
                            : ev.kind === 'bind'
                              ? 'border-sky-500/45 bg-sky-950/35 text-sky-100'
                              : ev.kind === 'result'
                                ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-100 font-bold'
                                : 'border-zinc-800/80 bg-black/50 text-zinc-300'
                  }`}
                >
                  <span className="shrink-0 font-mono text-[9px] text-zinc-400">
                    {ev.timeSec.toFixed(1)}d
                  </span>
                  <span className="leading-snug">{ev.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
