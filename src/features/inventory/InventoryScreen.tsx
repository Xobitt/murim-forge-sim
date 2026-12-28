import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Coins,
  Flame,
  Gem,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  EVENT_MAP,
  GEM_KINDS,
  GEM_META,
  MATERIAL_MAP,
  RARITY_META,
  SET_MAP,
  SETS,
  SLOT_LABELS,
  getEligibleAscensionSacrifices,
  getEnhanceInfo,
  getGemAscensionInfo,
  getGemFuseSuccessRate,
  getGemStatLabel,
  getItemAscensionInfo,
  getItemEffectiveStats,
  getItemMaxEnhance,
  getItemMaxSockets,
  getItemPowerScore,
  getSalvageYield,
  getStarStatMultiplier,
} from '../../core/engine';
import type { GameState, GemKind, MaterialId, RarityId, SetId, SpiritGem } from '../../core/types';
import { ItemCard, ItemIcon, getEnhanceGlowClass } from '../../components/ItemCard';

interface Props {
  state: GameState;
  onToggleLock: (itemId: string) => void;
  onEnhance: (itemId: string, useStabilizer: boolean) => { success: boolean; level: number; milestone: boolean } | null;
  onAscendItem: (
    itemId: string,
    sacrificeIds: string[],
  ) =>
    | { ok: false; error: string }
    | { ok: true; success: boolean; itemName: string; nextStars: number; destroyedCount: number };
  onRollReforge: (itemId: string) => boolean;
  onApplyReforge: (itemId: string, accept: boolean) => void;
  onSocketGem: (itemId: string, gemId: string) => void;
  onUnsocketGem: (itemId: string, gemId: string) => void;
  onFuseGems: (kind: GemKind, tier: number) => { ok: boolean; success: boolean; nextTier: number };
  onFuseAllGems: () => number;
  onAscendGem: (
    gemId: string,
    sacrificeIds: string[],
  ) =>
    | { ok: false; error: string }
    | { ok: true; success: boolean; kind: GemKind; nextStars: number; destroyedCount: number };
  onSalvageOne: (itemId: string) => void;
  onAutoSalvage: () => { count: number };
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

const GEM_TIER_STYLE: Record<number, { border: string; badge: string; glow: string }> = {
  1: { border: 'border-slate-500/70', badge: 'bg-slate-800 text-slate-200', glow: '' },
  2: { border: 'border-sky-400/80', badge: 'bg-sky-900/90 text-sky-200', glow: '' },
  3: {
    border: 'border-purple-400/85',
    badge: 'bg-purple-900/90 text-purple-200',
    glow: 'shadow-[0_0_8px_rgba(192,132,252,0.35)]',
  },
  4: {
    border: 'border-amber-400',
    badge: 'bg-amber-600/90 text-black',
    glow: 'shadow-[0_0_12px_rgba(251,191,36,0.5)]',
  },
  5: {
    border: 'border-rose-400',
    badge: 'bg-gradient-to-r from-rose-600 to-amber-500 text-white',
    glow: 'enhance-glow-15',
  },
};

interface StackedGem {
  key: string;
  kind: GemKind;
  tier: number;
  stars: number;
  count: number;
  ids: string[];
  sampleId: string;
}

const StarRow: React.FC<{ stars: number; size?: 'xs' | 'sm' }> = ({ stars, size = 'xs' }) => {
  if (stars <= 0) return null;
  const isHigh = stars >= 4;
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-bold ${
        size === 'sm' ? 'text-xs' : 'text-[10px]'
      } ${isHigh ? 'text-rose-300 drop-shadow-[0_0_6px_rgba(251,113,133,0.75)]' : 'text-amber-300'}`}
    >
      {'★'.repeat(Math.min(5, stars))}
    </span>
  );
};

const GemTileIcon: React.FC<{
  kind: GemKind;
  tier: number;
  stars?: number;
  count?: number;
  size?: 'sm' | 'md' | 'lg';
}> = ({ kind, tier, stars = 0, count, size = 'md' }) => {
  const meta = GEM_META[kind];
  const st = GEM_TIER_STYLE[tier] ?? GEM_TIER_STYLE[1];
  const box = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-12 w-12';

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded-xl border-2 bg-black/70 p-1 ${box} ${st.border} ${st.glow}`}
    >
      <img src={meta.icon} alt={`${meta.name} T${tier}`} className="h-full w-full object-contain drop-shadow" draggable={false} />
      <span className={`absolute -left-1 -top-1 rounded px-1 py-0.2 text-[8px] font-bold leading-tight ${st.badge}`}>
        T{tier}
      </span>
      {stars > 0 && (
        <span
          className={`absolute -right-1 -top-1 rounded border px-0.5 py-0.2 text-[7px] font-bold leading-tight ${
            stars >= 4
              ? 'border-rose-400 bg-rose-950/95 text-rose-200'
              : 'border-amber-400 bg-black/95 text-amber-300'
          }`}
        >
          ★{stars}
        </span>
      )}
      {count !== undefined && count > 1 && (
        <span className="absolute -bottom-1 -right-1 rounded border border-zinc-600 bg-black/90 px-1 py-0.2 text-[8px] font-bold leading-tight text-amber-200">
          ×{count}
        </span>
      )}
    </div>
  );
};

export const InventoryTab: React.FC<Props> = ({
  state,
  onToggleLock,
  onEnhance,
  onAscendItem,
  onRollReforge,
  onApplyReforge,
  onSocketGem,
  onUnsocketGem,
  onFuseGems,
  onFuseAllGems,
  onAscendGem,
  onSalvageOne,
  onAutoSalvage,
  onToast,
}) => {
  const [rarityFilter, setRarityFilter] = useState<'all' | RarityId>('all');
  const [setFilter, setSetFilter] = useState<'all' | SetId>('all');
  const [selectedId, setSelectedId] = useState<string | null>(state.inventory[0]?.id ?? null);
  const [useStabilizer, setUseStabilizer] = useState(false);
  const [showGemPicker, setShowGemPicker] = useState(false);
  const [selectedSacrifices, setSelectedSacrifices] = useState<string[]>([]);
  const [ascendGemModalId, setAscendGemModalId] = useState<string | null>(null);
  const [dramaBanner, setDramaBanner] = useState<{ kind: 'shatter' | 'ascend'; title: string; subtitle: string } | null>(
    null,
  );

  useEffect(() => {
    if (!dramaBanner) return;
    const t = window.setTimeout(() => setDramaBanner(null), 3600);
    return () => window.clearTimeout(t);
  }, [dramaBanner]);

  // Reset sacrifice selection whenever main item changes
  useEffect(() => {
    setSelectedSacrifices([]);
  }, [selectedId]);

  const event = EVENT_MAP[state.eventId];

  const filtered = useMemo(
    () =>
      state.inventory
        .filter((it) => (rarityFilter === 'all' ? true : it.rarity === rarityFilter))
        .filter((it) => (setFilter === 'all' ? true : it.setId === setFilter))
        .sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a)),
    [rarityFilter, setFilter, state.inventory],
  );

  const selected = filtered.find((i) => i.id === selectedId) ?? state.inventory.find((i) => i.id === selectedId) ?? filtered[0];

  const selectedStars = selected?.stars ?? 0;
  const maxEnhance = selected ? getItemMaxEnhance(selectedStars) : 15;
  const selectedStats = selected ? getItemEffectiveStats(selected) : null;
  const maxSockets = selected ? getItemMaxSockets(selected.rarity) : 0;
  const socketedGems = selected?.gems ?? [];
  const canUseStab = !!selected && selected.enhanceLevel >= 9 && (state.consumables.stabilizer ?? 0) > 0;
  const enhanceInfo = selected ? getEnhanceInfo(selected, useStabilizer && canUseStab) : null;
  const ascendInfo = selected ? getItemAscensionInfo(selected) : null;
  const eligibleSacrifices = useMemo(
    () => (selected ? getEligibleAscensionSacrifices(state.inventory, selected) : []),
    [selected, state.inventory],
  );
  // Keep selectedSacrifices clean if items were removed or locked
  const validSacrifices = useMemo(() => {
    const allowed = new Set(eligibleSacrifices.map((i) => i.id));
    return selectedSacrifices.filter((id) => allowed.has(id));
  }, [eligibleSacrifices, selectedSacrifices]);

  const selectedSet = selected ? SET_MAP[selected.setId] : null;
  const salvageYield = selected ? getSalvageYield(selected, event) : null;

  // Stacked unequipped gems grouped by (kind, tier, stars), sorted Tier desc -> Stars desc -> Kind
  const stackedGems = useMemo<StackedGem[]>(() => {
    const map = new Map<string, StackedGem>();
    state.gems.forEach((g) => {
      const stars = g.stars ?? 0;
      const key = `${g.kind}_${g.tier}_${stars}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.ids.push(g.id);
      } else {
        map.set(key, { key, kind: g.kind, tier: g.tier, stars, count: 1, ids: [g.id], sampleId: g.id });
      }
    });
    return Array.from(map.values()).sort(
      (a, b) =>
        b.tier - a.tier ||
        b.stars - a.stars ||
        GEM_KINDS.indexOf(a.kind) - GEM_KINDS.indexOf(b.kind),
    );
  }, [state.gems]);

  // Eligible 3-of-a-kind fuse chips (stars === 0 only)
  const fuseOptions = useMemo(
    () => stackedGems.filter((s) => s.tier < 5 && s.stars === 0 && s.count >= 3),
    [stackedGems],
  );
  const hasSafeT1Fuse = useMemo(() => fuseOptions.some((o) => o.tier === 1), [fuseOptions]);

  // Active T5 gem modal target
  const modalGem: SpiritGem | null = ascendGemModalId
    ? state.gems.find((g) => g.id === ascendGemModalId) ?? null
    : null;
  const modalGemInfo = modalGem ? getGemAscensionInfo(modalGem) : null;
  const modalGemSacrifices = useMemo(() => {
    if (!modalGem) return [];
    return state.gems
      .filter((g) => g.id !== modalGem.id && g.kind === modalGem.kind && g.tier === 5)
      .sort((a, b) => (a.stars ?? 0) - (b.stars ?? 0));
  }, [modalGem, state.gems]);

  const handleEnhance = () => {
    if (!selected || selected.enhanceLevel >= maxEnhance || !enhanceInfo) return;
    if (state.gold < enhanceInfo.goldCost) {
      onToast('Gold tidak cukup untuk penguatan!', 'crimson');
      return;
    }
    if ((state.materials.enhance_stone ?? 0) < enhanceInfo.stoneCost) {
      onToast('Batu Penguatan tidak cukup!', 'crimson');
      return;
    }
    const res = onEnhance(selected.id, useStabilizer && canUseStab);
    if (!res) return;
    audioEngine.playEnhance(res.success, res.milestone);
    if (res.success) {
      onToast(
        res.milestone
          ? `TEROBOSAN! ${selected.name} mencapai +${res.level}!`
          : `Berhasil! ${selected.name} naik ke +${res.level}.`,
        res.milestone ? 'amber' : 'jade',
      );
    } else {
      onToast('Penguatan gagal (+20% Pity ditambahkan, item aman).', 'crimson');
    }
  };

  const handleAutoPickSacrifices = () => {
    if (!ascendInfo || ascendInfo.maxed) return;
    const picks = eligibleSacrifices.slice(0, ascendInfo.sacrificesNeeded).map((it) => it.id);
    setSelectedSacrifices(picks);
    if (picks.length < ascendInfo.sacrificesNeeded) {
      onToast(`Hanya ada ${picks.length}/${ascendInfo.sacrificesNeeded} tumbal bebas yang cocok.`, 'amber');
    }
  };

  const toggleSacrifice = (id: string) => {
    if (!ascendInfo) return;
    setSelectedSacrifices((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= ascendInfo.sacrificesNeeded) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleExecuteAscendItem = () => {
    if (!selected || !ascendInfo || ascendInfo.maxed) return;
    const res = onAscendItem(selected.id, validSacrifices);
    if (!res.ok) {
      onToast(res.error, 'crimson');
      return;
    }
    setSelectedSacrifices([]);
    if (res.success) {
      audioEngine.playGong('grand');
      setDramaBanner({
        kind: 'ascend',
        title: `ASCENSION SUKSES! ${'★'.repeat(res.nextStars)}`,
        subtitle: `${res.itemName} kini ${'★'.repeat(res.nextStars)}! Batas Enhance terbuka hingga +${getItemMaxEnhance(res.nextStars)}.`,
      });
      onToast(`${res.itemName} naik ke ${'★'.repeat(res.nextStars)}!`, 'amber');
    } else {
      audioEngine.playShatter();
      setSelectedId(null);
      setDramaBanner({
        kind: 'shatter',
        title: 'HANCUR PERMANEN!',
        subtitle: `${res.itemName} beserta ${res.destroyedCount - 1} tumbal & batu socket telah pecah menjadi abu.`,
      });
      onToast(`Ascension gagal! ${res.itemName} & tumbal HANCUR PERMANEN!`, 'crimson');
    }
  };

  const handleAutoSalvage = () => {
    const res = onAutoSalvage();
    if (res.count === 0) onToast('Tidak ada item Common/Rare bebas untuk dilebur.', 'amber');
    else {
      audioEngine.playQuench();
      onToast(`Berhasil melebur ${res.count} item menjadi Ore & Batu Penguatan!`, 'jade');
    }
  };

  const handleSocketFromStack = (stack: StackedGem) => {
    if (!selected || maxSockets === 0) {
      onToast(
        `${GEM_META[stack.kind].name} T${stack.tier}${stack.stars > 0 ? ` ★${stack.stars}` : ''} • ${getGemStatLabel(stack.kind, stack.tier, stack.stars)} (pilih item Epic+ untuk socket)`,
        'amber',
      );
      return;
    }
    if (socketedGems.length >= maxSockets) {
      onToast(`Socket ${selected.name} penuh (${socketedGems.length}/${maxSockets}).`, 'amber');
      return;
    }
    audioEngine.playAnvilClang(2);
    onSocketGem(selected.id, stack.sampleId);
    onToast(
      `${GEM_META[stack.kind].name} T${stack.tier}${stack.stars > 0 ? ` ★${stack.stars}` : ''} (${getGemStatLabel(stack.kind, stack.tier, stack.stars)}) dipasang!`,
      'jade',
    );
    setShowGemPicker(false);
  };

  const handleExecuteAscendGem = () => {
    if (!modalGem || !modalGemInfo || modalGemInfo.maxed) return;
    const sacIds = modalGemSacrifices.slice(0, modalGemInfo.sacrificesNeeded).map((g) => g.id);
    const res = onAscendGem(modalGem.id, sacIds);
    if (!res.ok) {
      onToast(res.error, 'crimson');
      return;
    }
    const meta = GEM_META[res.kind];
    if (res.success) {
      audioEngine.playGong('grand');
      setDramaBanner({
        kind: 'ascend',
        title: `BATU T5 BANGKIT ${'★'.repeat(res.nextStars)}!`,
        subtitle: `${meta.name} T5 meningkat menjadi ${getGemStatLabel(res.kind, 5, res.nextStars)}.`,
      });
      onToast(`${meta.name} T5 naik ke ${'★'.repeat(res.nextStars)}!`, 'amber');
    } else {
      audioEngine.playShatter();
      setAscendGemModalId(null);
      setDramaBanner({
        kind: 'shatter',
        title: 'BATU T5 PECAH!',
        subtitle: `${res.destroyedCount}× ${meta.name} T5 hancur berkeping-keping secara permanen.`,
      });
      onToast(`Ascend gagal! ${res.destroyedCount}× ${meta.name} T5 PECAH PERMANEN!`, 'crimson');
    }
  };

  // Current 15-level bracket progress bar
  const bracketStart =
    selected && selected.enhanceLevel >= maxEnhance
      ? Math.max(0, maxEnhance - 15)
      : selected
        ? Math.floor(selected.enhanceLevel / 15) * 15
        : 0;

  return (
    <div className="relative grid h-full grid-cols-1 gap-2.5 md:grid-cols-[1fr_310px] lg:grid-cols-[1fr_385px] min-h-0">
      {/* Dramatic Shatter / Ascension Banner */}
      {dramaBanner && (
        <button
          type="button"
          onClick={() => setDramaBanner(null)}
          className={`pointer-events-auto absolute left-1/2 top-2 z-40 w-[min(92vw,460px)] -translate-x-1/2 rounded-2xl border-2 px-4 py-2.5 text-center shadow-2xl backdrop-blur-md transition-all ${
            dramaBanner.kind === 'shatter'
              ? 'border-rose-500 bg-rose-950/92 text-rose-100 shadow-[0_0_28px_rgba(244,63,94,0.65)] animate-pulse'
              : 'border-amber-400 bg-amber-950/90 text-amber-100 shadow-[0_0_28px_rgba(251,191,36,0.6)]'
          }`}
        >
          <div className="font-display text-sm font-black tracking-wide">{dramaBanner.title}</div>
          <div className="text-[11px] opacity-90">{dramaBanner.subtitle}</div>
        </button>
      )}

      {/* Left: Filters + Grid + Stacked Spirit Gem Bag */}
      <section className="obsidian-glass flex flex-col gap-2 overflow-hidden rounded-2xl border border-amber-500/20 p-2.5 min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {(['all', 'common', 'rare', 'epic', 'legendary', 'mythic'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRarityFilter(r)}
                className={`rounded-lg border px-2 py-1 text-[9px] lg:text-[10px] font-semibold uppercase ${
                  rarityFilter === r
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700/70 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {r === 'all' ? `Semua (${state.inventory.length})` : r}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={setFilter}
              onChange={(e) => setSetFilter(e.target.value as 'all' | SetId)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-200 outline-none"
            >
              <option value="all">Semua Set</option>
              {SETS.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAutoSalvage}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2 text-[10px] font-semibold text-rose-200 hover:bg-rose-900/60"
            >
              <Trash2 className="h-3 w-3" />
              Lebur C/R
            </button>
          </div>
        </div>

        {/* Item Grid */}
        {filtered.length > 0 ? (
          <div className="grid flex-1 grid-cols-2 content-start gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 min-h-0">
            {filtered.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                selected={selected?.id === item.id}
                onClick={() => setSelectedId(item.id)}
                footer={
                  <div className="mt-1 flex items-center justify-center gap-1 text-[10px] font-semibold text-zinc-400">
                    <span>CP <span className="text-amber-300">{getItemPowerScore(item)}</span></span>
                    {(item.gems?.length ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-0.5">
                        {item.gems!.slice(0, 2).map((g) => (
                          <img key={g.id} src={GEM_META[g.kind].icon} alt={g.kind} className="h-3.5 w-3.5 object-contain" />
                        ))}
                      </span>
                    )}
                  </div>
                }
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">
            Inventori kosong untuk filter ini.
          </div>
        )}

        {/* Stacked Spirit Gem Bag & Risky Fuse Controls */}
        <div className="shrink-0 space-y-1.5 rounded-xl border border-emerald-500/30 bg-black/55 p-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
              <Gem className="h-3.5 w-3.5" />
              Tas Batu Roh ({state.gems.length})
              <span className="text-[9px] font-normal text-zinc-400">• Klik T5 utk Ascend</span>
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {fuseOptions.map((opt) => {
                const rate = getGemFuseSuccessRate(opt.tier);
                const risky = opt.tier >= 2;
                return (
                  <button
                    key={`fuse_${opt.key}`}
                    type="button"
                    onClick={() => {
                      const res = onFuseGems(opt.kind, opt.tier);
                      if (!res.ok) return;
                      if (res.success) {
                        audioEngine.playGong('medium');
                        onToast(`Fuse berhasil! 3× ${GEM_META[opt.kind].name} T${opt.tier} → T${res.nextTier}`, 'jade');
                      } else {
                        audioEngine.playShatter();
                        setDramaBanner({
                          kind: 'shatter',
                          title: 'FUSE BATU PECAH!',
                          subtitle: `3× ${GEM_META[opt.kind].name} T${opt.tier} hancur gagal naik ke T${res.nextTier}.`,
                        });
                        onToast(`Fuse gagal! 3× ${GEM_META[opt.kind].name} T${opt.tier} pecah!`, 'crimson');
                      }
                    }}
                    title={risky ? `Peluang ${rate}% — Risiko Pecah permanen jika gagal` : 'Aman 100%'}
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-bold ${
                      risky
                        ? 'border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900/70'
                        : 'border-amber-400/55 bg-amber-950/60 text-amber-200 hover:bg-amber-800/70'
                    }`}
                  >
                    <img src={GEM_META[opt.kind].icon} alt={opt.kind} className="h-3.5 w-3.5 object-contain" />
                    <span>3× T{opt.tier}→T{opt.tier + 1}</span>
                    <span className={risky ? 'text-rose-300' : 'text-emerald-300'}>{rate}%</span>
                    {risky && <span className="hidden sm:inline text-[8px] text-amber-300">Risiko Pecah</span>}
                  </button>
                );
              })}
              {hasSafeT1Fuse && (
                <button
                  type="button"
                  onClick={() => {
                    const count = onFuseAllGems();
                    if (count > 0) {
                      audioEngine.playGong('grand');
                      onToast(`Fuse Semua (Aman T1→T2) selesai! ${count}× naik ke T2.`, 'amber');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-amber-500 to-orange-500 px-2 py-0.5 text-[9px] font-bold text-black hover:brightness-110"
                >
                  <Sparkles className="h-3 w-3" />
                  Fuse Semua (Aman T1→T2)
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 pt-1">
            {stackedGems.length === 0 ? (
              <span className="text-[10px] text-zinc-500">Belum ada Batu Roh bebas. Dapatkan dari Raid / Peti Relik.</span>
            ) : (
              stackedGems.map((stack) => {
                const meta = GEM_META[stack.kind];
                const statText = getGemStatLabel(stack.kind, stack.tier, stack.stars);
                return (
                  <button
                    key={stack.key}
                    type="button"
                    onClick={() => {
                      if (stack.tier === 5) {
                        setAscendGemModalId(stack.sampleId);
                      } else {
                        handleSocketFromStack(stack);
                      }
                    }}
                    title={`${meta.name} T${stack.tier}${stack.stars > 0 ? ` ★${stack.stars}` : ''} • ${statText}${
                      stack.tier === 5 ? ' — Ketuk untuk Ascend / Pasang' : selected && maxSockets > 0 ? ' — Ketuk untuk pasang' : ''
                    }`}
                    className="group relative flex shrink-0 flex-col items-center gap-0.5 transition-transform hover:scale-105 active:scale-95"
                  >
                    <GemTileIcon kind={stack.kind} tier={stack.tier} stars={stack.stars} count={stack.count} size="md" />
                    <span className="text-[8px] font-semibold" style={{ color: meta.color }}>
                      {meta.name}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Right: Inspector, Reforge Compare, Sockets, Enhance +90, Star Ascension & Set */}
      <aside className="obsidian-glass flex flex-col gap-2 overflow-y-auto rounded-2xl border border-amber-500/25 p-3 min-h-0">
        {selected && selectedStats && enhanceInfo && ascendInfo && selectedSet ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`relative h-13 w-13 shrink-0 rounded-xl border-2 bg-black/60 p-1 ${RARITY_META[selected.rarity].border} ${getEnhanceGlowClass(selected.enhanceLevel)}`}
                >
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1 font-display text-sm font-bold text-[#f2ece1]">
                    <span>{selected.name}</span>
                    {selected.enhanceLevel > 0 && <span className="text-amber-300">+{selected.enhanceLevel}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                    <span style={{ color: RARITY_META[selected.rarity].color }}>{RARITY_META[selected.rarity].label}</span>
                    <span>· {SLOT_LABELS[selected.slot]} · T{selected.tier}</span>
                    <StarRow stars={selectedStars} size="sm" />
                  </div>
                  <div className="text-[11px] font-bold text-amber-300">
                    CP: {getItemPowerScore(selected)}
                    {selectedStars > 0 && (
                      <span className="ml-1.5 text-[9px] font-semibold text-rose-300">
                        (Stat +{Math.round((getStarStatMultiplier(selectedStars) - 1) * 100)}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleLock(selected.id)}
                className={`flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border ${
                  selected.locked
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-zinc-700 bg-zinc-900/60 text-zinc-400'
                }`}
              >
                {selected.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              </button>
            </div>

            {/* Stats & Reforge Lama vs Baru */}
            <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-black/45 p-2.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold uppercase tracking-wider text-zinc-400">Statistik</span>
                <button
                  type="button"
                  onClick={() => {
                    if (onRollReforge(selected.id)) {
                      audioEngine.playAnvilClang(1);
                      onToast('Sub-stat baru siap dibandingkan!', 'jade');
                    } else {
                      onToast('Butuh 1 Reforge Essence (atau 2 Batu+) + 120g.', 'crimson');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/70 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 hover:bg-emerald-900/60"
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  Reforge ({state.consumables.reforgeCrystal ?? 0})
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                {selectedStats.atk > 0 && <StatRow label="ATK" value={`+${selectedStats.atk}`} />}
                {selectedStats.def > 0 && <StatRow label="DEF" value={`+${selectedStats.def}`} />}
                {selectedStats.hp > 0 && <StatRow label="HP" value={`+${selectedStats.hp}`} />}
                {selectedStats.crit > 0 && <StatRow label="CRIT" value={`+${selectedStats.crit}%`} />}
                {selectedStats.spd > 0 && <StatRow label="SPD" value={`+${selectedStats.spd}`} />}
                {selectedStats.bossDmg > 0 && <StatRow label="Boss" value={`+${selectedStats.bossDmg}%`} accent />}
                {selectedStats.lifesteal > 0 && <StatRow label="Steal" value={`+${selectedStats.lifesteal}%`} accent />}
              </div>

              {selected.pendingReforge && (
                <div className="space-y-1.5 rounded-lg border border-emerald-400/50 bg-emerald-950/25 p-2">
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <div className="mb-0.5 font-bold text-zinc-400">Sub-Stat Lama</div>
                      {(selected.subStats ?? []).map((s, i) => (
                        <div key={i} className="text-zinc-300">{s.label} +{s.value}{s.suffix}</div>
                      ))}
                    </div>
                    <div>
                      <div className="mb-0.5 font-bold text-emerald-300">Sub-Stat Baru</div>
                      {selected.pendingReforge.map((s, i) => (
                        <div key={i} className="font-bold text-emerald-200">{s.label} +{s.value}{s.suffix}</div>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onApplyReforge(selected.id, false)}
                      className="inline-flex min-h-[30px] items-center justify-center gap-1 rounded bg-zinc-800 text-[10px] font-bold text-zinc-200"
                    >
                      <X className="h-3 w-3" /> Batalkan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyReforge(selected.id, true);
                        onToast('Sub-stat baru disimpan!', 'jade');
                      }}
                      className="inline-flex min-h-[30px] items-center justify-center gap-1 rounded bg-emerald-500 text-[10px] font-bold text-black"
                    >
                      <Check className="h-3 w-3" /> Simpan Baru
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Spirit Gem Sockets */}
            {maxSockets > 0 && (
              <div className="rounded-xl border border-emerald-500/30 bg-black/45 p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold text-emerald-300">
                  <span className="inline-flex items-center gap-1">
                    <Gem className="h-3 w-3" />
                    Socket Batu Roh ({socketedGems.length}/{maxSockets})
                  </span>
                  <span className="font-normal text-zinc-400">Ketuk slot kosong</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {Array.from({ length: maxSockets }, (_, idx) => {
                    const g = socketedGems[idx];
                    return g ? (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          onUnsocketGem(selected.id, g.id);
                          onToast(`${GEM_META[g.kind].name} T${g.tier} dilepas.`, 'amber');
                        }}
                        title={`Lepas ${GEM_META[g.kind].name} T${g.tier}`}
                        className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[10px] hover:brightness-110"
                        style={{
                          color: GEM_META[g.kind].color,
                          borderColor: `${GEM_META[g.kind].color}77`,
                          backgroundColor: GEM_META[g.kind].bg,
                        }}
                      >
                        <GemTileIcon kind={g.kind} tier={g.tier} stars={g.stars ?? 0} size="sm" />
                        <div className="min-w-0 leading-tight">
                          <div className="truncate font-bold">{GEM_META[g.kind].name} (×)</div>
                          <div className="truncate text-[9px] text-zinc-200">{getGemStatLabel(g.kind, g.tier, g.stars ?? 0)}</div>
                        </div>
                      </button>
                    ) : (
                      <button
                        key={`empty_${idx}`}
                        type="button"
                        onClick={() => setShowGemPicker(true)}
                        className="flex min-h-[46px] items-center justify-center gap-1 rounded-lg border border-dashed border-emerald-500/45 bg-black/40 text-[10px] font-semibold text-emerald-300/80 hover:border-emerald-400 hover:bg-emerald-950/30"
                      >
                        <Gem className="h-3.5 w-3.5" />
                        Slot Kosong +
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Dynamic Enhancement (+0 .. +maxEnhance up to +90) */}
            <div className="rounded-xl border border-amber-500/35 bg-gradient-to-b from-amber-950/25 to-black/50 p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-amber-300">
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3.5 w-3.5" />
                  Penguatan ({selected.enhanceLevel}/{maxEnhance})
                </span>
                <span className="text-[10px] font-normal text-zinc-400">
                  {selected.enhanceLevel < 5 ? 'Aman 100%' : 'Anti-Pecah'}
                </span>
              </div>

              <div className="mb-1.5 flex items-center gap-0.5">
                {Array.from({ length: 15 }, (_, idx) => {
                  const lv = bracketStart + idx + 1;
                  const active = selected.enhanceLevel >= lv;
                  const milestone = lv === 5 || lv === 10 || lv % 15 === 0;
                  return (
                    <div
                      key={lv}
                      className={`h-1.5 flex-1 rounded-sm ${
                        active
                          ? lv >= 15
                            ? 'bg-rose-400'
                            : lv >= 10
                              ? 'bg-emerald-400'
                              : lv >= 5
                                ? 'bg-amber-400'
                                : 'bg-sky-400'
                          : milestone
                            ? 'border border-amber-500/40 bg-amber-900/60'
                            : 'bg-zinc-800'
                      }`}
                    />
                  );
                })}
              </div>
              {maxEnhance > 15 && (
                <div className="mb-1 flex justify-between text-[9px] text-zinc-400">
                  <span>+{bracketStart}</span>
                  <span>Bracket ★{selectedStars} (Maks +{maxEnhance})</span>
                  <span>+{bracketStart + 15}</span>
                </div>
              )}

              {selected.enhanceLevel < maxEnhance ? (
                <>
                  <div className="mb-1.5 grid grid-cols-2 gap-1.5 text-[10px]">
                    <div className="rounded-lg bg-black/50 px-2 py-1">
                      Peluang:{' '}
                      <strong className={enhanceInfo.effectiveChance >= 80 ? 'text-emerald-300' : 'text-amber-300'}>
                        {enhanceInfo.effectiveChance}%
                      </strong>
                    </div>
                    <div className="rounded-lg bg-black/50 px-2 py-1 text-right text-zinc-300">
                      +{selected.enhanceLevel} → +{enhanceInfo.nextLevel}
                    </div>
                  </div>
                  {enhanceInfo.stabilizerAllowed && (
                    <label className="mb-1.5 flex cursor-pointer items-center justify-between rounded-lg border border-sky-500/35 bg-sky-950/30 px-2 py-1 text-[10px] text-sky-200">
                      <span className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={useStabilizer && canUseStab}
                          disabled={!canUseStab}
                          onChange={(e) => setUseStabilizer(e.target.checked)}
                          className="accent-sky-400"
                        />
                        Batu Stabilizer (+20%)
                      </span>
                      <strong>{state.consumables.stabilizer ?? 0}</strong>
                    </label>
                  )}
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-200">
                    <span className="inline-flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5 text-amber-400" />
                      {enhanceInfo.goldCost.toLocaleString('id-ID')}g
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <img src={MATERIAL_MAP.enhance_stone.icon} alt="Batu+" className="h-4 w-4" />
                      {enhanceInfo.stoneCost} ({state.materials.enhance_stone ?? 0})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleEnhance}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-500 text-xs font-bold text-black shadow-lg hover:brightness-110"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Perkuat ke +{enhanceInfo.nextLevel}
                  </button>
                </>
              ) : selectedStars < 5 ? (
                <div className="rounded-lg border border-amber-400/50 bg-rose-950/45 px-2 py-1.5 text-center text-[10px] font-bold text-amber-200">
                  Batas +{maxEnhance} tercapai! Naikkan Bintang di bawah untuk membuka +{maxEnhance + 15}.
                </div>
              ) : (
                <div className="rounded-lg border border-amber-400/50 bg-rose-950/50 py-2 text-center text-xs font-bold text-amber-200">
                  ★ LEVEL PUNCAK +90!
                </div>
              )}
            </div>

            {/* High-Stakes Star Ascension Panel (★0 -> ★5) */}
            <div className="space-y-2 rounded-xl border border-rose-500/45 bg-gradient-to-b from-rose-950/35 to-black/60 p-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-200">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  Naikkan Bintang (Ascension)
                </span>
                <span className="text-[10px] font-bold text-amber-300">
                  ★{selectedStars} {ascendInfo.maxed ? 'MAX' : `→ ★${ascendInfo.nextStars}`}
                </span>
              </div>

              {ascendInfo.maxed ? (
                <div className="rounded-lg border border-rose-400/40 bg-rose-950/40 py-2 text-center text-[11px] font-bold text-rose-200">
                  ★★★★★ Ascension Maksimum (+250% Stat, Cap +90)
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <div className="rounded-lg bg-black/50 px-2 py-1">
                      Stat:{' '}
                      <strong className="text-emerald-300">
                        +{Math.round((getStarStatMultiplier(selectedStars) - 1) * 100)}% → +
                        {Math.round((getStarStatMultiplier(ascendInfo.nextStars) - 1) * 100)}%
                      </strong>
                    </div>
                    <div className="rounded-lg bg-black/50 px-2 py-1 text-right">
                      Cap: <strong className="text-amber-300">+{maxEnhance} → +{maxEnhance + 15}</strong>
                    </div>
                    <div className="rounded-lg bg-black/50 px-2 py-1">
                      Peluang: <strong className="text-rose-300">{ascendInfo.chance}%</strong>
                    </div>
                    <div className="rounded-lg bg-black/50 px-2 py-1 text-right">
                      Tumbal:{' '}
                      <strong className={validSacrifices.length === ascendInfo.sacrificesNeeded ? 'text-emerald-300' : 'text-amber-300'}>
                        {validSacrifices.length}/{ascendInfo.sacrificesNeeded}
                      </strong>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-zinc-200">
                    <span className="inline-flex items-center gap-1">
                      <Coins className="h-3 w-3 text-amber-400" />
                      {ascendInfo.goldCost.toLocaleString('id-ID')}g
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <img src={MATERIAL_MAP.enhance_stone.icon} alt="Batu+" className="h-3.5 w-3.5" />
                      {ascendInfo.stoneCost} ({state.materials.enhance_stone ?? 0})
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] text-zinc-400">
                      Tumbal: {SLOT_LABELS[selected.slot]} {RARITY_META[selected.rarity].label} (bebas & terbuka)
                    </span>
                    <button
                      type="button"
                      onClick={handleAutoPickSacrifices}
                      className="shrink-0 rounded border border-amber-400/50 bg-amber-950/60 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 hover:bg-amber-800/60"
                    >
                      Pilih Tumbal Otomatis
                    </button>
                  </div>

                  {eligibleSacrifices.length > 0 ? (
                    <div className="max-h-24 space-y-1 overflow-y-auto pr-0.5">
                      {eligibleSacrifices.map((sac) => {
                        const checked = validSacrifices.includes(sac.id);
                        return (
                          <button
                            key={sac.id}
                            type="button"
                            onClick={() => toggleSacrifice(sac.id)}
                            className={`flex w-full items-center justify-between rounded-lg border px-2 py-1 text-[10px] ${
                              checked
                                ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                                : 'border-zinc-800 bg-black/45 text-zinc-300 hover:border-zinc-600'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span
                                className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                  checked ? 'border-amber-400 bg-amber-400 text-black' : 'border-zinc-600'
                                }`}
                              >
                                {checked && <Check className="h-2.5 w-2.5" />}
                              </span>
                              <span className="truncate">{sac.name}</span>
                              {sac.enhanceLevel > 0 && <span className="text-amber-300">+{sac.enhanceLevel}</span>}
                              <StarRow stars={sac.stars ?? 0} />
                            </span>
                            <span className="shrink-0 text-[9px] text-zinc-400">CP {getItemPowerScore(sac)}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-zinc-700 bg-black/40 px-2 py-1.5 text-center text-[9px] text-zinc-500">
                      Tidak ada duplikat {SLOT_LABELS[selected.slot]} {RARITY_META[selected.rarity].label} yang bebas.
                    </div>
                  )}

                  {/* Explicit Red Permanent Destruction Warning */}
                  <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/80 bg-rose-950/70 px-2 py-1.5 text-[10px] font-semibold text-rose-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                    <span>
                      Peringatan: Jika gagal, item utama + seluruh tumbal + batu yang masih terpasang akan HANCUR PERMANEN!
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={validSacrifices.length !== ascendInfo.sacrificesNeeded}
                    onClick={handleExecuteAscendItem}
                    className={`inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold shadow-lg ${
                      validSacrifices.length === ascendInfo.sacrificesNeeded
                        ? 'bg-gradient-to-r from-rose-600 via-orange-500 to-amber-500 text-white hover:brightness-110'
                        : 'cursor-not-allowed bg-zinc-800 text-zinc-500'
                    }`}
                  >
                    <Star className="h-3.5 w-3.5 fill-current" />
                    Naikkan ke ★{ascendInfo.nextStars} ({ascendInfo.chance}%)
                  </button>
                </>
              )}
            </div>

            <div className="rounded-xl border border-zinc-800 bg-black/45 p-2">
              <div className="mb-1 flex items-center gap-1 text-[11px] font-bold" style={{ color: selectedSet.color }}>
                <ShieldCheck className="h-3.5 w-3.5" />
                Set {selectedSet.name}
              </div>
              <div className="space-y-0.5 text-[10px]">
                {selectedSet.bonuses.map((b) => (
                  <div key={b.pieces} className="flex items-center gap-1.5 text-zinc-300">
                    <span className="rounded bg-zinc-800 px-1 py-0.2 font-bold text-amber-300">{b.pieces}pc</span>
                    <span>{b.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {!selected.locked && !selected.equippedBy && salvageYield && (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playQuench();
                  onSalvageOne(selected.id);
                  setSelectedId(null);
                }}
                className="flex min-h-[36px] items-center justify-between rounded-xl border border-rose-500/35 bg-rose-950/25 px-3 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/40"
              >
                <span className="inline-flex items-center gap-1">
                  <Trash2 className="h-3.5 w-3.5" /> Lebur
                </span>
                <span className="text-[10px] text-zinc-300">
                  {(Object.entries(salvageYield) as [MaterialId, number][])
                    .map(([k, v]) => `+${v} ${MATERIAL_MAP[k].shortName}`)
                    .join(' · ')}
                </span>
              </button>
            )}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">Pilih item untuk detail.</div>
        )}
      </aside>

      {/* Modal Pilih Batu Roh untuk Socket */}
      {showGemPicker && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="obsidian-glass w-full max-w-md rounded-2xl border border-emerald-500/45 p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-emerald-200">Pilih Batu Roh</h3>
                <p className="text-[10px] text-zinc-400">
                  Pasang ke {selected.name} ({socketedGems.length}/{maxSockets} slot)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGemPicker(false)}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {stackedGems.map((stack) => {
                const meta = GEM_META[stack.kind];
                return (
                  <button
                    key={stack.key}
                    type="button"
                    onClick={() => handleSocketFromStack(stack)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-black/55 p-2 text-left hover:border-emerald-400/70 hover:bg-emerald-950/25"
                  >
                    <div className="flex items-center gap-3">
                      <GemTileIcon kind={stack.kind} tier={stack.tier} stars={stack.stars} count={stack.count} size="md" />
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: meta.color }}>
                          <span>{meta.name} T{stack.tier}</span>
                          <StarRow stars={stack.stars} />
                        </div>
                        <div className="text-[11px] text-zinc-200">
                          {getGemStatLabel(stack.kind, stack.tier, stack.stars)}
                        </div>
                      </div>
                    </div>
                    <span className="rounded-lg bg-emerald-600/90 px-2.5 py-1 text-[10px] font-bold text-black">
                      Pasang
                    </span>
                  </button>
                );
              })}
              {stackedGems.length === 0 && (
                <div className="py-8 text-center text-xs text-zinc-500">Tidak ada Batu Roh tersedia di Tas.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Ascend Batu Roh T5 (★0 -> ★5) */}
      {modalGem && modalGemInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm">
          <div className="obsidian-glass w-full max-w-md space-y-3 rounded-2xl border border-rose-500/60 p-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <GemTileIcon kind={modalGem.kind} tier={5} stars={modalGem.stars ?? 0} size="lg" />
                <div>
                  <h3 className="font-display text-sm font-bold" style={{ color: GEM_META[modalGem.kind].color }}>
                    Ascend {GEM_META[modalGem.kind].name} T5
                  </h3>
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                    <span>{modalGemInfo.maxed ? 'MAX' : `★${modalGemInfo.currentStars} → ★${modalGemInfo.nextStars}`}</span>
                    <StarRow stars={modalGem.stars ?? 0} size="sm" />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAscendGemModalId(null)}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalGemInfo.maxed ? (
              <div className="rounded-xl border border-amber-400/40 bg-amber-950/35 p-3 text-center text-xs font-bold text-amber-200">
                ★★★★★ Batu T5 sudah mencapai Ascension maksimum!
                <div className="mt-1 text-[11px] font-normal text-zinc-200">
                  Stat: {getGemStatLabel(modalGem.kind, 5, modalGem.stars ?? 0)}
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-black/50 p-2.5 text-[11px]">
                  <div>
                    <div className="text-[9px] uppercase text-zinc-400">Stat Sekarang (★{modalGemInfo.currentStars})</div>
                    <div className="font-bold text-zinc-200">
                      {getGemStatLabel(modalGem.kind, 5, modalGemInfo.currentStars)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-amber-300">
                      Bintang Berikutnya (★{modalGemInfo.nextStars})
                    </div>
                    <div className="font-bold text-emerald-300">
                      {getGemStatLabel(modalGem.kind, 5, modalGemInfo.nextStars)}
                    </div>
                  </div>
                  <div>
                    Tumbal T5 {GEM_META[modalGem.kind].name}:{' '}
                    <strong
                      className={
                        modalGemSacrifices.length >= modalGemInfo.sacrificesNeeded ? 'text-emerald-300' : 'text-rose-300'
                      }
                    >
                      {Math.min(modalGemSacrifices.length, modalGemInfo.sacrificesNeeded)}/{modalGemInfo.sacrificesNeeded}
                    </strong>
                    <span className="text-[9px] text-zinc-400"> (milik {modalGemSacrifices.length})</span>
                  </div>
                  <div className="text-right">
                    Peluang: <strong className="text-rose-300">{modalGemInfo.chance}%</strong>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-zinc-200">
                  <span className="inline-flex items-center gap-1">
                    <Coins className="h-3.5 w-3.5 text-amber-400" />
                    Biaya: {modalGemInfo.goldCost.toLocaleString('id-ID')}g
                  </span>
                  <span className="text-[10px] text-zinc-400">Pengali +35% stat / bintang</span>
                </div>

                <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/80 bg-rose-950/75 px-2.5 py-2 text-[10px] font-semibold text-rose-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <span>
                    Peringatan: Jika gagal, Batu T5 utama dan semua batu tumbal akan PECAH &amp; HILANG PERMANEN!
                  </span>
                </div>

                <button
                  type="button"
                  disabled={
                    modalGemSacrifices.length < modalGemInfo.sacrificesNeeded || state.gold < modalGemInfo.goldCost
                  }
                  onClick={handleExecuteAscendGem}
                  className={`inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold shadow-lg ${
                    modalGemSacrifices.length >= modalGemInfo.sacrificesNeeded && state.gold >= modalGemInfo.goldCost
                      ? 'bg-gradient-to-r from-rose-600 via-purple-600 to-amber-500 text-white hover:brightness-110'
                      : 'cursor-not-allowed bg-zinc-800 text-zinc-500'
                  }`}
                >
                  <Star className="h-3.5 w-3.5 fill-current" />
                  Ascend ke ★{modalGemInfo.nextStars} ({modalGemInfo.chance}%)
                </button>
              </>
            )}

            {selected && maxSockets > 0 && socketedGems.length < maxSockets && (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playAnvilClang(2);
                  onSocketGem(selected.id, modalGem.id);
                  onToast(
                    `${GEM_META[modalGem.kind].name} T5${(modalGem.stars ?? 0) > 0 ? ` ★${modalGem.stars}` : ''} dipasang ke ${selected.name}!`,
                    'jade',
                  );
                  setAscendGemModalId(null);
                }}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-950/45 text-xs font-bold text-emerald-200 hover:bg-emerald-900/60"
              >
                <Gem className="h-3.5 w-3.5" />
                Pasang ke {selected.name} ({socketedGems.length}/{maxSockets})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const StatRow: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className="flex items-center justify-between rounded bg-zinc-900/60 px-1.5 py-0.5">
    <span className="text-zinc-400">{label}</span>
    <span className={`font-bold ${accent ? 'text-emerald-300' : 'text-zinc-100'}`}>{value}</span>
  </div>
);
