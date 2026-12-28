import React, { useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Flame,
  Gem,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
  getEnhanceInfo,
  getItemEffectiveStats,
  getItemMaxSockets,
  getItemPowerScore,
  getSalvageYield,
} from '../../core/engine';
import type { GameState, GemKind, MaterialId, RarityId, SetId } from '../../core/types';
import { ItemCard, ItemIcon, getEnhanceGlowClass } from '../../components/ItemCard';

interface Props {
  state: GameState;
  onToggleLock: (itemId: string) => void;
  onEnhance: (itemId: string, useStabilizer: boolean) => { success: boolean; level: number; milestone: boolean } | null;
  onRollReforge: (itemId: string) => boolean;
  onApplyReforge: (itemId: string, accept: boolean) => void;
  onSocketGem: (itemId: string, gemId: string) => void;
  onUnsocketGem: (itemId: string, gemId: string) => void;
  onFuseGems: (kind: GemKind, tier: number) => boolean;
  onFuseAllGems: () => number;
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
  count: number;
  sampleId: string;
}

const GemTileIcon: React.FC<{
  kind: GemKind;
  tier: number;
  count?: number;
  size?: 'sm' | 'md' | 'lg';
}> = ({ kind, tier, count, size = 'md' }) => {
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
      {count !== undefined && count > 1 && (
        <span className="absolute -bottom-1 -right-1 rounded bg-black/90 border border-zinc-600 px-1 py-0.2 text-[8px] font-bold text-amber-200 leading-tight">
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
  onRollReforge,
  onApplyReforge,
  onSocketGem,
  onUnsocketGem,
  onFuseGems,
  onFuseAllGems,
  onSalvageOne,
  onAutoSalvage,
  onToast,
}) => {
  const [rarityFilter, setRarityFilter] = useState<'all' | RarityId>('all');
  const [setFilter, setSetFilter] = useState<'all' | SetId>('all');
  const [selectedId, setSelectedId] = useState<string | null>(state.inventory[0]?.id ?? null);
  const [useStabilizer, setUseStabilizer] = useState(false);
  const [showGemPicker, setShowGemPicker] = useState(false);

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

  const selectedStats = selected ? getItemEffectiveStats(selected) : null;
  const maxSockets = selected ? getItemMaxSockets(selected.rarity) : 0;
  const socketedGems = selected?.gems ?? [];
  const canUseStab = !!selected && selected.enhanceLevel >= 9 && (state.consumables.stabilizer ?? 0) > 0;
  const enhanceInfo = selected ? getEnhanceInfo(selected, useStabilizer && canUseStab) : null;
  const selectedSet = selected ? SET_MAP[selected.setId] : null;
  const salvageYield = selected ? getSalvageYield(selected, event) : null;

  // Stacked unequipped gems sorted Tier desc (T5 -> T1), then GEM_KINDS order
  const stackedGems = useMemo<StackedGem[]>(() => {
    const map = new Map<string, StackedGem>();
    state.gems.forEach((g) => {
      const key = `${g.kind}_${g.tier}`;
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { key, kind: g.kind, tier: g.tier, count: 1, sampleId: g.id });
    });
    return Array.from(map.values()).sort(
      (a, b) => b.tier - a.tier || GEM_KINDS.indexOf(a.kind) - GEM_KINDS.indexOf(b.kind),
    );
  }, [state.gems]);

  // Eligible 3-of-a-kind fuse chips
  const fuseOptions = useMemo(
    () => stackedGems.filter((s) => s.tier < 5 && s.count >= 3),
    [stackedGems],
  );

  const handleEnhance = () => {
    if (!selected || selected.enhanceLevel >= 15 || !enhanceInfo) return;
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
      onToast(`${GEM_META[stack.kind].name} T${stack.tier} • ${GEM_META[stack.kind].statLabel(stack.tier)} (pilih item Epic+ untuk socket)`, 'amber');
      return;
    }
    if (socketedGems.length >= maxSockets) {
      onToast(`Socket ${selected.name} penuh (${socketedGems.length}/${maxSockets}).`, 'amber');
      return;
    }
    audioEngine.playAnvilClang(2);
    onSocketGem(selected.id, stack.sampleId);
    onToast(`${GEM_META[stack.kind].name} T${stack.tier} (${GEM_META[stack.kind].statLabel(stack.tier)}) dipasang!`, 'jade');
    setShowGemPicker(false);
  };

  return (
    <div className="grid h-full grid-cols-1 gap-2.5 md:grid-cols-[1fr_300px] lg:grid-cols-[1fr_370px] min-h-0">
      {/* Left: Filters + Grid + Stacked Spirit Gem Bag */}
      <section className="obsidian-glass flex flex-col rounded-2xl border border-amber-500/20 p-2.5 min-h-0 overflow-hidden gap-2">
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
          <div className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 min-h-0 content-start">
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

        {/* Stacked Spirit Gem Bag & Fuse Controls */}
        <div className="rounded-xl border border-emerald-500/30 bg-black/55 p-2 shrink-0 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
              <Gem className="h-3.5 w-3.5" />
              Tas Batu Roh ({state.gems.length})
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {fuseOptions.map((opt) => (
                <button
                  key={`fuse_${opt.key}`}
                  type="button"
                  onClick={() => {
                    if (onFuseGems(opt.kind, opt.tier)) {
                      audioEngine.playGong('medium');
                      onToast(`Fuse berhasil! 3× ${GEM_META[opt.kind].name} T${opt.tier} → T${opt.tier + 1}`, 'jade');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-400/55 bg-amber-950/60 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 hover:bg-amber-800/70"
                >
                  <img src={GEM_META[opt.kind].icon} alt={opt.kind} className="h-3.5 w-3.5 object-contain" />
                  <span>3× T{opt.tier}→T{opt.tier + 1}</span>
                </button>
              ))}
              {fuseOptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const count = onFuseAllGems();
                    if (count > 0) {
                      audioEngine.playGong('grand');
                      onToast(`Fuse Semua selesai! ${count}× Batu Roh naik Tier!`, 'amber');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-amber-500 to-orange-500 px-2 py-0.5 text-[9px] font-bold text-black hover:brightness-110"
                >
                  <Sparkles className="h-3 w-3" />
                  Fuse Semua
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
                const statText = meta.statLabel(stack.tier);
                return (
                  <button
                    key={stack.key}
                    type="button"
                    onClick={() => handleSocketFromStack(stack)}
                    title={`${meta.name} T${stack.tier} • ${statText}${selected && maxSockets > 0 ? ' — Ketuk untuk pasang' : ''}`}
                    className="group relative flex flex-col items-center gap-0.5 shrink-0 transition-transform hover:scale-105 active:scale-95"
                  >
                    <GemTileIcon kind={stack.kind} tier={stack.tier} count={stack.count} size="md" />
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

      {/* Right: Inspector, Reforge Compare, Sockets, Enhance +15 & Set */}
      <aside className="obsidian-glass flex flex-col gap-2 rounded-2xl border border-amber-500/25 p-3 min-h-0 overflow-y-auto">
        {selected && selectedStats && enhanceInfo && selectedSet ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`relative h-13 w-13 shrink-0 rounded-xl border-2 bg-black/60 p-1 ${RARITY_META[selected.rarity].border} ${getEnhanceGlowClass(selected.enhanceLevel)}`}
                >
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full" />
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-[#f2ece1]">
                    {selected.name}
                    {selected.enhanceLevel > 0 && <span className="ml-1 text-amber-300">+{selected.enhanceLevel}</span>}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    <span style={{ color: RARITY_META[selected.rarity].color }}>{RARITY_META[selected.rarity].label}</span>{' '}
                    · {SLOT_LABELS[selected.slot]} · T{selected.tier}
                  </div>
                  <div className="text-[11px] font-bold text-amber-300">CP: {getItemPowerScore(selected)}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleLock(selected.id)}
                className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border ${
                  selected.locked
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-zinc-700 bg-zinc-900/60 text-zinc-400'
                }`}
              >
                {selected.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              </button>
            </div>

            {/* Stats & Reforge Lama vs Baru */}
            <div className="rounded-xl border border-zinc-800 bg-black/45 p-2.5 space-y-1.5">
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
                  className="inline-flex items-center gap-1 rounded bg-emerald-950/70 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 hover:bg-emerald-900/60"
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
                <div className="rounded-lg border border-emerald-400/50 bg-emerald-950/25 p-2 space-y-1.5">
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <div className="font-bold text-zinc-400 mb-0.5">Sub-Stat Lama</div>
                      {(selected.subStats ?? []).map((s, i) => (
                        <div key={i} className="text-zinc-300">{s.label} +{s.value}{s.suffix}</div>
                      ))}
                    </div>
                    <div>
                      <div className="font-bold text-emerald-300 mb-0.5">Sub-Stat Baru</div>
                      {selected.pendingReforge.map((s, i) => (
                        <div key={i} className="text-emerald-200 font-bold">{s.label} +{s.value}{s.suffix}</div>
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
                  <span className="text-zinc-400 font-normal">Ketuk slot kosong</span>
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
                        <GemTileIcon kind={g.kind} tier={g.tier} size="sm" />
                        <div className="min-w-0 leading-tight">
                          <div className="font-bold truncate">{GEM_META[g.kind].name} (×)</div>
                          <div className="text-[9px] text-zinc-200 truncate">{GEM_META[g.kind].statLabel(g.tier)}</div>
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

            {/* Enhancement +0..+15 */}
            <div className="rounded-xl border border-amber-500/35 bg-gradient-to-b from-amber-950/25 to-black/50 p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-amber-300">
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3.5 w-3.5" />
                  Penguatan ({selected.enhanceLevel}/15)
                </span>
                <span className="text-[10px] font-normal text-zinc-400">
                  {selected.enhanceLevel < 5 ? 'Aman 100%' : 'Anti-Pecah'}
                </span>
              </div>

              <div className="mb-1.5 flex items-center gap-0.5">
                {Array.from({ length: 15 }, (_, idx) => {
                  const lv = idx + 1;
                  const active = selected.enhanceLevel >= lv;
                  const milestone = lv === 5 || lv === 10 || lv === 15;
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
                            ? 'bg-amber-900/60 border border-amber-500/40'
                            : 'bg-zinc-800'
                      }`}
                    />
                  );
                })}
              </div>

              {selected.enhanceLevel < 15 ? (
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
                    <label className="mb-1.5 flex items-center justify-between rounded-lg border border-sky-500/35 bg-sky-950/30 px-2 py-1 text-[10px] text-sky-200 cursor-pointer">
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
                      {enhanceInfo.goldCost}g
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <img src={MATERIAL_MAP.enhance_stone.icon} alt="Batu+" className="h-4 w-4" />
                      {enhanceInfo.stoneCost} ({state.materials.enhance_stone ?? 0})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleEnhance}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-500 text-xs font-bold text-black hover:brightness-110 shadow-lg"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Perkuat ke +{enhanceInfo.nextLevel}
                  </button>
                </>
              ) : (
                <div className="rounded-lg bg-rose-950/50 border border-amber-400/50 py-2 text-center text-xs font-bold text-amber-200">
                  ★ LEVEL PUNCAK +15!
                </div>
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
                <p className="text-[10px] text-zinc-400">Pasang ke {selected.name} ({socketedGems.length}/{maxSockets} slot)</p>
              </div>
              <button
                type="button"
                onClick={() => setShowGemPicker(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800"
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
                      <GemTileIcon kind={stack.kind} tier={stack.tier} count={stack.count} size="md" />
                      <div>
                        <div className="text-xs font-bold" style={{ color: meta.color }}>
                          {meta.name} T{stack.tier}
                        </div>
                        <div className="text-[11px] text-zinc-200">{meta.statLabel(stack.tier)}</div>
                      </div>
                    </div>
                    <span className="rounded-lg bg-emerald-600/90 px-2.5 py-1 text-[10px] font-bold text-black">
                      Pasang
                    </span>
                  </button>
                );
              })}
              {stackedGems.length === 0 && (
                <div className="py-8 text-center text-xs text-zinc-500">
                  Tidak ada Batu Roh tersedia di Tas.
                </div>
              )}
            </div>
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
