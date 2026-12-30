import React, { useMemo, useState } from 'react';
import { ArrowUpCircle, BookOpen, Sparkles, Star, Trash2, Wand2, X } from 'lucide-react';
import {
  HERO_MAP,
  INNER_ART_MAP,
  INNER_ART_STAT_LABELS,
  INNER_ART_TIER_LABEL,
  MAX_INNER_ART_LEVEL,
  ROLE_MAP,
  canHeroEquipInnerArt,
  findBestInnerArtForHeroPure,
  getHeroBuildProfile,
  getHeroEquippedInnerArt,
  getInnerArtComputedValues,
  getInnerArtUpgradeCost,
  groupInnerArtsPure,
} from '../../core/engine';
import type { GameState } from '../../core/types';

interface Props {
  state: GameState;
  heroId: string;
  onEquipInnerArt: (heroId: string, artUid: string) => boolean;
  onEquipBestInnerArt: (heroId: string, preferredBookId?: string) => boolean;
  onUnequipInnerArt: (heroId: string) => boolean;
  onUpgradeInnerArt: (artUid: string, payWith?: 'dust' | 'books') => boolean;
  onOpenWorkshopRelic: () => void;
}

/**
 * Hero Slot #7: Adaptive Modular Passive — Kitab Seni Dalam (Nei Gong T1-T5).
 * Automatically previews & routes Physical (P.ATK) vs Qi (M.ATK) based on the selected Hero's `damageType`!
 */
export const InnerArtSlotPanel: React.FC<Props> = ({
  state,
  heroId,
  onEquipInnerArt,
  onEquipBestInnerArt,
  onUnequipInnerArt,
  onUpgradeInnerArt,
  onOpenWorkshopRelic,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const hero = HERO_MAP[heroId];
  const preferredBookId = getHeroBuildProfile(heroId)?.bestInnerArtId;
  const bestBookCheck = useMemo(
    () => findBestInnerArtForHeroPure(state, heroId, preferredBookId),
    [heroId, preferredBookId, state],
  );
  const equipped = getHeroEquippedInnerArt(state, heroId);
  const equippedMeta = equipped ? INNER_ART_MAP[equipped.bookId] : null;
  const computed = useMemo(
    () => (equipped ? getInnerArtComputedValues(equipped, heroId) : null),
    [equipped, heroId],
  );
  const upCost = useMemo(() => (equipped ? getInnerArtUpgradeCost(equipped) : null), [equipped]);
  const tierMeta = equipped ? INNER_ART_TIER_LABEL[equipped.tier] : null;

  const compatibleBooks = useMemo(() => {
    return (state.innerArts ?? []).filter((a) => canHeroEquipInnerArt(heroId, a));
  }, [heroId, state.innerArts]);

  const compatibleStacks = useMemo(() => {
    const { stacks } = groupInnerArtsPure(compatibleBooks);
    return stacks.sort((a, b) => {
      if (a.equippedHeroId === heroId) return -1;
      if (b.equippedHeroId === heroId) return 1;
      if (b.tier !== a.tier) return b.tier - a.tier;
      if (b.star !== a.star) return b.star - a.star;
      return b.level - a.level;
    });
  }, [compatibleBooks, heroId]);

  if (!hero) return null;
  const roleDef = ROLE_MAP[hero.roleId];
  const canPayDust = Boolean(upCost && !upCost.maxed && state.gold >= upCost.gold && (state.innerArtDust ?? 0) >= upCost.dust);
  const canPayBooks = Boolean(upCost && !upCost.maxed && state.gold >= upCost.gold && (state.skillBooks ?? 0) >= upCost.skillBooks);

  return (
    <div className="rounded-2xl border border-purple-500/35 bg-black/55 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-display text-xs font-bold text-purple-200">
            <BookOpen className="h-3.5 w-3.5 text-purple-300" />
            Slot 7 · Kitab Seni Dalam
          </span>
          <span className="rounded border border-cyan-500/45 bg-cyan-950/50 px-1.5 py-0.2 text-[8.5px] font-bold text-cyan-200">
            Adaptif → {hero.damageType === 'qi' ? 'Qi (M.ATK)' : 'Fisik (P.ATK)'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {bestBookCheck.best && (
            <button
              type="button"
              disabled={bestBookCheck.alreadyBest}
              onClick={() => onEquipBestInnerArt(heroId, preferredBookId)}
              title={
                bestBookCheck.alreadyBest
                  ? 'Sudah memakai Kitab Seni Dalam terbaik di tas'
                  : `Pasang cepat 1-klik: ${INNER_ART_MAP[bestBookCheck.best.bookId]?.name ?? 'Kitab'} T${bestBookCheck.best.tier} ★${bestBookCheck.best.star}`
              }
              className={`inline-flex min-h-[26px] items-center gap-1 rounded-lg border px-2 text-[9.5px] font-bold transition-colors ${
                bestBookCheck.alreadyBest
                  ? 'border-emerald-500/45 bg-emerald-950/40 text-emerald-300 opacity-80 cursor-default'
                  : 'border-amber-400/75 bg-amber-500/20 text-amber-200 hover:bg-amber-500/35 cursor-pointer'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {bestBookCheck.alreadyBest ? '✓ Terbaik' : 'Auto-Pasang'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="btn-murim-jade inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9.5px] font-bold"
          >
            <Wand2 className="h-3 w-3" /> {equipped ? `Ganti (${compatibleBooks.length})` : `Pasang (${compatibleBooks.length})`}
          </button>
          <button
            type="button"
            onClick={onOpenWorkshopRelic}
            className="btn-murim-obsidian inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9.5px] font-bold text-purple-200"
          >
            <Sparkles className="h-3 w-3" /> Relik Tempa
          </button>
        </div>
      </div>

      {equipped && equippedMeta && computed && tierMeta ? (
        <div className={`rounded-xl border bg-black/60 p-2.5 space-y-1.5 ${tierMeta.borderCls}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="relative h-10 w-10 shrink-0 rounded-xl border border-purple-400/50 bg-[#181322] p-1">
                <img src={equippedMeta.icon} alt={equippedMeta.name} className="h-full w-full object-contain" />
                <span
                  className="absolute -bottom-1 -right-1 rounded bg-black/90 px-1 text-[8px] font-black border border-zinc-700"
                  style={{ color: tierMeta.color }}
                >
                  T{equipped.tier}
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate font-display text-xs font-bold text-[#f2ece1]">
                    {equippedMeta.name}
                  </span>
                  <span className="rounded bg-zinc-900 border border-zinc-700 px-1 py-0.2 text-[8.5px] font-bold text-amber-200">
                    Lv.{equipped.level}/{MAX_INNER_ART_LEVEL}
                  </span>
                  {equipped.star > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[9px] font-black text-amber-300">
                      <Star className="h-2.5 w-2.5 fill-amber-300" />
                      {equipped.star}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[9.5px]">
                  <span className="font-bold text-emerald-300">
                    +{computed.statValue}% {INNER_ART_STAT_LABELS[computed.statKey]}
                  </span>
                  {computed.isAdaptive && (
                    <span className="rounded border border-cyan-500/40 bg-cyan-950/40 px-1 py-0.2 text-[8px] font-bold text-cyan-200">
                      Ikuti Jalur: {computed.resolvedPathLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onUnequipInnerArt(heroId)}
              title="Lepas Kitab Seni Dalam"
              className="btn-murim-obsidian inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[9px] font-bold text-rose-200"
            >
              <Trash2 className="h-3 w-3" /> Lepas
            </button>
          </div>

          <p className="rounded-lg border border-zinc-800/90 bg-black/50 px-2 py-1 text-[10px] text-zinc-200 leading-snug">
            <strong className="text-amber-300">Pasif:</strong> {computed.resolvedDesc}
          </p>

          {upCost && !upCost.maxed && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5 text-[9.5px]">
              <span className="text-zinc-400">
                Upgrade Lv.{equipped.level + 1}: <strong className="text-amber-300">{upCost.gold.toLocaleString('id-ID')}g</strong> ·{' '}
                <strong className="text-purple-200">{upCost.dust} Debu</strong> (stok {state.innerArtDust ?? 0}) /{' '}
                <strong className="text-sky-200">{upCost.skillBooks} Kitab</strong>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canPayDust}
                  onClick={() => onUpgradeInnerArt(equipped.uid, 'dust')}
                  className="btn-murim-gold inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9.5px] font-bold disabled:opacity-40"
                >
                  <ArrowUpCircle className="h-3 w-3" /> Upgrade (Debu)
                </button>
                <button
                  type="button"
                  disabled={!canPayBooks}
                  onClick={() => onUpgradeInnerArt(equipped.uid, 'books')}
                  className="btn-murim-obsidian inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[9.5px] font-bold text-sky-200 disabled:opacity-40"
                >
                  Pakai Kitab
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-purple-500/40 bg-black/40 px-3 py-2 text-[10px] text-zinc-400">
          <span>
            Belum ada Kitab Seni Dalam terpasang untuk <strong className="text-zinc-200">{roleDef.name}</strong>. Pasang kitab untuk memicu pasif adaptif di pertarungan!
          </span>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="btn-murim-gold inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold"
          >
            <BookOpen className="h-3 w-3" /> Pilih Kitab ({compatibleBooks.length})
          </button>
        </div>
      )}

      {/* Role-Filtered Adaptive Inner Art Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerOpen(false);
          }}
        >
          <div className="murim-ornate flex max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-purple-400/60 bg-[#13101a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-purple-500/25 bg-[#191424] px-3.5 py-2.5 shrink-0">
              <div>
                <h3 className="font-display text-sm font-bold text-purple-200">
                  Pilih Kitab Seni Dalam — {hero.name} ({roleDef.name})
                </h3>
                <p className="text-[9.5px] text-zinc-400">
                  Pratinjau Adaptif otomatis mengikuti jalur{' '}
                  <strong className={hero.damageType === 'qi' ? 'text-sky-300' : 'text-orange-300'}>
                    {hero.damageType === 'qi' ? 'Qi (M.ATK)' : 'Fisik (P.ATK)'}
                  </strong>{' '}
                  milik {hero.name}.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup pemilih kitab"
                onClick={() => setPickerOpen(false)}
                className="btn-murim-obsidian flex h-8 w-8 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
              {compatibleBooks.length === 0 ? (
                <div className="rounded-xl border border-zinc-800 bg-black/50 p-4 text-center space-y-2">
                  <p className="text-xs text-zinc-300">
                    Belum ada Kitab Seni Dalam khusus Role <strong>{roleDef.name}</strong> di tas.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerOpen(false);
                      onOpenWorkshopRelic();
                    }}
                    className="btn-murim-gold inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Kelola Kitab di Relik Tempa / Paviliun Gacha
                  </button>
                </div>
              ) : (
                compatibleStacks.map((st) => {
                  const book = st.representative;
                  const def = INNER_ART_MAP[book.bookId];
                  const val = getInnerArtComputedValues(book, heroId);
                  const tMeta = INNER_ART_TIER_LABEL[book.tier];
                  const isCurrent = book.equippedHeroId === heroId;
                  const otherOwner = book.equippedHeroId && !isCurrent ? HERO_MAP[book.equippedHeroId] : null;
                  return (
                    <div
                      key={st.key}
                      className={`flex flex-col gap-2 rounded-xl border bg-black/55 p-2.5 sm:flex-row sm:items-center sm:justify-between ${
                        isCurrent ? 'border-emerald-400 bg-emerald-950/20' : tMeta.borderCls
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-display text-xs font-bold text-[#f2ece1]">{def?.name}</span>
                          {st.count > 1 && (
                            <span className="rounded bg-amber-500 px-1.5 py-0.2 text-[8.5px] font-black text-black">
                              ×{st.count.toLocaleString('id-ID')}
                            </span>
                          )}
                          <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.2 text-[8.5px] font-black" style={{ color: tMeta.color }}>
                            {tMeta.name}
                          </span>
                          <span className="text-[9px] font-bold text-amber-200">
                            Lv.{book.level} {book.star > 0 ? `★${book.star}` : ''}
                          </span>
                          {val.isAdaptive && (
                            <span className="rounded border border-cyan-500/45 bg-cyan-950/45 px-1.5 py-0.2 text-[8px] font-bold text-cyan-200">
                              Adaptif ({val.resolvedPathLabel})
                            </span>
                          )}
                          {otherOwner && (
                            <span className="rounded border border-amber-500/50 bg-amber-950/50 px-1.5 py-0.2 text-[8px] font-bold text-amber-200">
                              Dipakai {otherOwner.name}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-emerald-300">
                          +{val.statValue}% {INNER_ART_STAT_LABELS[val.statKey]}
                        </div>
                        <p className="text-[10px] text-zinc-300 leading-snug">{val.resolvedDesc}</p>
                      </div>

                      <div className="shrink-0">
                        {isCurrent ? (
                          <span className="inline-flex min-h-[30px] items-center rounded-lg border border-emerald-400/60 bg-emerald-950/50 px-2.5 text-[10px] font-bold text-emerald-200">
                            Terpasang
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (onEquipInnerArt(heroId, book.uid)) setPickerOpen(false);
                            }}
                            className="btn-murim-jade inline-flex min-h-[32px] items-center gap-1 rounded-xl px-3 text-[10px] font-bold"
                          >
                            {otherOwner ? 'Pindahkan' : 'Pasang'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
