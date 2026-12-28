import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Coins, Gem, Shield, Star } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  GEM_KINDS,
  GEM_META,
  MATERIAL_MAP,
  RARITY_META,
  SLOT_LABELS,
  getEligibleAscensionSacrifices,
  getEligibleGemAscensionSacrifices,
  getGemAscensionInfo,
  getGemStatLabel,
  getItemAscensionInfo,
  getItemMaxEnhance,
  getItemPowerScore,
  getStarStatMultiplier,
} from '../../core/engine';
import type { CraftedItem, GameState, GemKind, SpiritGem } from '../../core/types';
import { ItemIcon } from '../../components/ItemCard';
import {
  EquipmentBadgeRow,
  EquipmentFilterTabs,
  OwnershipBadge,
  type EquipOwnershipFilter,
} from '../../components/EquipmentMeta';

interface Props {
  state: GameState;
  initialItemId: string | null;
  initialGemId: string | null;
  onAscendItem: (
    itemId: string,
    sacrificeIds: string[],
  ) =>
    | { ok: false; error: string }
    | { ok: true; success: boolean; itemName: string; nextStars: number; destroyedCount: number };
  onAscendGem: (
    gemId: string,
    sacrificeIds: string[],
  ) =>
    | { ok: false; error: string }
    | { ok: true; success: boolean; kind: GemKind; nextStars: number; destroyedCount: number };
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

export const AscensionAltar: React.FC<Props> = ({
  state,
  initialItemId,
  initialGemId,
  onAscendItem,
  onAscendGem,
  onToast,
}) => {
  const [mode, setMode] = useState<'equipment' | 'gem'>(initialGemId && !initialItemId ? 'gem' : 'equipment');
  const [ownerFilter, setOwnerFilter] = useState<EquipOwnershipFilter>('all');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(initialItemId ?? state.inventory[0]?.id ?? null);
  const [selectedFodderId, setSelectedFodderId] = useState<string | null>(null);
  const [selectedGemId, setSelectedGemId] = useState<string | null>(initialGemId);
  const [drama, setDrama] = useState<{ kind: 'ascend' | 'shatter'; title: string; subtitle: string } | null>(null);

  useEffect(() => {
    if (initialGemId) {
      setMode('gem');
      setSelectedGemId(initialGemId);
    }
  }, [initialGemId]);

  useEffect(() => {
    if (initialItemId) {
      setMode('equipment');
      setSelectedItemId(initialItemId);
    }
  }, [initialItemId]);

  useEffect(() => {
    setSelectedFodderId(null);
  }, [selectedItemId]);

  useEffect(() => {
    if (!drama) return;
    const t = window.setTimeout(() => setDrama(null), 3500);
    return () => window.clearTimeout(t);
  }, [drama]);

  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;

  // Equipment list sorted by equipped -> stars desc -> CP desc
  const equipList = useMemo(
    () =>
      state.inventory
        .filter((it) => (ownerFilter === 'all' ? true : ownerFilter === 'equipped' ? !!it.equippedBy : !it.equippedBy))
        .sort(
          (a, b) =>
            (b.equippedBy ? 1 : 0) - (a.equippedBy ? 1 : 0) ||
            (b.stars ?? 0) - (a.stars ?? 0) ||
            getItemPowerScore(b) - getItemPowerScore(a),
        ),
    [ownerFilter, state.inventory],
  );
  const mainItem: CraftedItem | undefined =
    equipList.find((i) => i.id === selectedItemId) ?? equipList[0];
  const itemInfo = mainItem ? getItemAscensionInfo(mainItem) : null;
  const eligibleItemFodders = useMemo(
    () => (mainItem ? getEligibleAscensionSacrifices(state.inventory, mainItem) : []),
    [mainItem, state.inventory],
  );
  const chosenItemFodder = eligibleItemFodders.find((f) => f.id === selectedFodderId) ?? eligibleItemFodders[0] ?? null;

  // T5 Gems grouped for selector
  const t5Gems = useMemo(
    () =>
      state.gems
        .filter((g) => g.tier === 5)
        .sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || GEM_KINDS.indexOf(a.kind) - GEM_KINDS.indexOf(b.kind)),
    [state.gems],
  );
  const mainGem: SpiritGem | undefined = t5Gems.find((g) => g.id === selectedGemId) ?? t5Gems[0];
  const gemInfo = mainGem ? getGemAscensionInfo(mainGem) : null;
  const eligibleGemFodders = useMemo(
    () => (mainGem ? getEligibleGemAscensionSacrifices(state.gems, mainGem) : []),
    [mainGem, state.gems],
  );

  // Deduplicated T5 gem selector stacks by (kind, stars)
  const t5Stacks = useMemo(() => {
    const map = new Map<string, { key: string; kind: GemKind; stars: number; count: number; sampleId: string }>();
    t5Gems.forEach((g) => {
      const stars = g.stars ?? 0;
      const key = `${g.kind}_${stars}`;
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { key, kind: g.kind, stars, count: 1, sampleId: g.id });
    });
    return Array.from(map.values());
  }, [t5Gems]);

  const handleAscendEquipment = () => {
    if (!mainItem || !itemInfo || itemInfo.maxed || !chosenItemFodder) return;
    const res = onAscendItem(mainItem.id, [chosenItemFodder.id]);
    if (!res.ok) {
      onToast(res.error, 'crimson');
      return;
    }
    setSelectedFodderId(null);
    if (res.success) {
      audioEngine.playGong('grand');
      setDrama({
        kind: 'ascend',
        title: `ASCENSION SUKSES! ${'★'.repeat(res.nextStars)}`,
        subtitle: `${res.itemName} kini ${'★'.repeat(res.nextStars)}! Cap Enhance → +${getItemMaxEnhance(res.nextStars)}.`,
      });
      onToast(`${res.itemName} naik ke ${'★'.repeat(res.nextStars)}!`, 'amber');
    } else {
      audioEngine.playShatter();
      setSelectedItemId(null);
      setDrama({
        kind: 'shatter',
        title: 'HANCUR PERMANEN!',
        subtitle: `${res.itemName} + tumbal ★${itemInfo.requiredFodderStars} + batu socket pecah menjadi abu.`,
      });
      onToast(`Ascension gagal! ${res.itemName} & tumbal HANCUR PERMANEN!`, 'crimson');
    }
  };

  const handleAscendT5Gem = () => {
    if (!mainGem || !gemInfo || gemInfo.maxed || eligibleGemFodders.length < 1) return;
    const res = onAscendGem(mainGem.id, [eligibleGemFodders[0].id]);
    if (!res.ok) {
      onToast(res.error, 'crimson');
      return;
    }
    const meta = GEM_META[res.kind];
    if (res.success) {
      audioEngine.playGong('grand');
      setDrama({
        kind: 'ascend',
        title: `BATU T5 BANGKIT ${'★'.repeat(res.nextStars)}!`,
        subtitle: `${meta.name} T5 meningkat → ${getGemStatLabel(res.kind, 5, res.nextStars)}.`,
      });
      onToast(`${meta.name} T5 naik ke ${'★'.repeat(res.nextStars)}!`, 'amber');
    } else {
      audioEngine.playShatter();
      setSelectedGemId(null);
      setDrama({
        kind: 'shatter',
        title: 'BATU T5 PECAH!',
        subtitle: `2× ${meta.name} T5 ★${gemInfo.requiredFodderStars} hancur permanen.`,
      });
      onToast(`Ascension gagal! 2× ${meta.name} T5 PECAH PERMANEN!`, 'crimson');
    }
  };

  return (
    <div
      className={`tab-enter relative grid h-full grid-cols-1 gap-2.5 overflow-hidden rounded-2xl border border-amber-500/35 p-2.5 md:grid-cols-[255px_1fr] lg:grid-cols-[295px_1fr] min-h-0 ${
        drama?.kind === 'shatter' ? 'shatter-shake' : ''
      }`}
    >
      {/* Atmospheric Altar Background */}
      <img
        src="/assets/bg/bg_altar.png"
        alt="Altar Ascension"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-65"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0a090d]/85 via-[#0a090d]/55 to-[#1a0b12]/80" />

      {/* Dramatic Result Banner */}
      {drama && (
        <button
          type="button"
          onClick={() => setDrama(null)}
          className={`absolute left-1/2 top-3 z-40 w-[min(90vw,460px)] -translate-x-1/2 rounded-2xl border-2 px-4 py-2.5 text-center shadow-2xl backdrop-blur-md ${
            drama.kind === 'shatter'
              ? 'border-rose-500 bg-rose-950/95 text-rose-100 shadow-[0_0_32px_rgba(244,63,94,0.75)]'
              : 'border-amber-400 bg-amber-950/92 text-amber-100 shadow-[0_0_32px_rgba(251,191,36,0.7)]'
          }`}
        >
          <div className="font-display text-sm font-black tracking-wide">{drama.title}</div>
          <div className="text-[11px] opacity-90">{drama.subtitle}</div>
        </button>
      )}

      {/* Left Selector */}
      <aside className="relative z-10 obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/35 p-2.5 min-h-0">
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setMode('equipment')}
            className={`min-h-[32px] rounded-lg border text-[10px] font-bold inline-flex items-center justify-center gap-1 ${
              mode === 'equipment'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400'
            }`}
          >
            <Shield className="h-3 w-3" /> Equipment
          </button>
          <button
            type="button"
            onClick={() => setMode('gem')}
            className={`min-h-[32px] rounded-lg border text-[10px] font-bold inline-flex items-center justify-center gap-1 ${
              mode === 'gem'
                ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400'
            }`}
          >
            <Gem className="h-3 w-3" /> Batu T5
          </button>
        </div>

        {mode === 'equipment' && (
          <EquipmentFilterTabs
            value={ownerFilter}
            onChange={setOwnerFilter}
            totalCount={state.inventory.length}
            equippedCount={equippedCount}
            freeCount={freeCount}
          />
        )}

        <div className="text-[9px] text-amber-300/85 px-0.5 leading-snug">
          Piramida Bintang Sama: <strong>★N → ★N+1</strong> wajib <strong>1 tumbal ★N</strong>.
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 min-h-0">
          {mode === 'equipment'
            ? equipList.map((it) => {
                const avail = getEligibleAscensionSacrifices(state.inventory, it).length;
                const active = mainItem?.id === it.id;
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setSelectedItemId(it.id)}
                    className={`flex w-full items-start gap-2 rounded-xl border p-1.5 text-left transition-all ${
                      active
                        ? 'border-amber-400 bg-amber-950/45'
                        : 'border-zinc-800/90 bg-black/50 hover:border-amber-500/40'
                    }`}
                  >
                    <div className={`relative h-9 w-9 shrink-0 rounded-lg border bg-black/70 p-0.5 ${RARITY_META[it.rarity].border}`}>
                      <ItemIcon icon={it.icon} tint={it.tint} alt={it.name} className="h-full w-full" />
                      {it.enhanceLevel > 0 && (
                        <span className="absolute -right-1 -top-1 rounded bg-black px-0.5 text-[7px] font-bold text-amber-300 border border-amber-500/40">
                          +{it.enhanceLevel}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-[#f2ece1]">
                        <span className="truncate">{it.name}</span>
                        <span className={`shrink-0 text-[9px] font-bold ${avail > 0 ? 'text-emerald-300' : 'text-zinc-500'}`}>
                          Tmb:{avail}
                        </span>
                      </div>
                      <EquipmentBadgeRow item={it} />
                    </div>
                  </button>
                );
              })
            : t5Stacks.map((st) => {
                const meta = GEM_META[st.kind];
                const active = mainGem && mainGem.kind === st.kind && (mainGem.stars ?? 0) === st.stars;
                const fodderAvail = Math.max(0, st.count - 1);
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setSelectedGemId(st.sampleId)}
                    className={`flex w-full items-center gap-2 rounded-xl border p-2 text-left transition-all ${
                      active
                        ? 'border-purple-400 bg-purple-950/45'
                        : 'border-zinc-800/90 bg-black/50 hover:border-purple-500/40'
                    }`}
                  >
                    <img src={meta.icon} alt={meta.name} className="h-9 w-9 shrink-0 object-contain" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold" style={{ color: meta.color }}>
                        {meta.name} T5 ★{st.stars} <span className="text-zinc-300">×{st.count}</span>
                      </div>
                      <div className="text-[9px] flex justify-between">
                        <span className="text-zinc-400">{getGemStatLabel(st.kind, 5, st.stars)}</span>
                        <span className={fodderAvail > 0 ? 'text-emerald-300 font-bold' : 'text-zinc-500'}>
                          Tumbal: {fodderAvail}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}

          {mode === 'equipment' && equipList.length === 0 && (
            <div className="py-8 text-center text-xs text-zinc-500">Tidak ada equipment di Tas.</div>
          )}
          {mode === 'gem' && t5Stacks.length === 0 && (
            <div className="py-8 text-center text-xs text-zinc-500">Belum ada Batu Roh T5. Fuse T4→T5 dulu!</div>
          )}
        </div>
      </aside>

      {/* Right: Ceremonial Ascension Pedestal */}
      <section className="relative z-10 obsidian-glass murim-ornate altar-glow flex flex-col justify-between gap-2.5 overflow-y-auto rounded-2xl border border-amber-400/50 p-3.5 min-h-0">
        {mode === 'equipment' && mainItem && itemInfo ? (
          <>
            <div className="text-center">
              <span className="rounded-full border border-amber-400/50 bg-amber-950/60 px-3 py-0.5 text-[9px] font-bold uppercase tracking-widest text-amber-300">
                Altar Ascension Equipment · Piramida Bintang Sama
              </span>
              <h2 className="mt-1 flex flex-wrap items-center justify-center gap-1.5 font-display text-base lg:text-lg font-bold text-[#f2ece1]">
                <span>{mainItem.name} {mainItem.enhanceLevel > 0 ? `+${mainItem.enhanceLevel}` : ''}</span>
                <OwnershipBadge item={mainItem} />
              </h2>
            </div>

            {/* Visual Pedestal: Main + Same-Star Fodder -> Result */}
            <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-2xl border border-amber-500/30 bg-black/55 p-3">
              {/* Main Slot */}
              <div className="flex flex-col items-center gap-1 text-center">
                <div className={`relative flex h-16 w-16 lg:h-20 lg:w-20 items-center justify-center rounded-2xl border-2 bg-black/75 p-1.5 ${RARITY_META[mainItem.rarity].border}`}>
                  <ItemIcon icon={mainItem.icon} tint={mainItem.tint} alt={mainItem.name} className="h-full w-full" />
                  <span className="absolute -bottom-1.5 rounded bg-black/95 border border-amber-400/70 px-1.5 text-[9px] font-bold text-amber-300">
                    ★{itemInfo.currentStars}
                  </span>
                </div>
                <span className="mt-1 text-[10px] font-bold text-zinc-200">Utama</span>
                <span className="text-[9px] text-amber-300">+{Math.round((getStarStatMultiplier(itemInfo.currentStars) - 1) * 100)}% Stat</span>
              </div>

              <span className="font-display text-xl font-bold text-amber-400">+</span>

              {/* Fodder Slot (STRICT SAME-STAR) */}
              <div className="flex flex-col items-center gap-1 text-center">
                <div
                  className={`relative flex h-16 w-16 lg:h-20 lg:w-20 items-center justify-center rounded-2xl border-2 border-dashed p-1.5 ${
                    chosenItemFodder
                      ? `${RARITY_META[chosenItemFodder.rarity].border} bg-amber-950/35`
                      : 'border-rose-500/50 bg-black/60'
                  }`}
                >
                  {chosenItemFodder ? (
                    <>
                      <ItemIcon icon={chosenItemFodder.icon} tint={chosenItemFodder.tint} alt={chosenItemFodder.name} className="h-full w-full opacity-90" />
                      <span className="absolute -bottom-1.5 rounded bg-black/95 border border-emerald-400/70 px-1.5 text-[9px] font-bold text-emerald-300">
                        ★{itemInfo.requiredFodderStars}
                      </span>
                    </>
                  ) : (
                    <span className="text-[9px] font-bold text-rose-300 leading-tight px-1">
                      Butuh ★{itemInfo.requiredFodderStars}
                    </span>
                  )}
                </div>
                <span className="mt-1 text-[10px] font-bold text-zinc-200">
                  Tumbal ★{itemInfo.requiredFodderStars}
                </span>
                <span className={eligibleItemFodders.length > 0 ? 'text-[9px] text-emerald-300 font-bold' : 'text-[9px] text-rose-400'}>
                  Tersedia: {eligibleItemFodders.length}/1
                </span>
              </div>

              <span className="font-display text-xl font-bold text-amber-400">→</span>

              {/* Next Star Preview */}
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="relative flex h-16 w-16 lg:h-20 lg:w-20 items-center justify-center rounded-2xl border-2 border-amber-400 bg-gradient-to-b from-amber-950/50 to-rose-950/40 p-1.5 shadow-[0_0_24px_rgba(251,191,36,0.35)]">
                  <ItemIcon icon={mainItem.icon} tint={mainItem.tint} alt={mainItem.name} className="h-full w-full" />
                  <span className="absolute -bottom-1.5 rounded bg-gradient-to-r from-amber-500 to-rose-500 px-1.5 text-[9px] font-black text-black">
                    {itemInfo.maxed ? 'MAX' : `★${itemInfo.nextStars}`}
                  </span>
                </div>
                <span className="mt-1 text-[10px] font-bold text-amber-200">
                  {itemInfo.maxed ? 'Puncak ★5' : `Hasil ★${itemInfo.nextStars}`}
                </span>
                <span className="text-[9px] text-emerald-300 font-bold">
                  {itemInfo.maxed
                    ? 'Cap +90'
                    : `+${Math.round((getStarStatMultiplier(itemInfo.nextStars) - 1) * 100)}% · Cap +${getItemMaxEnhance(itemInfo.nextStars)}`}
                </span>
              </div>
            </div>

            {!itemInfo.maxed && (
              <>
                {/* Manual same-star fodder picker */}
                {eligibleItemFodders.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    <span className="shrink-0 text-[9px] text-zinc-400">Pilih Tumbal ★{itemInfo.requiredFodderStars}:</span>
                    {eligibleItemFodders.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFodderId(f.id)}
                        className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-semibold ${
                          chosenItemFodder?.id === f.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-zinc-700 bg-black/50 text-zinc-300'
                        }`}
                      >
                        {f.enhanceLevel > 0 ? `+${f.enhanceLevel} ` : ''}CP {getItemPowerScore(f)}
                      </button>
                    ))}
                  </div>
                )}

                {/* Success Meter & Costs */}
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-black/55 px-3 py-2 text-center text-xs">
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">Peluang Sukses</div>
                    <div className="font-display text-lg font-black text-amber-300">{itemInfo.chance}%</div>
                  </div>
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">Biaya Gold</div>
                    <div className={`mt-1 inline-flex items-center gap-1 font-bold ${state.gold >= itemInfo.goldCost ? 'text-amber-200' : 'text-rose-400'}`}>
                      <Coins className="h-3.5 w-3.5" />
                      {itemInfo.goldCost.toLocaleString('id-ID')}g
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">Batu Penguatan</div>
                    <div className={`mt-1 inline-flex items-center gap-1 font-bold ${(state.materials.enhance_stone ?? 0) >= itemInfo.stoneCost ? 'text-zinc-100' : 'text-rose-400'}`}>
                      <img src={MATERIAL_MAP.enhance_stone.icon} alt="Batu+" className="h-3.5 w-3.5 object-contain" />
                      {itemInfo.stoneCost}/{state.materials.enhance_stone ?? 0}
                    </div>
                  </div>
                </div>

                {/* Destruction Warning Seal */}
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/80 bg-rose-950/75 px-3 py-2 text-[10px] font-semibold text-rose-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>
                    Syarat ketat: <strong>{SLOT_LABELS[mainItem.slot]} {RARITY_META[mainItem.rarity].label} ★{itemInfo.requiredFodderStars}</strong> (bebas &amp; tidak terkunci).
                    Jika gagal, <strong>item utama + tumbal + batu socket HANCUR PERMANEN!</strong> (Tidak mendukung tekan-tahan).
                  </span>
                </div>

                <button
                  type="button"
                  disabled={
                    !chosenItemFodder ||
                    state.gold < itemInfo.goldCost ||
                    (state.materials.enhance_stone ?? 0) < itemInfo.stoneCost
                  }
                  onClick={handleAscendEquipment}
                  className="btn-murim-crimson inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl font-display text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Star className="h-4 w-4 fill-current" />
                  Korbankan Tumbal ★{itemInfo.requiredFodderStars} &amp; Ascend ke ★{itemInfo.nextStars} ({itemInfo.chance}%)
                </button>
              </>
            )}
          </>
        ) : mode === 'gem' && mainGem && gemInfo ? (
          <>
            <div className="text-center">
              <span className="rounded-full border border-purple-400/50 bg-purple-950/60 px-3 py-0.5 text-[9px] font-bold uppercase tracking-widest text-purple-200">
                Altar Ascension Batu Roh T5 · Piramida Bintang Sama
              </span>
              <h2 className="mt-1 font-display text-base lg:text-lg font-bold" style={{ color: GEM_META[mainGem.kind].color }}>
                {GEM_META[mainGem.kind].name} T5 ★{gemInfo.currentStars}
              </h2>
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-2xl border border-purple-500/35 bg-black/55 p-3">
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-purple-400/80 bg-black/75 p-2">
                  <img src={GEM_META[mainGem.kind].icon} alt={mainGem.kind} className="h-full w-full object-contain" />
                  <span className="absolute -bottom-1.5 rounded bg-black/95 border border-amber-400 px-1.5 text-[9px] font-bold text-amber-300">
                    ★{gemInfo.currentStars}
                  </span>
                </div>
                <span className="mt-1 text-[10px] font-bold text-zinc-200">Utama</span>
                <span className="text-[9px] text-zinc-300">{getGemStatLabel(mainGem.kind, 5, gemInfo.currentStars)}</span>
              </div>
              <span className="font-display text-xl font-bold text-purple-300">+</span>
              <div className="flex flex-col items-center gap-1 text-center">
                <div
                  className={`relative flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-dashed p-2 ${
                    eligibleGemFodders.length > 0 ? 'border-emerald-400 bg-emerald-950/25' : 'border-rose-500/60 bg-black/60'
                  }`}
                >
                  {eligibleGemFodders.length > 0 ? (
                    <>
                      <img src={GEM_META[mainGem.kind].icon} alt={mainGem.kind} className="h-full w-full object-contain opacity-90" />
                      <span className="absolute -bottom-1.5 rounded bg-black/95 border border-emerald-400 px-1.5 text-[9px] font-bold text-emerald-300">
                        ★{gemInfo.requiredFodderStars}
                      </span>
                    </>
                  ) : (
                    <span className="text-[9px] font-bold text-rose-300 leading-tight">Butuh ★{gemInfo.requiredFodderStars}</span>
                  )}
                </div>
                <span className="mt-1 text-[10px] font-bold text-zinc-200">Tumbal ★{gemInfo.requiredFodderStars}</span>
                <span className={eligibleGemFodders.length > 0 ? 'text-[9px] text-emerald-300 font-bold' : 'text-[9px] text-rose-400'}>
                  Tersedia: {eligibleGemFodders.length}/1
                </span>
              </div>
              <span className="font-display text-xl font-bold text-purple-300">→</span>
              <div className="flex flex-col items-center gap-1 text-center">
                <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-amber-400 bg-purple-950/45 p-2 shadow-[0_0_22px_rgba(192,132,252,0.45)]">
                  <img src={GEM_META[mainGem.kind].icon} alt={mainGem.kind} className="h-full w-full object-contain" />
                  <span className="absolute -bottom-1.5 rounded bg-gradient-to-r from-amber-500 to-purple-500 px-1.5 text-[9px] font-black text-white">
                    {gemInfo.maxed ? 'MAX' : `★${gemInfo.nextStars}`}
                  </span>
                </div>
                <span className="mt-1 text-[10px] font-bold text-amber-200">
                  {gemInfo.maxed ? 'Puncak ★5' : `Hasil ★${gemInfo.nextStars}`}
                </span>
                <span className="text-[9px] text-emerald-300 font-bold">
                  {getGemStatLabel(mainGem.kind, 5, gemInfo.maxed ? 5 : gemInfo.nextStars)}
                </span>
              </div>
            </div>

            {!gemInfo.maxed && (
              <>
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-black/55 px-3 py-2 text-center text-xs">
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">Peluang Sukses</div>
                    <div className="font-display text-lg font-black text-purple-300">{gemInfo.chance}%</div>
                  </div>
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">Biaya Gold</div>
                    <div className={`mt-1 inline-flex items-center gap-1 font-bold ${state.gold >= gemInfo.goldCost ? 'text-amber-200' : 'text-rose-400'}`}>
                      <Coins className="h-3.5 w-3.5" />
                      {gemInfo.goldCost.toLocaleString('id-ID')}g
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-rose-500/80 bg-rose-950/75 px-3 py-2 text-[10px] font-semibold text-rose-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>
                    Wajib tumbal <strong>{GEM_META[mainGem.kind].name} T5 ★{gemInfo.requiredFodderStars}</strong> (bintang sama!).
                    Jika gagal, <strong>kedua batu T5 PECAH &amp; HILANG PERMANEN!</strong>
                  </span>
                </div>

                <button
                  type="button"
                  disabled={eligibleGemFodders.length < 1 || state.gold < gemInfo.goldCost}
                  onClick={handleAscendT5Gem}
                  className="btn-murim-crimson inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl font-display text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Star className="h-4 w-4 fill-current" />
                  Ascend Batu T5 ke ★{gemInfo.nextStars} ({gemInfo.chance}%)
                </button>
              </>
            )}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-400">
            {mode === 'gem' ? 'Belum ada Batu Roh T5 di Tas.' : 'Pilih equipment untuk di-Ascend.'}
          </div>
        )}
      </section>
    </div>
  );
};
