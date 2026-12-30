import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpCircle, BookOpen, Flame, Info, Layers, ShieldCheck, Sparkles, Star, Trash2, Users, X } from 'lucide-react';
import {
  HEROES,
  HERO_MAP,
  INNER_ART_MAP,
  INNER_ART_STAT_LABELS,
  INNER_ART_TIER_LABEL,
  MAX_INNER_ART_LEVEL,
  MAX_INNER_ART_STAR,
  ROLES,
  ROLE_MAP,
  getBulkInnerArtSalvagePreviewPure,
  getInnerArtComputedValues,
  getInnerArtFusionGoldCost,
  getInnerArtSalvageYield,
  getInnerArtUpgradeCost,
  groupInnerArtsPure,
  isInnerArtFodderSafe,
} from '../../core/engine';
import type { GameState, HeroRoleId, InnerArtExtractionSummary, InnerArtInstance } from '../../core/types';

interface Props {
  state: GameState;
  onUpgradeInnerArt: (artUid: string, payWith?: 'dust' | 'books') => boolean;
  onFuseInnerArt: (targetUid: string, fodderUid: string) => boolean;
  onFuseInnerArtBatch: (targetUid: string, count?: number | 'max') => boolean;
  onSalvageInnerArt: (artUid: string) => boolean;
  onSalvageBulkInnerArts: (maxTier: 1 | 2 | 3) => boolean;
  onExtractInnerArts?: (
    count: 1 | 10,
    focusRole: HeroRoleId | 'all',
    currency: 'gold' | 'abyssCoins',
  ) => { ok: false; error: string } | { ok: true; summary: InnerArtExtractionSummary };
  onOpenGacha?: () => void;
}

/**
 * Second Relic Category inside Tempa -> Socket & Relik (v3.6.2 Anti-Lag + Transparent Fusion):
 * - O(N) single-pass stacking (`groupInnerArtsPure`) collapses 10,000+ identical duplicates into compact ×N cards!
 * - Zero O(N²) duplicate scans.
 * - Clicking any book opens a spacious Detail & Fusion Preview Modal explaining Lv.1–10 (+6%/lv), ★0–★5 (+14%/★),
 *   ★5 → T+1 promotion, exact safe Lv.1 ★0 fodder requirements, Hero recommendations, and 1×/Max Fusion.
 * - Safe Bulk Salvage bar clears unequipped Lv.1 ★0 T1–T3 fodder into Debu Kitab & Gold in 1 click.
 */
export const InnerArtRelicPanel: React.FC<Props> = ({
  state,
  onUpgradeInnerArt,
  onFuseInnerArt: _onFuseInnerArt,
  onFuseInnerArtBatch,
  onSalvageInnerArt,
  onSalvageBulkInnerArts,
  onExtractInnerArts: _onExtractInnerArts,
  onOpenGacha,
}) => {
  void _onFuseInnerArt;
  void _onExtractInnerArts;
  const [roleFilter, setRoleFilter] = useState<HeroRoleId | 'all'>('all');
  const [tierFilter, setTierFilter] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);
  const [inspectedUid, setInspectedUid] = useState<string | null>(null);
  const [bulkTier, setBulkTier] = useState<1 | 2 | 3>(2);

  useEffect(() => {
    if (!inspectedUid) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedUid(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectedUid]);

  const books = state.innerArts ?? [];

  // O(N) grouping + O(1) safe-fodder count lookup map!
  const { stacks, freeFodderCountByBookTier } = useMemo(() => groupInnerArtsPure(books), [books]);

  const filteredStacks = useMemo(() => {
    return stacks.filter((st) => {
      const def = INNER_ART_MAP[st.bookId];
      if (!def) return false;
      if (roleFilter !== 'all' && def.roleId !== roleFilter) return false;
      if (tierFilter !== 0 && st.tier !== tierFilter) return false;
      return true;
    });
  }, [roleFilter, stacks, tierFilter]);

  const bulkPreview = useMemo(() => getBulkInnerArtSalvagePreviewPure(books, bulkTier), [books, bulkTier]);

  const getAvailableFodderCount = (book: InnerArtInstance): number => {
    const total = freeFodderCountByBookTier.get(`${book.bookId}|${book.tier}`) ?? 0;
    return isInnerArtFodderSafe(book) ? Math.max(0, total - 1) : total;
  };

  const inspectedBook = useMemo(
    () => (inspectedUid ? books.find((b) => b.uid === inspectedUid) ?? null : null),
    [books, inspectedUid],
  );

  return (
    <div className="flex flex-1 flex-col gap-2 overflow-hidden min-h-0">
      {/* Header & Resource Strip + Bulk Salvage + Paviliun Gacha Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-500/35 bg-black/55 px-3 py-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-purple-200">
            <BookOpen className="h-3.5 w-3.5 text-purple-300" />
            Kitab Seni Dalam ({books.length.toLocaleString('id-ID')} · {stacks.length} tumpuk)
          </span>
          {onOpenGacha && (
            <button
              type="button"
              onClick={onOpenGacha}
              className="btn-murim-gold inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold text-black"
            >
              <Sparkles className="h-3 w-3" /> Paviliun Gacha (Kitab T3–T5)
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <span className="rounded border border-purple-500/40 bg-purple-950/45 px-2 py-0.5 text-purple-200 font-bold">
            Debu Kitab: {(state.innerArtDust ?? 0).toLocaleString('id-ID')}
          </span>
          <span className="rounded border border-sky-500/40 bg-sky-950/45 px-2 py-0.5 text-sky-200 font-bold">
            Kitab Jurus: {(state.skillBooks ?? 0).toLocaleString('id-ID')}
          </span>
        </div>
      </div>

      {/* Safe Bulk Salvage Strip (clears thousands of free Lv.1 ★0 T1–T3 Gacha duplicates in 1 click) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/55 px-3 py-1.5 text-[10px] shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-bold text-zinc-200">
            <Layers className="h-3.5 w-3.5 text-amber-300" />
            Lebur Massal Aman (Hanya bebas Lv.1 ★0 · T4–T5 &amp; terpasang aman):
          </span>
          <select
            aria-label="Batas Tier Lebur Massal Kitab"
            value={bulkTier}
            onChange={(e) => setBulkTier(Number(e.target.value) as 1 | 2 | 3)}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] font-bold text-amber-200 outline-none"
          >
            <option value={1}>Maks T1 Dasar</option>
            <option value={2}>Maks T1–T2 Sekte</option>
            <option value={3}>Maks T1–T3 Agung</option>
          </select>
        </div>

        <button
          type="button"
          disabled={bulkPreview.count === 0}
          onClick={() => onSalvageBulkInnerArts(bulkTier)}
          className="btn-murim-obsidian inline-flex min-h-[28px] items-center gap-1.5 rounded-lg border border-rose-500/50 px-2.5 text-[10px] font-bold text-rose-200 disabled:opacity-40"
        >
          <Trash2 className="h-3 w-3" />
          {bulkPreview.count > 0
            ? `Lebur ${bulkPreview.count.toLocaleString('id-ID')} Kitab → +${bulkPreview.dust.toLocaleString('id-ID')} Debu & +${bulkPreview.gold.toLocaleString('id-ID')}g`
            : `0 Kitab T1–T${bulkTier} Lv.1 ★0`}
        </button>
      </div>

      {/* Collection & Stacked Fusion Grid */}
      <div className="flex flex-1 flex-col gap-2 overflow-hidden rounded-2xl border border-purple-500/30 bg-black/50 p-2.5 min-h-0">
        {/* Role & Tier Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className={`rounded-lg border px-2 py-1 text-[9.5px] font-bold ${
                roleFilter === 'all'
                  ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                  : 'border-zinc-800 bg-black/50 text-zinc-400'
              }`}
            >
              Semua Role
            </button>
            {ROLES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRoleFilter(r.id)}
                className={`rounded-lg border px-2 py-1 text-[9.5px] font-bold ${
                  roleFilter === r.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : 'border-zinc-800 bg-black/50 text-zinc-400'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {([0, 1, 2, 3, 4, 5] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTierFilter(t)}
                className={`rounded-lg border px-2 py-1 text-[9.5px] font-bold ${
                  tierFilter === t
                    ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                    : 'border-zinc-800 bg-black/50 text-zinc-400'
                }`}
              >
                {t === 0 ? 'Semua T' : `T${t}`}
              </button>
            ))}
          </div>
        </div>

        {/* Stacked Book Cards Grid (<= ~90 cards even with 10,000+ books!) */}
        <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto pr-0.5 md:grid-cols-2 lg:grid-cols-3 min-h-0 content-start">
          {filteredStacks.length === 0 ? (
            <div className="col-span-full rounded-xl border border-zinc-800 bg-black/45 p-6 text-center text-xs text-zinc-400">
              Tidak ada Kitab Seni Dalam pada filter ini. Kunjungi <strong>Paviliun Gacha</strong> (Banner Pustaka Seni Dalam) atau <strong>Raid Harian Perpustakaan Kitab Purba</strong>!
            </div>
          ) : (
            filteredStacks.map((st) => {
              const book = st.representative;
              const def = INNER_ART_MAP[book.bookId];
              if (!def) return null;
              const role = ROLE_MAP[def.roleId];
              const tMeta = INNER_ART_TIER_LABEL[book.tier];
              const val = getInnerArtComputedValues(book, book.equippedHeroId ?? undefined);
              const upCost = getInnerArtUpgradeCost(book);
              const fodderCount = getAvailableFodderCount(book);
              const fuseCost = getInnerArtFusionGoldCost(book.tier, book.star);
              const owner = book.equippedHeroId ? HERO_MAP[book.equippedHeroId] : null;
              const isMaxAscended = book.star >= MAX_INNER_ART_STAR && book.tier >= 5;
              const canUpgradeDust = !upCost.maxed && state.gold >= upCost.gold && (state.innerArtDust ?? 0) >= upCost.dust;
              const canFuse = !isMaxAscended && fodderCount >= 1 && state.gold >= fuseCost;

              return (
                <div
                  key={st.key}
                  onClick={() => setInspectedUid(book.uid)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setInspectedUid(book.uid)}
                  className={`flex flex-col justify-between gap-2 rounded-xl border bg-black/60 p-2.5 text-left transition-colors hover:bg-purple-950/20 cursor-pointer ${tMeta.borderCls}`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="relative h-10 w-10 shrink-0 rounded-lg border border-purple-400/45 bg-[#171221] p-1">
                          <img src={def.icon} alt={def.name} className="h-full w-full object-contain" />
                          <span
                            className="absolute -bottom-1 -right-1 rounded bg-black px-1 text-[8px] font-black border border-zinc-700"
                            style={{ color: tMeta.color }}
                          >
                            T{book.tier}
                          </span>
                          {st.count > 1 && (
                            <span className="absolute -top-1.5 -left-1.5 rounded bg-amber-500 px-1 text-[8px] font-black text-black shadow">
                              ×{st.count.toLocaleString('id-ID')}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-display text-xs font-bold text-[#f2ece1]">{def.name}</div>
                          <div className="flex flex-wrap items-center gap-1 text-[8.5px]">
                            <span
                              className="rounded border px-1 py-0.2 font-bold"
                              style={{ borderColor: `${role.color}66`, color: role.color, backgroundColor: `${role.color}18` }}
                            >
                              {role.name}
                            </span>
                            <span className="font-bold text-amber-200">
                              Lv.{book.level}/{MAX_INNER_ART_LEVEL}
                            </span>
                            {book.star > 0 && (
                              <span className="inline-flex items-center gap-0.5 font-black text-amber-300">
                                <Star className="h-2.5 w-2.5 fill-amber-300" />
                                {book.star}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        {owner ? (
                          <span className="rounded border border-emerald-500/50 bg-emerald-950/50 px-1.5 py-0.5 text-[8.5px] font-bold text-emerald-200">
                            {owner.name}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-[8.5px] text-purple-300 font-semibold">
                            <Info className="h-2.5 w-2.5" /> Detail
                          </span>
                        )}
                        {!isMaxAscended && fodderCount > 0 && (
                          <span className="rounded bg-emerald-950/70 border border-emerald-500/40 px-1 text-[8px] font-bold text-emerald-300">
                            Tumbal: {fodderCount}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                      <span className="font-bold text-emerald-300">
                        +{val.statValue}% {INNER_ART_STAT_LABELS[val.statKey]}
                      </span>
                      {def.isAdaptive && (
                        <span className="rounded border border-cyan-500/45 bg-cyan-950/45 px-1 py-0.2 text-[8px] font-bold text-cyan-200">
                          Adaptif (Fisik/Qi)
                        </span>
                      )}
                    </div>
                    <p className="line-clamp-2 text-[9.5px] text-zinc-300 leading-snug">{val.resolvedDesc}</p>
                  </div>

                  <div
                    className="flex flex-wrap items-center gap-1 pt-1 border-t border-zinc-800/80"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!upCost.maxed && (
                      <button
                        type="button"
                        disabled={!canUpgradeDust}
                        onClick={() => onUpgradeInnerArt(book.uid, 'dust')}
                        title={`Upgrade Lv.${book.level + 1}: ${upCost.gold.toLocaleString('id-ID')}g + ${upCost.dust} Debu Kitab`}
                        className="btn-murim-gold inline-flex min-h-[26px] flex-1 items-center justify-center gap-1 rounded-lg px-2 text-[9px] font-bold disabled:opacity-40"
                      >
                        <ArrowUpCircle className="h-3 w-3" /> Lv+{upCost.dust} Debu
                      </button>
                    )}
                    {!isMaxAscended && (
                      <button
                        type="button"
                        onClick={() => setInspectedUid(book.uid)}
                        title={`Buka pratinjau Fusi (Butuh 1× duplikat Lv.1 ★0 T${book.tier} + ${fuseCost.toLocaleString('id-ID')}g · Tumbal tersedia: ${fodderCount})`}
                        className={`inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9px] font-bold ${
                          canFuse ? 'btn-murim-jade' : 'btn-murim-obsidian text-zinc-300'
                        }`}
                      >
                        <Flame className="h-3 w-3" />
                        {book.star >= MAX_INNER_ART_STAR ? `Naik T${book.tier + 1}` : `Fusi ★${book.star + 1}`}
                      </button>
                    )}
                    {!owner && (
                      <button
                        type="button"
                        onClick={() => onSalvageInnerArt(book.uid)}
                        title={`Lebur 1× → +${getInnerArtSalvageYield(book).dust} Debu Kitab & +${getInnerArtSalvageYield(book).gold.toLocaleString('id-ID')}g`}
                        className="btn-murim-obsidian inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9px] font-bold text-rose-200"
                      >
                        <Trash2 className="h-3 w-3" /> +{getInnerArtSalvageYield(book).dust}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Transparent Detail, Rules & Fusion Preview Modal */}
      {inspectedBook && (() => {
        const def = INNER_ART_MAP[inspectedBook.bookId];
        if (!def) return null;
        const role = ROLE_MAP[def.roleId];
        const tMeta = INNER_ART_TIER_LABEL[inspectedBook.tier];
        const curVal = getInnerArtComputedValues(inspectedBook, inspectedBook.equippedHeroId ?? undefined);
        const upCost = getInnerArtUpgradeCost(inspectedBook);
        const owner = inspectedBook.equippedHeroId ? HERO_MAP[inspectedBook.equippedHeroId] : null;
        const fodderCount = getAvailableFodderCount(inspectedBook);
        const fuseCost = getInnerArtFusionGoldCost(inspectedBook.tier, inspectedBook.star);
        const isMaxAscended = inspectedBook.star >= MAX_INNER_ART_STAR && inspectedBook.tier >= 5;
        const willPromoteTier = inspectedBook.star >= MAX_INNER_ART_STAR && inspectedBook.tier < 5;
        const nextFuseArt: InnerArtInstance | null = isMaxAscended
          ? null
          : willPromoteTier
            ? { ...inspectedBook, tier: (inspectedBook.tier + 1) as 1 | 2 | 3 | 4 | 5, star: 0 }
            : { ...inspectedBook, star: inspectedBook.star + 1 };
        const nextFuseVal = nextFuseArt
          ? getInnerArtComputedValues(nextFuseArt, inspectedBook.equippedHeroId ?? undefined)
          : null;
        const nextLvVal = !upCost.maxed
          ? getInnerArtComputedValues(
              { ...inspectedBook, level: inspectedBook.level + 1 },
              inspectedBook.equippedHeroId ?? undefined,
            )
          : null;
        const roleHeroes = HEROES.filter((h) => h.roleId === def.roleId);
        const canUpgradeDust = !upCost.maxed && state.gold >= upCost.gold && (state.innerArtDust ?? 0) >= upCost.dust;
        const canUpgradeBooks = !upCost.maxed && state.gold >= upCost.gold && (state.skillBooks ?? 0) >= upCost.skillBooks;
        const canFuseNow = !isMaxAscended && fodderCount >= 1 && state.gold >= fuseCost;
        const salvage = getInnerArtSalvageYield(inspectedBook);

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-2 sm:p-3"
            onClick={(e) => {
              if (e.target === e.currentTarget) setInspectedUid(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Detail ${def.name}`}
              className="murim-ornate flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-purple-400/60 bg-[#13101b] shadow-2xl"
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3 border-b border-purple-500/25 bg-[#191426] px-4 py-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`relative h-14 w-14 shrink-0 rounded-2xl border-2 bg-[#140f1e] p-1.5 ${tMeta.borderCls}`}>
                    <img src={def.icon} alt={def.name} className="h-full w-full object-contain" />
                    <span
                      className="absolute -bottom-1 -right-1 rounded bg-black px-1.5 text-[9px] font-black border border-zinc-700"
                      style={{ color: tMeta.color }}
                    >
                      T{inspectedBook.tier}
                    </span>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="font-display text-base font-black text-[#f2ece1] leading-tight">{def.name}</h2>
                      <span
                        className="rounded border px-1.5 py-0.2 text-[9px] font-bold"
                        style={{ borderColor: `${role.color}88`, color: role.color, backgroundColor: `${role.color}1a` }}
                      >
                        Khusus {role.name}
                      </span>
                      <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 text-[9px] font-black" style={{ color: tMeta.color }}>
                        {tMeta.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      <span className="font-bold text-amber-200">
                        Lv.{inspectedBook.level}/{MAX_INNER_ART_LEVEL}
                      </span>
                      <span className="inline-flex items-center gap-0.5 font-black text-amber-300">
                        {'★'.repeat(inspectedBook.star) || '★0'} ({inspectedBook.star}/{MAX_INNER_ART_STAR})
                      </span>
                      {owner && (
                        <span className="rounded border border-emerald-500/50 bg-emerald-950/50 px-1.5 py-0.2 text-[9px] font-bold text-emerald-200">
                          Terpasang: {owner.name}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Tutup detail kitab"
                  onClick={() => setInspectedUid(null)}
                  className="btn-murim-obsidian flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs min-h-0">
                {/* Active Stat & Passive */}
                <div className="rounded-xl border border-purple-500/35 bg-black/55 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-300 text-sm">
                      +{curVal.statValue}% {INNER_ART_STAT_LABELS[curVal.statKey]}
                    </span>
                    <span className="rounded border border-cyan-500/45 bg-cyan-950/50 px-2 py-0.5 text-[9.5px] font-bold text-cyan-200">
                      100% Adaptif · Ikuti Jalur Fisik / Qi Hero
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-200 leading-relaxed">
                    <strong className="text-amber-300">Efek Pasif Tempur:</strong> {curVal.resolvedDesc}
                  </p>
                </div>

                {/* Transparent Fusion & Promotion Section */}
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/15 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5">
                      <Flame className="h-3.5 w-3.5 text-emerald-300" />
                      {isMaxAscended
                        ? 'Puncak Maksimal Tercapai (T5 ★5)'
                        : willPromoteTier
                          ? `Promosi Tier: T${inspectedBook.tier} ★5 → T${inspectedBook.tier + 1} ★0`
                          : `Fusi Bintang: T${inspectedBook.tier} ★${inspectedBook.star} → ★${inspectedBook.star + 1}`}
                    </h3>
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-black/60 px-2 py-0.5 text-[9.5px] font-bold text-emerald-200">
                      <ShieldCheck className="h-3 w-3" />
                      Tumbal Aman (Lv.1 ★0): {fodderCount.toLocaleString('id-ID')}
                    </span>
                  </div>

                  {!isMaxAscended && nextFuseVal && (
                    <>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[10.5px]">
                        <div className="rounded-lg border border-zinc-800 bg-black/55 p-2 space-y-1">
                          <div className="font-bold text-zinc-400">Syarat Bahan (Per 1× Fusi):</div>
                          <div className="text-zinc-200">
                            • <strong className={fodderCount >= 1 ? 'text-emerald-300' : 'text-rose-400'}>1×</strong> Duplikat bebas <strong>{def.name} T{inspectedBook.tier}</strong> (wajib <strong>Lv.1 ★0</strong>)
                          </div>
                          <div className="text-zinc-200">
                            • <strong className={state.gold >= fuseCost ? 'text-amber-300' : 'text-rose-400'}>{fuseCost.toLocaleString('id-ID')}g</strong> Gold
                          </div>
                          <div className="text-[9.5px] text-zinc-400">
                            Kitab yang sedang dipakai atau sudah Lv.2+/★1+ dilindungi &amp; tidak akan pernah terpakai sebagai tumbal.
                          </div>
                        </div>

                        <div className="rounded-lg border border-emerald-500/35 bg-black/55 p-2 space-y-1">
                          <div className="font-bold text-emerald-300">Pratinjau Hasil Berikutnya:</div>
                          <div className="text-zinc-100">
                            Stat Dasar: <strong>+{curVal.statValue}%</strong> →{' '}
                            <strong className="text-emerald-300">+{nextFuseVal.statValue}%</strong>
                          </div>
                          <div className="text-zinc-100">
                            Nilai Pasif: <strong>{curVal.passiveValue}</strong> →{' '}
                            <strong className="text-amber-300">{nextFuseVal.passiveValue}</strong>
                          </div>
                          {willPromoteTier && (
                            <div className="text-[9.5px] font-semibold text-amber-200">
                              Promosi ke T{inspectedBook.tier + 1}: Star reset ke ★0, Level (Lv.{inspectedBook.level}) tetap utuh!
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={!canFuseNow}
                          onClick={() => onFuseInnerArtBatch(inspectedBook.uid, 1)}
                          className="btn-murim-jade inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-40"
                        >
                          <Flame className="h-3.5 w-3.5" />
                          {willPromoteTier ? `Promosi ke T${inspectedBook.tier + 1} (1×)` : `Fusi 1× (★${inspectedBook.star + 1})`}
                        </button>
                        <button
                          type="button"
                          disabled={!canFuseNow}
                          onClick={() => onFuseInnerArtBatch(inspectedBook.uid, 'max')}
                          className="btn-murim-gold inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-40"
                        >
                          <Sparkles className="h-3.5 w-3.5" /> Fusi Max
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Level Upgrade Section */}
                {!upCost.maxed && nextLvVal && (
                  <div className="rounded-xl border border-amber-500/35 bg-black/55 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold text-amber-200">
                        Upgrade Level (Lv.{inspectedBook.level} → Lv.{inspectedBook.level + 1} · +6% skala/Lv)
                      </span>
                      <span className="text-[10px] text-emerald-300 font-bold">
                        +{curVal.statValue}% → +{nextLvVal.statValue}% · Pasif {curVal.passiveValue} → {nextLvVal.passiveValue}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-300">
                      <span>
                        Biaya: <strong className="text-amber-300">{upCost.gold.toLocaleString('id-ID')}g</strong> +{' '}
                        <strong className="text-purple-200">{upCost.dust} Debu Kitab</strong> (stok {(state.innerArtDust ?? 0).toLocaleString('id-ID')}) atau{' '}
                        <strong className="text-sky-200">{upCost.skillBooks} Kitab Jurus</strong> (stok {(state.skillBooks ?? 0).toLocaleString('id-ID')})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={!canUpgradeDust}
                        onClick={() => onUpgradeInnerArt(inspectedBook.uid, 'dust')}
                        className="btn-murim-gold inline-flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-xl px-3 text-[11px] font-bold disabled:opacity-40"
                      >
                        <ArrowUpCircle className="h-3.5 w-3.5" /> Upgrade pakai Debu ({upCost.dust})
                      </button>
                      <button
                        type="button"
                        disabled={!canUpgradeBooks}
                        onClick={() => onUpgradeInnerArt(inspectedBook.uid, 'books')}
                        className="btn-murim-obsidian inline-flex min-h-[32px] items-center justify-center gap-1 rounded-xl px-3 text-[11px] font-bold text-sky-200 disabled:opacity-40"
                      >
                        Pakai Kitab Jurus ({upCost.skillBooks})
                      </button>
                    </div>
                  </div>
                )}

                {/* Rules & Compatible Heroes */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[10px]">
                  <div className="rounded-xl border border-zinc-800 bg-black/50 p-2.5 space-y-1">
                    <div className="font-bold text-purple-200 inline-flex items-center gap-1">
                      <Info className="h-3 w-3" /> Aturan Pertumbuhan Kitab
                    </div>
                    <ul className="space-y-0.5 text-zinc-300 list-disc pl-4">
                      <li><strong>Level (Lv.1–10):</strong> +6% stat &amp; pasif per level via Debu / Kitab Jurus.</li>
                      <li><strong>Bintang (★0–★5):</strong> +14% stat &amp; pasif per bintang via 1 duplikat Lv.1 ★0.</li>
                      <li><strong>Promosi Tier (★5 → T+1):</strong> 1 duplikat lagi menaikkan Tier (T1→T5 = ×2,50!), ★ reset ke 0 &amp; Level tetap utuh.</li>
                    </ul>
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-black/50 p-2.5 space-y-1.5">
                    <div className="font-bold text-amber-200 inline-flex items-center gap-1">
                      <Users className="h-3 w-3" /> Pendekar Cocok ({role.name})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {roleHeroes.map((h) => (
                        <span
                          key={h.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950/90 px-2 py-1 text-[10px] font-bold text-zinc-100"
                        >
                          <img src={h.portrait} alt={h.name} className="h-4 w-4 rounded object-cover object-top" />
                          <span>{h.name}</span>
                          <span className={h.damageType === 'qi' ? 'text-sky-300' : 'text-orange-300'}>
                            ({h.damageType === 'qi' ? 'Qi' : 'Fisik'})
                          </span>
                        </span>
                      ))}
                    </div>
                    {!owner && (
                      <button
                        type="button"
                        onClick={() => {
                          onSalvageInnerArt(inspectedBook.uid);
                          setInspectedUid(null);
                        }}
                        className="btn-murim-obsidian mt-1 inline-flex min-h-[28px] w-full items-center justify-center gap-1 rounded-lg text-[10px] font-bold text-rose-200"
                      >
                        <Trash2 className="h-3 w-3" /> Lebur 1× Kitab ini (+{salvage.dust} Debu · +{salvage.gold.toLocaleString('id-ID')}g)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
