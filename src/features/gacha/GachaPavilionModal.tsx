import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  FastForward,
  Gem,
  Info,
  ShoppingBag,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useGame } from '../../core/GameContext';
import {
  GACHA_BANNERS,
  GACHA_BANNER_MAP,
  GACHA_BATCH_COUNTS,
  GACHA_NO_RATEUP_JADE_COST,
  GEM_KINDS,
  GEM_META,
  HEROES,
  HERO_MAP,
  INNER_ARTS,
  INNER_ART_MAP,
  ROLE_MAP,
  STAR_DUST_SHOP_COUNTER_MAX_BATCH,
  STAR_DUST_SHOP_INSTANCE_MAX_BATCH,
  STAR_DUST_SHOP_ITEMS,
  createDefaultGachaState,
  getEffectiveSsrRatePct,
  getGachaPullCostPure,
} from '../../core/engine';
import type { GachaBannerId, GachaBatchResult, GachaPullCount, GemKind } from '../../core/types';
import { QuantityActionControl } from '../../components/QuantityActionControl';

interface Props {
  onClose: () => void;
}

type PavilionTab = 'summon' | 'shop' | 'history' | 'rules';

export const GachaPavilionModal: React.FC<Props> = ({ onClose }) => {
  const g = useGame();
  const { state } = g;

  const gacha = state.gacha ?? createDefaultGachaState();
  const [activeTab, setActiveTab] = useState<PavilionTab>('summon');
  const [bannerId, setBannerId] = useState<GachaBannerId>('hero');
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [lastBatch, setLastBatch] = useState<GachaBatchResult | null>(null);
  const [revealing, setRevealing] = useState<boolean>(false);

  // Toko Pity choice states (independent dropdowns for T4 vs T5 Kitab)
  const [shopHeroChoice, setShopHeroChoice] = useState<string>('kael');
  const [shopBookT4Choice, setShopBookT4Choice] = useState<string>(INNER_ARTS[0]?.id ?? 'ia_tank_aegis');
  const [shopBookT5Choice, setShopBookT5Choice] = useState<string>(INNER_ARTS[0]?.id ?? 'ia_tank_aegis');
  const [shopGemChoice, setShopGemChoice] = useState<GemKind>('ruby');

  const banner = GACHA_BANNER_MAP[bannerId];
  const progress = gacha.banners[bannerId] ?? createDefaultGachaState().banners[bannerId];
  const effectiveSsrRate = getEffectiveSsrRatePct(bannerId, progress.pity);
  const isSoftPityActive = progress.pity + 1 >= banner.softPityAt;
  const pullCosts = useMemo(
    () =>
      Object.fromEntries(
        GACHA_BATCH_COUNTS.map((cnt) => [cnt, getGachaPullCostPure(state, bannerId, cnt)]),
      ) as Record<GachaPullCount, ReturnType<typeof getGachaPullCostPure>>,
    [bannerId, state],
  );

  const groupedBatchResults = useMemo(() => {
    if (!lastBatch || lastBatch.count <= 10) return null;
    const rank: Record<'ssr' | 'sr' | 'common', number> = { ssr: 3, sr: 2, common: 1 };
    const map = new Map<
      string,
      {
        key: string;
        grade: 'ssr' | 'sr' | 'common';
        badgeLabel: string;
        name: string;
        subLabel: string;
        icon: string;
        totalQty: number;
        hits: number;
        isWishlistHit: boolean;
        isPityHit: boolean;
        isNewHero: boolean;
      }
    >();
    for (const r of lastBatch.results) {
      const k = `${r.kind}:${r.refId}:${r.tier ?? 0}:${r.grade}`;
      const ex = map.get(k);
      if (ex) {
        ex.totalQty += r.qty;
        ex.hits += 1;
        ex.isWishlistHit = ex.isWishlistHit || Boolean(r.isWishlistHit);
        ex.isPityHit = ex.isPityHit || Boolean(r.isPityHit);
        ex.isNewHero = ex.isNewHero || Boolean(r.isNewHero);
      } else {
        map.set(k, {
          key: k,
          grade: r.grade,
          badgeLabel: r.badgeLabel,
          name: r.name,
          subLabel: r.subLabel,
          icon: r.icon,
          totalQty: r.qty,
          hits: 1,
          isWishlistHit: Boolean(r.isWishlistHit),
          isPityHit: Boolean(r.isPityHit),
          isNewHero: Boolean(r.isNewHero),
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => rank[b.grade] - rank[a.grade] || b.hits - a.hits || a.name.localeCompare(b.name),
    );
  }, [lastBatch]);

  const executePull = (count: GachaPullCount) => {
    const res = g.handlePullGacha(bannerId, count);
    if (!res.ok) return;
    if (gacha.skipAnimation) {
      setRevealing(false);
      setLastBatch(res.batch);
      return;
    }
    setRevealing(true);
    setLastBatch(res.batch);
    window.setTimeout(() => setRevealing(false), 180);
  };

  const toggleWishlistId = (id: string) => {
    if (bannerId === 'relic') return;
    const cur = progress.wishlist ?? [];
    if (cur.includes(id)) {
      g.handleSetGachaWishlist(
        bannerId,
        cur.filter((x) => x !== id),
      );
      return;
    }
    if (cur.length >= banner.wishlistMax) {
      g.pushToast(`Maksimal ${banner.wishlistMax} Wishlist — lepas 1 pilihan dulu.`, 'amber');
      return;
    }
    g.handleSetGachaWishlist(bannerId, [...cur, id]);
  };

  const pityPct = Math.min(100, Math.round((progress.pity / Math.max(1, banner.hardPityAt)) * 100));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-3">
      <div className="obsidian-glass murim-ornate flex h-[92dvh] max-h-[680px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-400/50 shadow-2xl">
        {/* Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-[#110e16] px-3 py-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/60 bg-amber-500/15 text-amber-300">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-amber-200 truncate">
                Paviliun Gacha Murim
              </h2>
              <p className="text-[10px] text-zinc-400 truncate">
                3 Banner · Wishlist &amp; Hard Pity Transparan · Toko Pity Star Dust
              </p>
            </div>
          </div>

          {/* Resource Strip */}
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-950/55 px-2 py-1 text-emerald-200">
              <Gem className="h-3 w-3 text-emerald-300" />
              {(state.jadeCurrency ?? 0).toLocaleString('id-ID')} Giok
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-950/55 px-2 py-1 text-amber-200">
              <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
              {(state.starDust ?? 0).toLocaleString('id-ID')} Star Dust
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-sky-400/45 bg-sky-950/55 px-2 py-1 text-sky-200">
              Inti Pusaka: {(state.artifactCores ?? 0).toLocaleString('id-ID')}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Paviliun Gacha"
              className="btn-murim-obsidian inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Sub-Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-black/55 px-3 py-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'summon', label: 'Pemanggilan (3 Banner)', icon: <Sparkles className="h-3.5 w-3.5" /> },
                { id: 'shop', label: `Toko Pity (${state.starDust ?? 0} Dust)`, icon: <ShoppingBag className="h-3.5 w-3.5" /> },
                { id: 'history', label: `Riwayat (${gacha.history.length}/50)`, icon: <Clock className="h-3.5 w-3.5" /> },
                { id: 'rules', label: 'Rate & Aturan', icon: <Info className="h-3.5 w-3.5" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-bold transition-colors ${
                  activeTab === t.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {activeTab === 'summon' && (
            <button
              type="button"
              onClick={g.handleToggleGachaSkip}
              className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-lg border px-2.5 text-[10px] font-bold ${
                gacha.skipAnimation
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-zinc-700 bg-black/55 text-zinc-400'
              }`}
            >
              <FastForward className="h-3 w-3" />
              <span>Skip Animasi: {gacha.skipAnimation ? 'AKTIF' : 'OFF'}</span>
            </button>
          )}
        </div>

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto p-3 min-h-0">
          {activeTab === 'summon' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[235px_1fr] min-h-0">
              {/* Left: 3 Banner Selector Cards */}
              <div className="flex flex-row gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
                {GACHA_BANNERS.map((b) => {
                  const active = b.id === bannerId;
                  const tkBal = state[b.ticketKey] ?? 0;
                  const bp = gacha.banners[b.id];
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBannerId(b.id);
                        setPickerOpen(false);
                      }}
                      className={`flex min-w-[185px] md:min-w-0 items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${
                        active
                          ? 'border-amber-400 bg-amber-950/35'
                          : 'border-zinc-800 bg-black/55 hover:border-zinc-600'
                      }`}
                    >
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-black/70 p-0.5"
                        style={{ borderColor: `${b.accentColor}88` }}
                      >
                        <img
                          src={b.coverIcon}
                          alt={b.shortName}
                          className="h-full w-full object-cover object-top rounded"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-display text-xs font-bold" style={{ color: b.accentColor }}>
                          {b.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[9.5px]">
                          <span className="rounded bg-black/75 border border-zinc-700 px-1.5 py-0.2 font-bold text-amber-200">
                            {tkBal} {b.ticketName.split(' ')[0]}
                          </span>
                          <span className="text-zinc-400 font-semibold">
                            Pity {bp?.pity ?? 0}/{b.hardPityAt}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right: Active Banner Stage */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-zinc-800 bg-[#121018] p-3">
                {/* Banner Hero Strip */}
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-sm sm:text-base font-bold" style={{ color: banner.accentColor }}>
                        {banner.name}
                      </h3>
                      <span className="rounded-md border border-amber-400/50 bg-amber-950/55 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                        {banner.ticketName}: {(state[banner.ticketKey] ?? 0).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-zinc-300">{banner.subtitle}</p>
                  </div>
                  <div className="text-right text-[10px]">
                    <div className="text-zinc-400">
                      Total Tarikan: <strong className="text-zinc-100">{progress.totalPulls}</strong>
                    </div>
                    <div className={isSoftPityActive ? 'font-bold text-amber-300' : 'text-zinc-400'}>
                      Rate Puncak Berikutnya: <strong>{effectiveSsrRate}%</strong>
                    </div>
                  </div>
                </div>

                {/* Pity Progress Bar */}
                <div className="rounded-xl border border-zinc-800 bg-black/55 p-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                    <span className="font-bold text-zinc-200">
                      Progress Hard Pity: <strong className="text-amber-300">{progress.pity} / {banner.hardPityAt}</strong>
                    </span>
                    <span className={isSoftPityActive ? 'font-bold text-emerald-300' : 'text-zinc-400'}>
                      {isSoftPityActive
                        ? `SOFT PITY AKTIF (+${banner.softPityStepPct}%/tarikan!)`
                        : `Soft Pity mulai tarikan ke-${banner.softPityAt}`}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pityPct}%`,
                        backgroundColor: isSoftPityActive ? '#34d399' : banner.accentColor,
                      }}
                    />
                  </div>
                  <p className="text-[9.5px] text-zinc-400">{banner.guarantee10Label}</p>
                </div>

                {/* Wishlist / Focus Color Box (Supports Discounted No-Rate-Up Mode!) */}
                <div className="rounded-xl border border-amber-500/30 bg-black/50 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                      <span className={pullCosts[1].rateUpActive ? 'text-amber-200' : 'text-emerald-300'}>
                        {bannerId === 'relic'
                          ? pullCosts[1].rateUpActive
                            ? `Fokus Warna Batu Roh (${banner.wishlistRateUpPct}% Rate-Up · ${banner.jadeCostPerPull} Giok/tarik)`
                            : `Mode Acak Tanpa Fokus (6 Warna Merata · ${GACHA_NO_RATEUP_JADE_COST} Giok/tarik)`
                          : pullCosts[1].rateUpActive
                            ? `Wishlist Incaran (${progress.wishlist.length}/${banner.wishlistMax} · ${banner.wishlistRateUpPct}% Rate-Up · ${banner.jadeCostPerPull} Giok/tarik)`
                            : `Mode Acak Tanpa Wishlist (Semua Pool Merata · ${GACHA_NO_RATEUP_JADE_COST} Giok/tarik)`}
                      </span>
                      {!pullCosts[1].rateUpActive && (
                        <span className="rounded border border-emerald-400/60 bg-emerald-950/60 px-1.5 py-0.2 text-[8.5px] font-black text-emerald-200">
                          HEMAT -25 Giok/tarik
                        </span>
                      )}
                    </div>
                    {bannerId !== 'relic' && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            g.handleSetGachaWishlist(bannerId, []);
                            setPickerOpen(false);
                          }}
                          className={`rounded-lg border px-2 py-1 text-[9.5px] font-bold transition-colors ${
                            progress.wishlist.length === 0
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                              : 'border-zinc-700 bg-black/60 text-zinc-300 hover:border-emerald-400/60 hover:text-emerald-200'
                          }`}
                        >
                          Tanpa Wishlist ({GACHA_NO_RATEUP_JADE_COST} Giok)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickerOpen((v) => !v)}
                          className="btn-murim-obsidian rounded-lg px-2.5 py-1 text-[10px] font-bold text-amber-200"
                        >
                          {pickerOpen ? 'Selesai Pilih' : 'Ubah Wishlist'}
                        </button>
                      </div>
                    )}
                  </div>

                  {bannerId === 'relic' ? (
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
                      <button
                        type="button"
                        onClick={() => g.handleSetRelicFocusGem('all')}
                        className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-bold ${
                          (progress.focusGemKind ?? 'ruby') === 'all'
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                            : 'border-zinc-800 bg-black/60 text-zinc-300 hover:border-emerald-500/60'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                        <span className="truncate">Acak ({GACHA_NO_RATEUP_JADE_COST})</span>
                      </button>
                      {GEM_KINDS.map((kind) => {
                        const meta = GEM_META[kind];
                        const active = (progress.focusGemKind ?? 'ruby') === kind;
                        return (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => g.handleSetRelicFocusGem(kind)}
                            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10px] font-bold ${
                              active
                                ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                                : 'border-zinc-800 bg-black/60 text-zinc-400 hover:border-zinc-600'
                            }`}
                          >
                            <img src={meta.icon} alt={meta.name} className="h-5 w-5 shrink-0 object-contain" />
                            <span className="truncate">{meta.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <>
                      {/* Selected Wishlist Chips */}
                      <div className="flex flex-wrap gap-1.5">
                        {progress.wishlist.length === 0 ? (
                          <span className="text-[10px] text-emerald-300/90 font-semibold">
                            Mode Hemat Aktif ({GACHA_NO_RATEUP_JADE_COST} Giok/tarikan) — tanpa 65% Rate-Up, semua pool berpeluang merata (Soft/Hard Pity tetap utuh).
                          </span>
                        ) : (
                          progress.wishlist.map((wid) => {
                            if (bannerId === 'hero') {
                              const h = HERO_MAP[wid];
                              if (!h) return null;
                              return (
                                <span
                                  key={wid}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-950/45 px-2 py-1 text-[10px] font-bold text-amber-100"
                                >
                                  <img src={h.portrait} alt={h.name} className="h-5 w-5 rounded object-cover object-top" />
                                  <span>{h.name}</span>
                                  <span className="text-[8.5px] text-amber-300">{h.rarityTier}</span>
                                </span>
                              );
                            }
                            const b = INNER_ART_MAP[wid];
                            if (!b) return null;
                            return (
                              <span
                                key={wid}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/50 bg-purple-950/45 px-2 py-1 text-[10px] font-bold text-purple-100"
                              >
                                <img src={b.icon} alt={b.name} className="h-4 w-4 object-contain" />
                                <span>{b.name}</span>
                              </span>
                            );
                          })
                        )}
                      </div>

                      {/* Expandable Wishlist Picker */}
                      {pickerOpen && (
                        <div className="grid max-h-[175px] grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-zinc-800 bg-black/70 p-2 sm:grid-cols-3">
                          {bannerId === 'hero'
                            ? HEROES.map((h) => {
                                const selected = progress.wishlist.includes(h.id);
                                return (
                                  <button
                                    key={h.id}
                                    type="button"
                                    onClick={() => toggleWishlistId(h.id)}
                                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[9.5px] font-bold ${
                                      selected
                                        ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                                        : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-zinc-600'
                                    }`}
                                  >
                                    <img src={h.portrait} alt={h.name} className="h-6 w-6 shrink-0 rounded object-cover object-top" />
                                    <div className="min-w-0 flex-1 leading-tight">
                                      <div className="truncate text-zinc-100">{h.name}</div>
                                      <div className="text-[8px] text-zinc-400">
                                        {h.rarityTier} · {ROLE_MAP[h.roleId]?.name}
                                      </div>
                                    </div>
                                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                                  </button>
                                );
                              })
                            : INNER_ARTS.map((b) => {
                                const selected = progress.wishlist.includes(b.id);
                                return (
                                  <button
                                    key={b.id}
                                    type="button"
                                    onClick={() => toggleWishlistId(b.id)}
                                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[9.5px] font-bold ${
                                      selected
                                        ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                                        : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-zinc-600'
                                    }`}
                                  >
                                    <img src={b.icon} alt={b.name} className="h-5 w-5 shrink-0 object-contain" />
                                    <div className="min-w-0 flex-1 leading-tight">
                                      <div className="truncate text-zinc-100">{b.name}</div>
                                      <div className="text-[8px] text-zinc-400">{ROLE_MAP[b.roleId]?.name}</div>
                                    </div>
                                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-purple-300" />}
                                  </button>
                                );
                              })}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Pull Action Buttons (1x | 10x | 50x | 100x) */}
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 pt-0.5">
                  {GACHA_BATCH_COUNTS.map((cnt) => {
                    const c = pullCosts[cnt];
                    const btnCls =
                      cnt === 100
                        ? 'btn-murim-crimson text-white'
                        : cnt === 50
                          ? 'btn-murim-jade text-white'
                          : cnt === 10
                            ? 'btn-murim-gold text-black'
                            : 'btn-murim-obsidian border border-amber-400/50 text-amber-200';
                    const subCls = cnt === 10 ? 'text-amber-950 font-bold' : 'text-zinc-200/90';
                    const costLabel =
                      c.ticketsToUse === cnt
                        ? `${cnt} ${banner.ticketName.split(' ')[0]}`
                        : c.ticketsToUse > 0
                          ? `${c.ticketsToUse}T + ${c.jadeToUse.toLocaleString('id-ID')} Giok`
                          : `${c.jadeToUse.toLocaleString('id-ID')} Giok`;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        disabled={!c.affordable}
                        onClick={() => executePull(cnt)}
                        className={`flex min-h-[46px] flex-col items-center justify-center rounded-xl px-2 py-1.5 text-center disabled:opacity-35 ${btnCls}`}
                      >
                        <span className="font-display text-xs font-bold">Tarik {cnt}×</span>
                        <span className={`text-[9px] truncate max-w-full ${subCls}`}>{costLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Pull Result Showcase Panel */}
                {lastBatch && (
                  <div className="rounded-2xl border border-amber-400/55 bg-black/75 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                      <div className="font-display font-bold text-amber-200">
                        Hasil Tarikan {lastBatch.count}× — {GACHA_BANNER_MAP[lastBatch.bannerId].shortName}
                        {groupedBatchResults ? ' (Ringkasan Terkelompok)' : ''}
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="font-bold text-amber-300">+{lastBatch.totalStarDust} Star Dust</span>
                        <span className="text-zinc-400">
                          Pity: {lastBatch.pityAfter}/{GACHA_BANNER_MAP[lastBatch.bannerId].hardPityAt}
                        </span>
                        <button
                          type="button"
                          onClick={() => setLastBatch(null)}
                          className="rounded border border-zinc-700 px-1.5 py-0.5 text-[9px] text-zinc-300 hover:text-white"
                        >
                          Tutup
                        </button>
                      </div>
                    </div>

                    {revealing ? (
                      <div className="py-6 text-center text-xs font-display font-bold text-amber-300">
                        Membuka Segel Paviliun...
                      </div>
                    ) : groupedBatchResults ? (
                      <div className="grid max-h-[260px] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-5">
                        {groupedBatchResults.map((gItem) => {
                          const borderCls =
                            gItem.grade === 'ssr'
                              ? 'border-rose-400 bg-rose-950/45'
                              : gItem.grade === 'sr'
                                ? 'border-amber-400 bg-amber-950/35'
                                : 'border-zinc-700 bg-zinc-900/75';
                          const badgeCls =
                            gItem.grade === 'ssr'
                              ? 'bg-rose-600 text-white'
                              : gItem.grade === 'sr'
                                ? 'bg-amber-500 text-black'
                                : 'bg-zinc-700 text-zinc-200';
                          return (
                            <div
                              key={gItem.key}
                              className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center ${borderCls}`}
                            >
                              <div className="flex w-full items-center justify-between gap-1 text-[8px] font-black">
                                <span className={`rounded px-1 py-0.2 ${badgeCls}`}>{gItem.badgeLabel}</span>
                                <span className="rounded bg-black/85 border border-amber-400/50 px-1 py-0.2 text-amber-200">
                                  ×{gItem.hits}
                                </span>
                              </div>
                              <img
                                src={gItem.icon}
                                alt={gItem.name}
                                className="h-10 w-10 rounded-lg border border-black/60 object-cover object-top"
                              />
                              <div className="w-full truncate text-[9.5px] font-bold text-[#f2ece1]">{gItem.name}</div>
                              <div className="w-full text-[8px] text-amber-200 font-bold">
                                Total ×{gItem.totalQty.toLocaleString('id-ID')}
                                {gItem.isNewHero ? ' · BARU!' : gItem.isPityHit ? ' · PITY' : gItem.isWishlistHit ? ' · WISH' : ''}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                        {lastBatch.results.map((r) => {
                          const borderCls =
                            r.grade === 'ssr'
                              ? 'border-rose-400 bg-rose-950/45'
                              : r.grade === 'sr'
                                ? 'border-amber-400 bg-amber-950/35'
                                : 'border-zinc-700 bg-zinc-900/75';
                          const badgeCls =
                            r.grade === 'ssr'
                              ? 'bg-rose-600 text-white'
                              : r.grade === 'sr'
                                ? 'bg-amber-500 text-black'
                                : 'bg-zinc-700 text-zinc-200';
                          return (
                            <div
                              key={r.id}
                              className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center ${borderCls}`}
                            >
                              <div className="flex w-full items-center justify-between gap-1 text-[8px] font-black">
                                <span className={`rounded px-1 py-0.2 ${badgeCls}`}>{r.badgeLabel}</span>
                                {r.isPityHit ? (
                                  <span className="rounded bg-emerald-600 px-1 py-0.2 text-white">PITY</span>
                                ) : r.isNewHero ? (
                                  <span className="rounded bg-emerald-500 px-1 py-0.2 text-black">BARU!</span>
                                ) : r.isWishlistHit ? (
                                  <span className="rounded bg-purple-600 px-1 py-0.2 text-white">WISH</span>
                                ) : null}
                              </div>
                              <img
                                src={r.icon}
                                alt={r.name}
                                className="h-11 w-11 rounded-lg border border-black/60 object-cover object-top"
                              />
                              <div className="w-full truncate text-[10px] font-bold text-[#f2ece1]">{r.name}</div>
                              <div className="w-full text-[8.5px] leading-tight text-zinc-300 line-clamp-2">
                                {r.subLabel}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'shop' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-black/55 px-3 py-2 text-xs">
                <div>
                  <div className="font-display font-bold text-amber-200">Toko Pity (Star Dust)</div>
                  <p className="text-[10px] text-zinc-400">
                    Tukar Pecahan Bintang dari setiap tarikan menjadi target pasti tanpa bergantung pada RNG!
                  </p>
                </div>
                <span className="rounded-xl border border-amber-400/50 bg-amber-950/55 px-3 py-1 font-bold text-amber-200">
                  Saldo: {(state.starDust ?? 0).toLocaleString('id-ID')} Star Dust
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {STAR_DUST_SHOP_ITEMS.map((item) => {
                  const isInstanceItem =
                    item.kind === 'inner_art_t4' || item.kind === 'inner_art_t5' || item.kind === 'gem_t5';
                  const batchCap = isInstanceItem
                    ? STAR_DUST_SHOP_INSTANCE_MAX_BATCH
                    : STAR_DUST_SHOP_COUNTER_MAX_BATCH;
                  const maxQty = Math.min(
                    batchCap,
                    Math.floor(Math.max(0, state.starDust ?? 0) / Math.max(1, item.costStarDust)),
                  );
                  const choiceId =
                    item.choiceType === 'hero'
                      ? shopHeroChoice
                      : item.choiceType === 'inner_art'
                        ? item.kind === 'inner_art_t5'
                          ? shopBookT5Choice
                          : shopBookT4Choice
                        : item.choiceType === 'gem'
                          ? shopGemChoice
                          : undefined;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-zinc-800 bg-black/60 p-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start gap-2">
                          <img
                            src={
                              item.choiceType === 'hero'
                                ? (HERO_MAP[shopHeroChoice]?.portrait ?? item.icon)
                                : item.choiceType === 'gem'
                                  ? GEM_META[shopGemChoice].icon
                                  : item.icon
                            }
                            alt={item.label}
                            className="h-10 w-10 shrink-0 rounded-lg border border-amber-500/40 bg-black/70 object-cover object-top"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              {item.badge && (
                                <span className="inline-block rounded bg-amber-500/20 px-1.5 py-0.2 text-[8px] font-black text-amber-300">
                                  {item.badge}
                                </span>
                              )}
                              <span className="text-[8.5px] font-bold text-amber-200/85">
                                {item.costStarDust} Dust/×
                              </span>
                            </div>
                            <div className="text-[11px] font-bold text-[#f2ece1] leading-tight">{item.label}</div>
                          </div>
                        </div>
                        <p className="text-[9.5px] text-zinc-400 leading-snug">{item.desc}</p>

                        {item.choiceType === 'hero' && (
                          <select
                            aria-label="Pilih Pendekar Toko Pity"
                            value={shopHeroChoice}
                            onChange={(e) => setShopHeroChoice(e.target.value)}
                            className="w-full rounded-lg border border-zinc-700 bg-[#0d0c12] px-2 py-1 text-[10px] font-bold text-amber-200"
                          >
                            {HEROES.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name} ({h.rarityTier} · {ROLE_MAP[h.roleId]?.name})
                              </option>
                            ))}
                          </select>
                        )}
                        {item.choiceType === 'inner_art' && (
                          <select
                            aria-label={`Pilih Kitab ${item.kind === 'inner_art_t5' ? 'T5' : 'T4'} Toko Pity`}
                            value={item.kind === 'inner_art_t5' ? shopBookT5Choice : shopBookT4Choice}
                            onChange={(e) =>
                              item.kind === 'inner_art_t5'
                                ? setShopBookT5Choice(e.target.value)
                                : setShopBookT4Choice(e.target.value)
                            }
                            className="w-full rounded-lg border border-zinc-700 bg-[#0d0c12] px-2 py-1 text-[10px] font-bold text-purple-200"
                          >
                            {INNER_ARTS.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name} ({ROLE_MAP[b.roleId]?.name})
                              </option>
                            ))}
                          </select>
                        )}
                        {item.choiceType === 'gem' && (
                          <select
                            aria-label="Pilih Batu Roh Toko Pity"
                            value={shopGemChoice}
                            onChange={(e) => setShopGemChoice(e.target.value as GemKind)}
                            className="w-full rounded-lg border border-zinc-700 bg-[#0d0c12] px-2 py-1 text-[10px] font-bold text-sky-200"
                          >
                            {GEM_KINDS.map((k) => (
                              <option key={k} value={k}>
                                {GEM_META[k].name} T5 ({GEM_META[k].statLabel(5)})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <QuantityActionControl
                        compact
                        presetMode="percent"
                        maxQty={maxQty}
                        maxCap={batchCap}
                        ariaLabelPrefix={item.label}
                        onExecute={(qty) => g.handleBuyStarDustShop(item.id, choiceId, qty)}
                        formatActionLabel={(qty) => {
                          const totalDust = qty * item.costStarDust;
                          const totalGain = qty * item.qty;
                          const gainNote = item.qty > 1 ? `+${totalGain.toLocaleString('id-ID')} · ` : `×${qty.toLocaleString('id-ID')} · `;
                          return `Tukar (${gainNote}${totalDust.toLocaleString('id-ID')} Dust)`;
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-1.5">
              {gacha.history.length === 0 ? (
                <div className="rounded-xl border border-zinc-800 bg-black/50 p-6 text-center text-xs text-zinc-400">
                  Belum ada riwayat tarikan. Coba Tarik 1× atau 10× di tab Pemanggilan!
                </div>
              ) : (
                gacha.history.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-black/55 px-3 py-1.5 text-[10.5px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[8.5px] font-black ${
                          entry.grade === 'ssr'
                            ? 'bg-rose-600 text-white'
                            : entry.grade === 'sr'
                              ? 'bg-amber-500 text-black'
                              : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        {entry.badgeLabel}
                      </span>
                      <span className="font-bold text-[#f2ece1] truncate">{entry.name}</span>
                      {entry.isWishlistHit && (
                        <span className="rounded bg-purple-600/80 px-1 py-0.2 text-[8px] font-bold text-white">WISH</span>
                      )}
                      {entry.isPityHit && (
                        <span className="rounded bg-emerald-600/80 px-1 py-0.2 text-[8px] font-bold text-white">PITY</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[9.5px] text-zinc-400">
                      <span className="truncate max-w-[240px]">{entry.subLabel}</span>
                      <span className="rounded border border-zinc-800 bg-black/60 px-1.5 py-0.2 font-bold text-zinc-300">
                        {GACHA_BANNER_MAP[entry.bannerId].shortName}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'rules' && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {GACHA_BANNERS.map((b) => (
                <div key={b.id} className="rounded-xl border border-zinc-800 bg-black/55 p-3 space-y-1.5 text-[10.5px]">
                  <h4 className="font-display text-xs font-bold" style={{ color: b.accentColor }}>
                    {b.name}
                  </h4>
                  <div className="space-y-1 text-zinc-300">
                    <div>
                      • Biaya: <strong>1 {b.ticketName}</strong> atau{' '}
                      <strong>{b.jadeCostPerPull} Giok</strong> (Rate-Up 65%) ·{' '}
                      <strong className="text-emerald-300">{GACHA_NO_RATEUP_JADE_COST} Giok</strong> (Tanpa Wishlist/Fokus)
                    </div>
                    <div>• Rate Puncak Dasar: <strong className="text-rose-300">{b.baseSsrRatePct}%</strong></div>
                    <div>• Rate Menengah (SR/T4): <strong className="text-amber-300">{b.baseSrRatePct}%</strong></div>
                    <div>• {b.pityLabel}</div>
                    <div>• {b.guarantee10Label}</div>
                    <div className="text-zinc-400">• {b.dupConversionLabel}</div>
                  </div>
                </div>
              ))}
              <div className="md:col-span-3 rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 text-[10.5px] text-emerald-100">
                <strong>Pemisahan Ekosistem (Anti-Kanibal):</strong> <strong>Paviliun Gacha</strong> adalah panggung utama <strong>Pendekar SSR/SR</strong>, <strong>Kitab Seni Dalam &amp; Batu Roh T3–T5</strong>, <strong>Wishlist 65%</strong>, <strong>Hard Pity</strong>, <strong>Inti Pusaka</strong>, dan <strong>Toko Pity Star Dust</strong> — sementara jalur F2P harian datang dari <strong>Raid Harian</strong>, <strong>Peti Suplai Bengkel</strong> (khusus Tiket), <strong>Toko Sekte</strong>, dan <strong>Event Musiman</strong>.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
