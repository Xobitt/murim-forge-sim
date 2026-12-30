import React, { useEffect, useMemo } from 'react';
import { Gem, ShieldAlert, Sparkles, Star, Trash2, Users, X } from 'lucide-react';
import {
  GEM_FORMATIONS,
  GEM_META,
  ROLE_MAP,
  getGemEffectiveStats,
  getGemFuseSuccessRate,
  getGemRecommendationPure,
} from '../core/engine';
import type { GemKind, Stats } from '../core/types';

export interface GemInspectorTarget {
  kind: GemKind;
  tier: number;
  stars: number;
  sampleId: string;
  count?: number;
  source: 'bag' | 'socketed';
  socketedItemName?: string;
}

interface Props {
  target: GemInspectorTarget;
  canSocket: boolean;
  socketDisabledReason?: string;
  onSocket?: () => void;
  onUnsocket?: () => void;
  onBatchFuse?: (count: number | 'max') => void;
  onGoAscend?: () => void;
  onClose: () => void;
}

const STAT_DISPLAY_ORDER: { key: keyof Stats; label: string; suffix: string }[] = [
  { key: 'vitPct', label: 'VIT', suffix: '%' },
  { key: 'strPct', label: 'STR', suffix: '%' },
  { key: 'agiPct', label: 'AGI', suffix: '%' },
  { key: 'intPct', label: 'INT', suffix: '%' },
  { key: 'spiPct', label: 'SPI', suffix: '%' },
  { key: 'atkPct', label: 'ATK Universal (Adaptif)', suffix: '%' },
  { key: 'defPct', label: 'DEF Universal (P.DEF & M.DEF)', suffix: '%' },
  { key: 'pAtkPct', label: 'P.ATK', suffix: '%' },
  { key: 'mAtkPct', label: 'M.ATK', suffix: '%' },
  { key: 'pDefPct', label: 'P.DEF', suffix: '%' },
  { key: 'mDefPct', label: 'M.DEF', suffix: '%' },
  { key: 'hpPct', label: 'HP', suffix: '%' },
  { key: 'spd', label: 'SPD', suffix: '' },
  { key: 'crit', label: 'CRIT', suffix: '%' },
  { key: 'critDmg', label: 'Crit DMG', suffix: '%' },
  { key: 'armorPen', label: 'Penetrasi Zirah', suffix: '%' },
  { key: 'skillDmgPct', label: 'Skill DMG', suffix: '%' },
  { key: 'blockPct', label: 'Blokir', suffix: '%' },
  { key: 'healingPowerPct', label: 'Healing Power', suffix: '%' },
  { key: 'healingReceivedPct', label: 'Pemulihan Diterima', suffix: '%' },
  { key: 'effectAccPct', label: 'Akurasi Efek', suffix: '%' },
  { key: 'qiGainPct', label: 'Isi Qi', suffix: '%' },
  { key: 'acc', label: 'Akurasi', suffix: '%' },
  { key: 'hpRegenPct', label: 'Regen HP/detik', suffix: '%/d' },
];

function extractStatRows(s: Stats): { key: keyof Stats; label: string; val: number; suffix: string }[] {
  const rows: { key: keyof Stats; label: string; val: number; suffix: string }[] = [];
  for (const def of STAT_DISPLAY_ORDER) {
    const v = s[def.key];
    if (typeof v === 'number' && v > 0) {
      rows.push({ key: def.key, label: def.label, val: v, suffix: def.suffix });
    }
  }
  return rows;
}

/**
 * Full-Detail Spirit Gem Inspector Modal (v3.5.11):
 * - Zero truncated text on Desktop 1280x720 and Mobile Landscape 844x390.
 * - Shows full stat table, next Tier / Star upgrade preview, matching Stone Seal Formations,
 *   full Role & Hero recommendations, and direct Socket / Unsocket / Fuse / Ascend controls.
 */
export const GemDetailModal: React.FC<Props> = ({
  target,
  canSocket,
  socketDisabledReason,
  onSocket,
  onUnsocket,
  onBatchFuse,
  onGoAscend,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const meta = GEM_META[target.kind];
  const curStats = useMemo(
    () => getGemEffectiveStats(target.kind, target.tier, target.stars),
    [target.kind, target.stars, target.tier],
  );
  const curRows = useMemo(() => extractStatRows(curStats), [curStats]);

  // Next-step preview: for T5 < ★5 show ★ -> ★+1; for T1–T4 show next Tier (T -> T+1) AND T5 ★1 milestone
  const nextPreview = useMemo(() => {
    if (target.tier >= 5 && target.stars < 5) {
      const nextSt = getGemEffectiveStats(target.kind, 5, target.stars + 1);
      return {
        title: `Pratinjau Ascension Bintang (★${target.stars} → ★${target.stars + 1})`,
        rows: extractStatRows(nextSt),
      };
    }
    if (target.tier < 5) {
      const nextTierSt = getGemEffectiveStats(target.kind, target.tier + 1, 0);
      return {
        title: `Pratinjau Fuse Tier Berikutnya (T${target.tier} → T${target.tier + 1})`,
        rows: extractStatRows(nextTierSt),
      };
    }
    return null;
  }, [target.kind, target.stars, target.tier]);

  const relatedFormations = useMemo(
    () =>
      GEM_FORMATIONS.filter((fm) =>
        fm.recipes.some((recipe) => recipe.includes(target.kind)),
      ),
    [target.kind],
  );

  const rec = useMemo(() => getGemRecommendationPure(target.kind), [target.kind]);
  const maxFuse =
    target.source === 'bag' && target.tier < 5 && target.stars === 0
      ? Math.floor((target.count ?? 0) / 3)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-2 sm:p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detail ${meta.name}`}
        className="murim-ornate flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-emerald-400/55 bg-[#121018] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-emerald-500/25 bg-[#181421] px-4 py-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="rpg-slot flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl border-2 p-1.5"
              style={{ borderColor: meta.color, backgroundColor: meta.bg }}
            >
              <img src={meta.icon} alt={meta.name} className="h-full w-full object-contain" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="font-display text-base sm:text-lg font-black leading-tight" style={{ color: meta.color }}>
                  Batu Roh {meta.name}
                </h2>
                <span className="rounded-md border border-amber-400/60 bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-black text-amber-200">
                  Tier {target.tier}
                </span>
                {target.stars > 0 && (
                  <span className="rounded-md border border-rose-400/75 bg-rose-950/75 px-1.5 py-0.5 text-[10px] font-black text-rose-200">
                    {'★'.repeat(target.stars)} (★{target.stars})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-300">
                {target.source === 'socketed' ? (
                  <span className="rounded border border-emerald-400/50 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                    Terpasang di {target.socketedItemName ?? 'Equipment'}
                  </span>
                ) : (
                  <span>
                    Stok di Tas: <strong className="text-amber-300">×{(target.count ?? 1).toLocaleString('id-ID')}</strong>
                  </span>
                )}
                {target.tier === 5 && target.stars >= 5 && (
                  <span className="text-amber-300 font-bold">★ Bintang Puncak (MAX)</span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup detail Batu Roh"
            onClick={onClose}
            className="btn-murim-obsidian flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Full-Text Content (0 Truncation!) */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3 min-h-0">
          {/* Stat Aktif + Pratinjau Kenaikan */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-800 bg-black/55 p-3 space-y-1.5">
              <div className="font-display text-xs font-bold text-amber-200 flex items-center gap-1.5">
                <Gem className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Rincian Stat Aktif</span>
              </div>
              <div className="space-y-1">
                {curRows.map((r) => (
                  <div
                    key={r.key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1 text-xs"
                  >
                    <span className="text-zinc-300">{r.label}</span>
                    <strong style={{ color: meta.color }}>+{r.val}{r.suffix}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-sky-500/35 bg-sky-950/15 p-3 space-y-1.5">
              <div className="font-display text-xs font-bold text-sky-200 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span>{nextPreview ? nextPreview.title : 'Status Bintang Maksimum (★5)'}</span>
              </div>
              {nextPreview ? (
                <div className="space-y-1">
                  {nextPreview.rows.map((nr) => {
                    const prev = curStats[nr.key] ?? 0;
                    return (
                      <div
                        key={nr.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-sky-500/20 bg-black/55 px-2.5 py-1 text-xs"
                      >
                        <span className="text-zinc-300">{nr.label}</span>
                        <span className="font-bold">
                          <span className="text-zinc-400">+{prev}{nr.suffix}</span>
                          <span className="mx-1 text-sky-400">→</span>
                          <strong className="text-emerald-300">+{nr.val}{nr.suffix}</strong>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-zinc-300">
                  Batu Roh ini telah mencapai potensi penuh <strong>Tier 5 ★5</strong> dengan pengali bintang maksimum.
                </p>
              )}
            </div>
          </div>

          {/* Rekomendasi Role & Daftar Lengkap Karakter Hero */}
          <div className="rounded-xl border border-sky-500/35 bg-black/55 p-3 space-y-2">
            <div className="font-display text-xs font-bold text-sky-200 flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span>Rekomendasi Role &amp; Karakter Hero</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {rec.roleIds.map((rid) => {
                const rm = ROLE_MAP[rid];
                return (
                  <span
                    key={rid}
                    className="rounded-lg border px-2 py-0.5 text-[11px] font-bold"
                    style={{
                      borderColor: `${rm.color}88`,
                      backgroundColor: `${rm.color}1e`,
                      color: rm.color,
                    }}
                  >
                    {rm.name}
                  </span>
                );
              })}
            </div>
            <p className="text-xs leading-relaxed text-zinc-200">
              <span className="text-zinc-400">Hero paling cocok:</span>{' '}
              <strong className="text-amber-200">{rec.heroNames.join(', ')}</strong>
            </p>
          </div>

          {/* Daftar Formasi Segel Batu Terkait */}
          <div className="rounded-xl border border-purple-500/35 bg-black/55 p-3 space-y-2">
            <div className="font-display text-xs font-bold text-purple-200 flex items-center justify-between gap-2">
              <span>✦ Formasi Segel Batu Terkait ({relatedFormations.length} Resep)</span>
              <span className="text-[10px] font-normal text-zinc-400">Aktif di 3 Slot Socket T4–T5</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {relatedFormations.map((fm) => (
                <div
                  key={fm.id}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/85 p-2.5 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-bold">
                    <span style={{ color: fm.color }}>✦ {fm.name}</span>
                    <span className="rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-zinc-300 border border-zinc-700/80">
                      {fm.recipeLabel}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-zinc-300">{fm.effectLabel}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Action Footer */}
        <div className="border-t border-zinc-800 bg-[#181421] px-4 py-3 space-y-2 shrink-0">
          {target.source === 'socketed' ? (
            <div className="flex flex-wrap items-center gap-2">
              {onUnsocket && (
                <button
                  type="button"
                  onClick={() => {
                    onUnsocket();
                    onClose();
                  }}
                  className="btn-murim-crimson inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                >
                  <Trash2 className="h-4 w-4" /> Lepas dari Slot Socket
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="btn-murim-obsidian inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 text-xs font-bold"
              >
                Tutup
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {onSocket && (
                  <button
                    type="button"
                    disabled={!canSocket}
                    onClick={() => {
                      onSocket();
                      onClose();
                    }}
                    className="btn-murim-jade inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-35"
                  >
                    <Gem className="h-4 w-4" />
                    {canSocket ? 'Pasang ke Slot Equipment' : socketDisabledReason ?? 'Tidak Bisa Dipasang'}
                  </button>
                )}
                {target.tier === 5 && onGoAscend && (
                  <button
                    type="button"
                    onClick={() => {
                      onGoAscend();
                      onClose();
                    }}
                    className="btn-murim-crimson inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                  >
                    <Star className="h-4 w-4 fill-current" /> Ascend Batu T5
                  </button>
                )}
              </div>

              {maxFuse >= 1 && onBatchFuse && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/55 px-3 py-2">
                  <div className="text-[11px] text-zinc-300 flex items-center gap-1.5">
                    {target.tier > 1 && <ShieldAlert className="h-3.5 w-3.5 text-rose-400 shrink-0" />}
                    <span>
                      Fuse ke <strong className="text-amber-300">T{target.tier + 1}</strong> ({getGemFuseSuccessRate(target.tier)}% ·{' '}
                      <span className={target.tier === 1 ? 'text-emerald-300' : 'text-rose-300'}>
                        {target.tier === 1 ? '100% Aman' : 'Risiko Pecah'}
                      </span>)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onBatchFuse(1)}
                      className="btn-murim-gold min-h-[32px] rounded-lg px-2.5 text-[10px] font-bold"
                    >
                      Fuse 1×
                    </button>
                    <button
                      type="button"
                      disabled={maxFuse < 2}
                      onClick={() => onBatchFuse(10)}
                      className="btn-murim-obsidian min-h-[32px] rounded-lg px-2.5 text-[10px] font-bold text-amber-200 disabled:opacity-35"
                    >
                      10×
                    </button>
                    <button
                      type="button"
                      onClick={() => onBatchFuse('max')}
                      className="btn-murim-jade min-h-[32px] rounded-lg px-2.5 text-[10px] font-bold"
                    >
                      Max ({maxFuse}×)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
