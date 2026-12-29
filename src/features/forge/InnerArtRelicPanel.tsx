import React, { useMemo, useState } from 'react';
import { ArrowUpCircle, BookOpen, Coins, Flame, Sparkles, Star, Trash2 } from 'lucide-react';
import {
  HERO_MAP,
  INNER_ART_MAP,
  INNER_ART_STAT_LABELS,
  INNER_ART_TIER_LABEL,
  MAX_INNER_ART_LEVEL,
  MAX_INNER_ART_STAR,
  ROLES,
  ROLE_MAP,
  getInnerArtComputedValues,
  getInnerArtExtractionCost,
  getInnerArtSalvageYield,
  getInnerArtUpgradeCost,
} from '../../core/engine';
import type { GameState, HeroRoleId, InnerArtExtractionSummary, InnerArtInstance } from '../../core/types';

interface Props {
  state: GameState;
  onUpgradeInnerArt: (artUid: string, payWith?: 'dust' | 'books') => boolean;
  onFuseInnerArt: (targetUid: string, fodderUid: string) => boolean;
  onSalvageInnerArt: (artUid: string) => boolean;
  onExtractInnerArts: (
    count: 1 | 10,
    focusRole: HeroRoleId | 'all',
    currency: 'gold' | 'abyssCoins',
  ) => { ok: false; error: string } | { ok: true; summary: InnerArtExtractionSummary };
  onOpenGacha?: () => void;
}

/**
 * Second Relic Category inside Tempa -> Socket & Relik:
 * Kitab Seni Dalam (Nei Gong T1-T5) Collection, Level Upgrade, Duplicate Fusion (★0->★5 -> T+1), Salvage, & Extraction!
 */
export const InnerArtRelicPanel: React.FC<Props> = ({
  state,
  onUpgradeInnerArt,
  onFuseInnerArt,
  onSalvageInnerArt,
  onExtractInnerArts,
  onOpenGacha,
}) => {
  const [subTab, setSubTab] = useState<'collection' | 'extract'>('collection');
  const [roleFilter, setRoleFilter] = useState<HeroRoleId | 'all'>('all');
  const [tierFilter, setTierFilter] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);
  const [extractFocus, setExtractFocus] = useState<HeroRoleId | 'all'>('all');
  const [extractCurrency, setExtractCurrency] = useState<'gold' | 'abyssCoins'>('gold');
  const [lastExtract, setLastExtract] = useState<InnerArtExtractionSummary | null>(null);

  const books = state.innerArts ?? [];

  const filteredBooks = useMemo(() => {
    return books
      .filter((b) => {
        const def = INNER_ART_MAP[b.bookId];
        if (!def) return false;
        if (roleFilter !== 'all' && def.roleId !== roleFilter) return false;
        if (tierFilter !== 0 && b.tier !== tierFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (Boolean(a.equippedHeroId) !== Boolean(b.equippedHeroId)) return a.equippedHeroId ? -1 : 1;
        if (b.tier !== a.tier) return b.tier - a.tier;
        if (b.star !== a.star) return b.star - a.star;
        return b.level - a.level;
      });
  }, [books, roleFilter, tierFilter]);

  const findFreeDuplicate = (target: InnerArtInstance): InnerArtInstance | undefined =>
    books.find(
      (b) =>
        b.uid !== target.uid &&
        !b.equippedHeroId &&
        b.bookId === target.bookId &&
        b.tier === target.tier,
    );

  const cost1 = getInnerArtExtractionCost(1, extractCurrency);
  const cost10 = getInnerArtExtractionCost(10, extractCurrency);
  const curBalance = extractCurrency === 'gold' ? state.gold : (state.abyssCoins ?? 0);

  return (
    <div className="flex flex-1 flex-col gap-2 overflow-hidden min-h-0">
      {/* Sub-Navigation & Resource Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-500/35 bg-black/55 px-3 py-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('collection')}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-bold ${
              subTab === 'collection'
                ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                : 'border-zinc-800 bg-black/45 text-zinc-400'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Koleksi &amp; Fusi ({books.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('extract')}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-bold ${
              subTab === 'extract'
                ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                : 'border-zinc-800 bg-black/45 text-zinc-400'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Ekstraksi Kitab
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[10px]">
          <span className="text-purple-200 font-bold">
            Debu Kitab: {(state.innerArtDust ?? 0).toLocaleString('id-ID')}
          </span>
          <span className="text-sky-200 font-bold">
            Kitab Jurus: {(state.skillBooks ?? 0).toLocaleString('id-ID')}
          </span>
          <span className="text-amber-300 font-bold">
            Koin Abyss: {(state.abyssCoins ?? 0).toLocaleString('id-ID')}
          </span>
        </div>
      </div>

      {subTab === 'collection' ? (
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

          {/* Book Cards Grid */}
          <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto pr-0.5 md:grid-cols-2 lg:grid-cols-3 min-h-0 content-start">
            {filteredBooks.length === 0 ? (
              <div className="col-span-full rounded-xl border border-zinc-800 bg-black/45 p-6 text-center text-xs text-zinc-400">
                Tidak ada Kitab Seni Dalam pada filter ini. Buka tab <strong>Ekstraksi Kitab</strong> untuk menambah koleksi!
              </div>
            ) : (
              filteredBooks.map((book) => {
                const def = INNER_ART_MAP[book.bookId];
                if (!def) return null;
                const role = ROLE_MAP[def.roleId];
                const tMeta = INNER_ART_TIER_LABEL[book.tier];
                const val = getInnerArtComputedValues(book, book.equippedHeroId ?? undefined);
                const upCost = getInnerArtUpgradeCost(book);
                const dup = findFreeDuplicate(book);
                const salvage = getInnerArtSalvageYield(book);
                const owner = book.equippedHeroId ? HERO_MAP[book.equippedHeroId] : null;
                const canUpgradeDust = !upCost.maxed && state.gold >= upCost.gold && (state.innerArtDust ?? 0) >= upCost.dust;
                const canFuse = Boolean(dup && !(book.star >= MAX_INNER_ART_STAR && book.tier >= 5));

                return (
                  <div
                    key={book.uid}
                    className={`flex flex-col justify-between gap-2 rounded-xl border bg-black/60 p-2.5 ${tMeta.borderCls}`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="relative h-9 w-9 shrink-0 rounded-lg border border-purple-400/45 bg-[#171221] p-1">
                            <img src={def.icon} alt={def.name} className="h-full w-full object-contain" />
                            <span
                              className="absolute -bottom-1 -right-1 rounded bg-black px-1 text-[8px] font-black border border-zinc-700"
                              style={{ color: tMeta.color }}
                            >
                              T{book.tier}
                            </span>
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
                        {owner && (
                          <span className="shrink-0 rounded border border-emerald-500/50 bg-emerald-950/50 px-1.5 py-0.5 text-[8.5px] font-bold text-emerald-200">
                            {owner.name}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                        <span className="font-bold text-emerald-300">
                          +{val.statValue}% {INNER_ART_STAT_LABELS[val.statKey]}
                        </span>
                        {def.isAdaptive && (
                          <span className="rounded border border-cyan-500/45 bg-cyan-950/45 px-1 py-0.2 text-[8px] font-bold text-cyan-200">
                            Adaptif (Ikuti Jalur Hero)
                          </span>
                        )}
                      </div>
                      <p className="text-[9.5px] text-zinc-300 leading-snug">{val.resolvedDesc}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-zinc-800/80">
                      {!upCost.maxed && (
                        <button
                          type="button"
                          disabled={!canUpgradeDust}
                          onClick={() => onUpgradeInnerArt(book.uid, 'dust')}
                          title={`Biaya: ${upCost.gold.toLocaleString('id-ID')}g + ${upCost.dust} Debu`}
                          className="btn-murim-gold inline-flex min-h-[26px] flex-1 items-center justify-center gap-1 rounded-lg px-2 text-[9px] font-bold disabled:opacity-40"
                        >
                          <ArrowUpCircle className="h-3 w-3" /> Lv+{upCost.dust} Debu
                        </button>
                      )}
                      {canFuse && dup && (
                        <button
                          type="button"
                          onClick={() => onFuseInnerArt(book.uid, dup.uid)}
                          className="btn-murim-jade inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9px] font-bold"
                        >
                          <Flame className="h-3 w-3" /> {book.star >= MAX_INNER_ART_STAR ? `Naik T${book.tier + 1}` : `Fusi ★${book.star + 1}`}
                        </button>
                      )}
                      {!owner && (
                        <button
                          type="button"
                          onClick={() => onSalvageInnerArt(book.uid)}
                          title={`Lebur → +${salvage.dust} Debu Kitab & +${salvage.gold.toLocaleString('id-ID')}g`}
                          className="btn-murim-obsidian inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9px] font-bold text-rose-200"
                        >
                          <Trash2 className="h-3 w-3" /> +{salvage.dust}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Basic Extraction Tab (Ready for v3.6 Gacha Pavilion) */
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto rounded-2xl border border-amber-500/35 bg-black/55 p-3.5 min-h-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1 flex-1 min-w-0">
              <h3 className="font-display text-sm font-bold text-amber-200 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amber-400" /> Ekstraksi Bengkel Kitab Seni Dalam (T1–T3)
              </h3>
              <p className="text-[10.5px] text-zinc-300 leading-snug">
                Jalur farming harian &amp; bahan fusi (<strong>T1–T3</strong>, tarikan 10× menjamin <strong>T3</strong>).
                Untuk <strong>Kitab T3–T5 Mythic, Wishlist 65%, &amp; Hard Pity 50</strong>, kunjungi Paviliun Gacha!
              </p>
            </div>
            {onOpenGacha && (
              <button
                type="button"
                onClick={onOpenGacha}
                className="btn-murim-gold inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-[10px] font-bold text-black"
              >
                <Sparkles className="h-3.5 w-3.5" /> Paviliun Gacha (T3–T5)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <div className="rounded-xl border border-zinc-800 bg-black/60 p-2.5 space-y-1.5">
              <div className="text-[10px] font-bold text-zinc-300">Fokus Role Kitab</div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setExtractFocus('all')}
                  className={`rounded-lg border px-2 py-1 text-[9.5px] font-bold ${
                    extractFocus === 'all'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-zinc-800 bg-black/50 text-zinc-400'
                  }`}
                >
                  Semua 6 Role
                </button>
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setExtractFocus(r.id)}
                    className={`rounded-lg border px-2 py-1 text-[9.5px] font-bold ${
                      extractFocus === r.id
                        ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                        : 'border-zinc-800 bg-black/50 text-zinc-400'
                    }`}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-black/60 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold text-zinc-300">Mata Uang Ekstraksi</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setExtractCurrency('gold')}
                    className={`rounded-lg border px-2 py-0.5 text-[9.5px] font-bold ${
                      extractCurrency === 'gold'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-zinc-800 bg-black/50 text-zinc-400'
                    }`}
                  >
                    Gold ({state.gold.toLocaleString('id-ID')}g)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtractCurrency('abyssCoins')}
                    className={`rounded-lg border px-2 py-0.5 text-[9.5px] font-bold ${
                      extractCurrency === 'abyssCoins'
                        ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                        : 'border-zinc-800 bg-black/50 text-zinc-400'
                    }`}
                  >
                    Koin Abyss ({(state.abyssCoins ?? 0).toLocaleString('id-ID')})
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={curBalance < cost1}
                  onClick={() => {
                    const res = onExtractInnerArts(1, extractFocus, extractCurrency);
                    if (res.ok) setLastExtract(res.summary);
                  }}
                  className="btn-murim-obsidian flex min-h-[42px] flex-col items-center justify-center rounded-xl px-3 py-1.5 text-xs font-bold text-amber-200 disabled:opacity-40"
                >
                  <span>Ekstrak 1×</span>
                  <span className="inline-flex items-center gap-1 text-[9.5px] text-zinc-300">
                    <Coins className="h-3 w-3 text-amber-400" />
                    {cost1.toLocaleString('id-ID')} {extractCurrency === 'gold' ? 'g' : 'Abyss'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={curBalance < cost10}
                  onClick={() => {
                    const res = onExtractInnerArts(10, extractFocus, extractCurrency);
                    if (res.ok) setLastExtract(res.summary);
                  }}
                  className="btn-murim-gold flex min-h-[42px] flex-col items-center justify-center rounded-xl px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                >
                  <span>Ekstrak 10× (Jaminan T3+)</span>
                  <span className="text-[9.5px]">
                    {cost10.toLocaleString('id-ID')} {extractCurrency === 'gold' ? 'g' : 'Abyss'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {lastExtract && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-2.5 space-y-2">
              <div className="text-xs font-bold text-emerald-200">
                Hasil Ekstraksi Terakhir ({lastExtract.obtained.length}× Kitab):
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-5">
                {lastExtract.obtained.map((b) => {
                  const def = INNER_ART_MAP[b.bookId];
                  const tMeta = INNER_ART_TIER_LABEL[b.tier];
                  return (
                    <div key={b.uid} className={`rounded-lg border bg-black/65 p-2 text-[9.5px] ${tMeta.borderCls}`}>
                      <div className="font-bold truncate text-[#f2ece1]">{def?.name}</div>
                      <div className="flex items-center justify-between text-[8.5px] mt-0.5">
                        <span style={{ color: tMeta.color }} className="font-black">
                          {tMeta.name}
                        </span>
                        <span className="text-zinc-400">{def ? ROLE_MAP[def.roleId].name : ''}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
