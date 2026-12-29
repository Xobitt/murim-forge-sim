import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, Gem, Lock, RefreshCw, Sparkles, Star, Unlock, X, Zap } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { useGame } from '../../core/GameContext';
import {
  GEM_META,
  RARITY_META,
  SLOT_LABELS,
  SUBSTAT_GRADE_META,
  buildEquipmentCpMap,
  createEquipmentFilter,
  createGemFilter,
  filterAndSortEquipment,
  filterAndSortGems,
  getGachaReforgeCost,
  getGemFuseSuccessRate,
  getGemStatLabel,
  getItemMaxSockets,
  getItemPowerScore,
  groupEquipmentDisplayEntries,
  inferSubStatGrade,
  type EquipmentFilterState,
  type GemFilterState,
} from '../../core/engine';
import type { AutoFuseGemsSummary, BatchFuseGemResult, CraftedItem, GameState, GemKind, SubStatGrade } from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { EquipmentFilterBar } from '../../components/EquipmentFilterBar';
import { GemFilterBar } from '../../components/GemFilterBar';
import { ItemIcon } from '../../components/ItemCard';
import { ItemSlotTile } from '../../components/ItemSlotTile';
import { OwnershipBadge } from '../../components/EquipmentMeta';

interface Props {
  state: GameState;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  onSocketGem: (itemId: string, gemId: string) => void;
  onUnsocketGem: (itemId: string, gemId: string) => void;
  onFuseGems: (kind: GemKind, tier: number) => { ok: boolean; success: boolean; nextTier: number };
  onBatchFuseGems: (kind: GemKind, tier: number, count: number | 'max') => BatchFuseGemResult;
  onAutoFuseAllGems: (maxTargetTier: 2 | 3 | 4 | 5) => AutoFuseGemsSummary;
  onFuseAllGems: () => number;
  onToggleSubStatLock: (itemId: string, lineIndex: number) => void;
  onRollReforge: (
    itemId: string,
    maxRolls?: 1 | 10,
  ) => { ok: true; rollsUsed: number; stoppedOnGrade: SubStatGrade | null } | { ok: false; error: string };
  onApplyReforge: (itemId: string, accept: boolean) => void;
  onGoAscendGem: (gemId: string) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

const GEM_TIER_BORDER: Record<number, string> = {
  1: 'border-slate-500/70',
  2: 'border-sky-400/80',
  3: 'border-purple-400/90 rpg-slot-epic',
  4: 'border-amber-400 rpg-slot-legendary',
  5: 'border-rose-400 rpg-slot-star5',
};

/**
 * Overhauled 3-zone Socket & Reforge Workshop:
 * - Left: Icon-first square Equipment grid + Semua|Dipakai|Bebas filter
 * - Center: Floating Equipment pedestal + 2 gold-rimmed round socket holes + compact Reforge card
 * - Right: Laci Batu Roh (stacked square gem grid) with SINGLE contextual action footer (no repeated green buttons!)
 */
export const SocketReforgeStation: React.FC<Props> = ({
  state,
  selectedItemId,
  onSelectItemId,
  onSocketGem,
  onUnsocketGem,
  onBatchFuseGems,
  onAutoFuseAllGems,
  onToggleSubStatLock,
  onRollReforge,
  onApplyReforge,
  onGoAscendGem,
  onToast,
}) => {
  const { openStatGuide } = useGame();
  const [equipFilter, setEquipFilter] = useState<EquipmentFilterState>(() => createEquipmentFilter());
  const [gemFilter, setGemFilter] = useState<GemFilterState>(() => createGemFilter());
  const [selectedGemKey, setSelectedGemKey] = useState<string | null>(null);
  const [autoFuseTarget, setAutoFuseTarget] = useState<2 | 3 | 4 | 5>(4);
  const [fuseBanner, setFuseBanner] = useState<{ tone: 'jade' | 'amber' | 'crimson'; text: string } | null>(null);
  const [lastRollBanner, setLastRollBanner] = useState<string | null>(null);

  const lastHandledFocusIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedItemId || selectedItemId === lastHandledFocusIdRef.current) return;
    lastHandledFocusIdRef.current = selectedItemId;
    const it = state.inventory.find((i) => i.id === selectedItemId);
    if (it?.equippedBy) {
      setEquipFilter((prev) => (prev.status === 'free' ? { ...prev, status: 'all' } : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItemId]);

  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;

  const cpMap = useMemo(() => buildEquipmentCpMap(state.inventory), [state.inventory]);

  const sortedItems = useMemo(
    () => filterAndSortEquipment(state.inventory, equipFilter, { cpMap, prioritizeEquipped: true }),
    [cpMap, equipFilter, state.inventory],
  );
  const displayEntries = useMemo(
    () => groupEquipmentDisplayEntries(sortedItems, equipFilter.stackDuplicates, cpMap),
    [cpMap, equipFilter.stackDuplicates, sortedItems],
  );
  const selected: CraftedItem | undefined =
    sortedItems.find((i) => i.id === selectedItemId) ?? displayEntries[0]?.item;
  const maxSockets = selected ? getItemMaxSockets(selected.rarity) : 0;
  const socketed = selected?.gems ?? [];

  const stackedGems = useMemo(() => filterAndSortGems(state.gems, gemFilter), [gemFilter, state.gems]);

  const activeGem = stackedGems.find((s) => s.key === selectedGemKey) ?? stackedGems[0] ?? null;
  const canSocketActive = !!selected && !!activeGem && maxSockets > 0 && socketed.length < maxSockets;
  const maxFuseForActive = activeGem && activeGem.tier < 5 && activeGem.stars === 0 ? Math.floor(activeGem.count / 3) : 0;
  const canFuseActive = maxFuseForActive >= 1;

  const runBatchFuse = (count: number | 'max') => {
    if (!activeGem) return;
    const res = onBatchFuseGems(activeGem.kind, activeGem.tier, count);
    if (res.attempts === 0) return;
    const gName = GEM_META[res.kind].name;
    if (res.successes > 0) {
      audioEngine.playGong(res.attempts >= 5 ? 'grand' : 'medium');
    } else {
      audioEngine.playShatter();
    }
    const text = `Fuse ${gName} T${res.fromTier}→T${res.nextTier}: ${res.attempts}× coba · ${res.successes} sukses${
      res.broken > 0 ? ` · ${res.broken} pecah` : ''
    }`;
    setFuseBanner({ tone: res.successes > 0 ? (res.broken > 0 ? 'amber' : 'jade') : 'crimson', text });
    onToast(text, res.successes > 0 ? 'jade' : 'crimson');
  };

  const runAutoFuse = () => {
    const res = onAutoFuseAllGems(autoFuseTarget);
    if (res.totalAttempts === 0) {
      onToast(`Tidak ada pasangan batu (< T${autoFuseTarget}) yang cukup untuk Auto-Fuse.`, 'amber');
      return;
    }
    if (res.totalSuccess > 0) audioEngine.playGong('grand');
    else audioEngine.playShatter();
    const tierNotes = [2, 3, 4, 5]
      .filter((t) => (res.gainedByTier[t] ?? 0) > 0)
      .map((t) => `+${res.gainedByTier[t]} T${t}`)
      .join(', ');
    const text = `Auto-Fuse → T${autoFuseTarget}: ${res.totalAttempts}× coba · ${res.totalSuccess} naik · ${res.totalBroken} pecah${
      tierNotes ? ` (${tierNotes})` : ''
    }`;
    setFuseBanner({ tone: res.totalSuccess > 0 ? 'jade' : 'crimson', text });
    onToast(text, res.totalSuccess > 0 ? 'jade' : 'crimson');
  };

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2 overflow-hidden md:grid-cols-[200px_1fr_240px] lg:grid-cols-[236px_1fr_280px] min-h-0">
      {/* Left: Square Icon-First Equipment Grid */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-emerald-500/30 p-2 min-h-0">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-display text-[11px] font-bold text-emerald-200">Equipment</h3>
          <span className="text-[9px] text-zinc-400">{displayEntries.length}</span>
        </div>
        <EquipmentFilterBar
          compact
          value={equipFilter}
          onChange={setEquipFilter}
          totalCount={state.inventory.length}
          equippedCount={equippedCount}
          freeCount={freeCount}
        />
        <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
          <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
            {displayEntries.map((entry) => (
              <ItemSlotTile
                key={entry.item.id}
                item={entry.item}
                selected={selected?.id === entry.item.id || entry.stackedIds.includes(selected?.id ?? '')}
                onSelect={onSelectItemId}
                powerScore={entry.cp}
                stackCount={entry.stackCount}
              />
            ))}
            {displayEntries.length === 0 && (
              <div className="col-span-full py-8 text-center text-[10px] text-zinc-500">Tidak ada equipment cocok.</div>
            )}
          </div>
        </div>
      </aside>

      {/* Center: Item Pedestal + Round Socket Holes + Compact Reforge */}
      <section className="obsidian-glass murim-ornate relative flex flex-col justify-between gap-2.5 overflow-y-auto rounded-2xl border border-emerald-500/35 p-3 min-h-0">
        <AmbientParticles variant="altar" />

        {fuseBanner && (
          <button
            type="button"
            onClick={() => setFuseBanner(null)}
            className={`relative z-10 rounded-xl border px-3 py-1.5 text-center text-[11px] font-bold ${
              fuseBanner.tone === 'crimson'
                ? 'shatter-shake border-rose-500 bg-rose-950/90 text-rose-100'
                : fuseBanner.tone === 'amber'
                  ? 'border-amber-400 bg-amber-950/85 text-amber-100'
                  : 'border-emerald-400 bg-emerald-950/85 text-emerald-100'
            }`}
          >
            {fuseBanner.text}
          </button>
        )}

        {selected ? (
          <>
            {/* Equipment Stage & Pedestal */}
            <div className="relative z-10 flex flex-col items-center gap-2 pt-1">
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-center">
                <h2 className="font-display text-sm lg:text-base font-bold text-[#f2ece1]">
                  {selected.name} {selected.enhanceLevel > 0 ? `+${selected.enhanceLevel}` : ''}
                </h2>
                <OwnershipBadge item={selected} compact />
              </div>
              <div className="text-[10px] text-zinc-400">
                <span style={{ color: RARITY_META[selected.rarity].color }}>{RARITY_META[selected.rarity].label}</span>
                {' · '}{SLOT_LABELS[selected.slot]} · CP{' '}
                <strong className="text-amber-300">{getItemPowerScore(selected).toLocaleString('id-ID')}</strong>
              </div>

              {/* Pedestal with softly rotating rune ring */}
              <div className="relative my-1 flex h-28 w-28 lg:h-32 lg:w-32 items-center justify-center">
                <div
                  className="rune-spin pointer-events-none absolute inset-0 rounded-full border border-dashed opacity-55"
                  style={{ borderColor: RARITY_META[selected.rarity].color }}
                />
                <div
                  className="rune-spin-reverse pointer-events-none absolute inset-2 rounded-full border opacity-30"
                  style={{ borderColor: '#fbbf24' }}
                />
                <div className={`rpg-slot relative flex h-20 w-20 lg:h-24 lg:w-24 items-center justify-center rounded-2xl border-2 p-2 ${RARITY_META[selected.rarity].border}`}>
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-full w-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)]" />
                </div>
              </div>

              {/* 2 Gold-Rimmed Round Socket Holes directly below pedestal */}
              <div className="flex items-center justify-center gap-5">
                {maxSockets > 0 ? (
                  Array.from({ length: maxSockets }, (_, idx) => {
                    const g = socketed[idx];
                    if (g) {
                      const meta = GEM_META[g.kind];
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            onUnsocketGem(selected.id, g.id);
                            onToast(`${meta.name} T${g.tier} dilepas.`, 'amber');
                          }}
                          title={`Lepas ${meta.name} T${g.tier} (${getGemStatLabel(g.kind, g.tier, g.stars ?? 0)})`}
                          className="rpg-slot group relative flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-amber-400/90 transition-transform hover:scale-105"
                          style={{ boxShadow: `0 0 16px ${meta.color}66, inset 0 2px 8px rgba(0,0,0,0.9)` }}
                        >
                          <img src={meta.icon} alt={meta.name} className="h-9 w-9 object-contain" />
                          <span className="absolute -bottom-1 rounded bg-black/95 px-1 text-[8px] font-bold text-amber-200 border border-amber-500/50">
                            T{g.tier}{(g.stars ?? 0) > 0 ? `★${g.stars}` : ''}
                          </span>
                          <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[9px] font-bold text-white opacity-90 group-hover:opacity-100">
                            ×
                          </span>
                        </button>
                      );
                    }
                    return (
                      <div
                        key={`empty_${idx}`}
                        className="rpg-slot flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-dashed border-amber-400/55 text-center text-[8px] font-bold text-amber-300/70"
                      >
                        <Gem className="h-4 w-4 opacity-50" />
                        <span>Kosong</span>
                      </div>
                    );
                  })
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-700 bg-black/45 px-3 py-1.5 text-[10px] text-zinc-400">
                    Pilih item Epic+ untuk membuka lubang Socket.
                  </div>
                )}
              </div>
              {maxSockets > 0 && (
                <p className="text-[9px] text-zinc-400">
                  Ketuk batu terpasang untuk melepas · Pilih batu di Laci kanan untuk memasang
                </p>
              )}
            </div>

            {/* Gacha Stat & Potensi Equipment (B–SSS + Line Locking + 1× / 10× Auto-Stop) */}
            {(() => {
              const lines = selected.subStats ?? [];
              const lockedCount = lines.filter((l) => l.locked).length;
              const maxLocks = Math.max(0, lines.length - 1);
              const cost = getGachaReforgeCost(lockedCount);

              const runGacha = (count: 1 | 10) => {
                const res = onRollReforge(selected.id, count);
                if (!res.ok) {
                  onToast(res.error, 'crimson');
                  return;
                }
                if (res.stoppedOnGrade === 'SSS') {
                  audioEngine.playGong('grand');
                  const msg = `GOD ROLL SSS! Berhenti di roll #${res.rollsUsed}!`;
                  setLastRollBanner(msg);
                  onToast(msg, 'amber');
                } else if (res.stoppedOnGrade === 'SS') {
                  audioEngine.playGong('medium');
                  const msg = `Grade SS ditemukan pada roll #${res.rollsUsed}!`;
                  setLastRollBanner(msg);
                  onToast(msg, 'jade');
                } else {
                  audioEngine.playAnvilClang(1);
                  setLastRollBanner(
                    count === 10
                      ? `${res.rollsUsed}× roll selesai — hasil terbaik ditampilkan!`
                      : 'Kandidat potensi baru siap dibandingkan!',
                  );
                }
              };

              return (
                <div className="relative z-10 rounded-xl border border-amber-500/35 bg-black/60 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-[11px] font-bold text-amber-200 flex items-center gap-1">
                        <Sparkles className="h-3 w-3 text-amber-400" />
                        Gacha Stat &amp; Potensi Equipment ({lines.length} Baris)
                      </h4>
                      <p className="text-[9px] text-zinc-400">
                        Biaya/roll ({cost.mult}×):{' '}
                        <strong className="text-emerald-300">{cost.essenceCost} Essence</strong>{' '}
                        (milik {state.consumables.reforgeCrystal ?? 0}) · Alt:{' '}
                        <strong className="text-amber-200">{cost.stoneCost} Batu+ &amp; {cost.goldCost}g</strong>
                        {lockedCount > 0 && <span className="ml-1 text-amber-300">· {lockedCount}/{maxLocks} dikunci</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openStatGuide('crit')}
                        title="Buka Panduan Stat, Sub-Stat SSS & Build 6 Role"
                        className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-950/45 px-2 text-[10px] font-bold text-sky-200 hover:border-sky-300"
                      >
                        <BookOpen className="h-3 w-3" /> Panduan Stat
                      </button>
                      <button
                        type="button"
                        onClick={() => runGacha(1)}
                        className="btn-murim-obsidian inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold text-amber-200"
                      >
                        <RefreshCw className="h-3 w-3" /> Gacha 1×
                      </button>
                      <button
                        type="button"
                        onClick={() => runGacha(10)}
                        title="Jalankan hingga 10 roll; berhenti otomatis jika muncul grade SS atau SSS baru!"
                        className="btn-murim-gold inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold"
                      >
                        <Zap className="h-3 w-3" /> Gacha Cepat 10×
                      </button>
                    </div>
                  </div>

                  {lastRollBanner && selected.pendingReforge && (
                    <div className="rounded-lg border border-amber-400/50 bg-amber-950/40 px-2.5 py-1 text-[10px] font-bold text-amber-200">
                      {lastRollBanner}
                    </div>
                  )}

                  {selected.pendingReforge ? (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[10px]">
                        <div className="rounded-lg border border-zinc-800 bg-black/65 p-2 space-y-1">
                          <div className="text-[9px] font-bold uppercase text-zinc-400">Stat Lama</div>
                          {lines.map((s, i) => {
                            const g = inferSubStatGrade(s, selected.tier);
                            const meta = SUBSTAT_GRADE_META[g];
                            return (
                              <div key={i} className="flex items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1 min-w-0">
                                  <span className={`inline-flex min-w-[24px] justify-center rounded border px-1 py-0.2 text-[8px] font-black ${meta.badgeCls}`}>
                                    {meta.label}
                                  </span>
                                  <span className="truncate text-zinc-300">{s.label}</span>
                                  {s.locked && <Lock className="h-2.5 w-2.5 text-amber-400 shrink-0" />}
                                </span>
                                <strong className="text-zinc-200 shrink-0">+{s.value}{s.suffix}</strong>
                              </div>
                            );
                          })}
                        </div>

                        <div className="rounded-lg border border-emerald-400/60 bg-emerald-950/35 p-2 space-y-1">
                          <div className="text-[9px] font-bold uppercase text-emerald-300">Hasil Gacha Baru</div>
                          {selected.pendingReforge.map((s, i) => {
                            const g = inferSubStatGrade(s, selected.tier);
                            const meta = SUBSTAT_GRADE_META[g];
                            return (
                              <div key={i} className="flex items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1 min-w-0">
                                  <span className={`inline-flex min-w-[24px] justify-center rounded border px-1 py-0.2 text-[8px] font-black ${meta.badgeCls}`}>
                                    {meta.label}
                                  </span>
                                  <span className="truncate font-semibold text-emerald-100">{s.label}</span>
                                  {s.locked && <Lock className="h-2.5 w-2.5 text-amber-400 shrink-0" />}
                                </span>
                                <strong className="text-emerald-200 shrink-0">+{s.value}{s.suffix}</strong>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onApplyReforge(selected.id, false);
                            setLastRollBanner(null);
                          }}
                          className="btn-murim-obsidian inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                        >
                          <X className="h-3 w-3" /> Pertahankan Lama
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyReforge(selected.id, true);
                            setLastRollBanner(null);
                            onToast('Hasil Gacha baru diterapkan!', 'jade');
                          }}
                          className="btn-murim-jade inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                        >
                          <Check className="h-3 w-3" /> Pakai Hasil Baru
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {lines.length > 0 ? (
                        lines.map((s, i) => {
                          const g = inferSubStatGrade(s, selected.tier);
                          const meta = SUBSTAT_GRADE_META[g];
                          const disableLock = !s.locked && lockedCount >= maxLocks;
                          return (
                            <div
                              key={i}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1 text-[10px] transition-colors ${
                                s.locked
                                  ? 'border-amber-400/60 bg-amber-950/30'
                                  : 'border-zinc-800 bg-black/60'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className={`inline-flex min-w-[26px] justify-center rounded border px-1 py-0.2 text-[8px] font-black ${meta.badgeCls}`}>
                                  {meta.label}
                                </span>
                                <span className="truncate font-semibold text-zinc-200">{s.label}</span>
                                <strong style={{ color: meta.color }}>+{s.value}{s.suffix}</strong>
                              </div>
                              <button
                                type="button"
                                disabled={disableLock}
                                onClick={() => onToggleSubStatLock(selected.id, i)}
                                title={
                                  s.locked
                                    ? 'Buka kunci baris ini'
                                    : disableLock
                                      ? 'Minimal 1 baris harus terbuka untuk di-roll'
                                      : 'Kunci baris ini agar tidak berubah saat Gacha'
                                }
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-all disabled:opacity-30 ${
                                  s.locked
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-300'
                                    : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-amber-400/60 hover:text-amber-200'
                                }`}
                              >
                                {s.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                              </button>
                            </div>
                          );
                        })
                      ) : (
                        <span className="text-[10px] text-zinc-500">Belum ada sub-stat.</span>
                      )}
                      <div className="pt-0.5 text-[8px] text-zinc-500 flex items-center justify-between">
                        <span>Peluang: B 42% · A 30% · S 17% · SS 8.5% · SSS 2.5%</span>
                        <span>10× auto-stop di SS/SSS</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">Pilih equipment di kiri.</div>
        )}
      </section>

      {/* Right: Laci Batu Roh (Clean Square Grid + Auto-Fuse Header + Batch Fuse 1x/10x/Max Footer) */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-emerald-500/30 p-2.5 min-h-0">
        <div className="space-y-1.5 shrink-0">
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 font-display text-[11px] font-bold text-emerald-200">
              <Gem className="h-3.5 w-3.5" /> Laci Batu ({state.gems.length})
            </span>
            <button
              type="button"
              onClick={runAutoFuse}
              title={`Gabungkan otomatis semua batu T1 berjenjang hingga T${autoFuseTarget}`}
              className="btn-murim-jade inline-flex min-h-[24px] items-center gap-1 rounded-md px-2 text-[9px] font-bold"
            >
              <Sparkles className="h-2.5 w-2.5" />
              Auto-Fuse → T{autoFuseTarget}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {([2, 3, 4, 5] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAutoFuseTarget(t)}
                className={`min-h-[22px] rounded-md border text-[8px] font-bold transition-all ${
                  autoFuseTarget === t
                    ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                    : 'border-zinc-800 bg-black/50 text-zinc-400 hover:border-emerald-500/40'
                }`}
              >
                ke T{t}{t === 2 ? ' ✓' : ''}
              </button>
            ))}
          </div>

          <GemFilterBar compact value={gemFilter} onChange={setGemFilter} />
        </div>

        <div className="flex-1 overflow-y-auto pr-0.5 min-h-0">
          <div className="grid grid-cols-4 gap-1.5 md:grid-cols-3">
            {stackedGems.map((stack) => {
              const meta = GEM_META[stack.kind];
              const isSel = activeGem?.key === stack.key;
              return (
                <button
                  key={stack.key}
                  type="button"
                  title={`${meta.name} T${stack.tier}${stack.stars > 0 ? ` ★${stack.stars}` : ''} · ${getGemStatLabel(stack.kind, stack.tier, stack.stars)} (×${stack.count})`}
                  onClick={() => setSelectedGemKey(stack.key)}
                  className={`rpg-slot relative flex aspect-square w-full flex-col items-center justify-center rounded-xl border p-1 transition-colors ${GEM_TIER_BORDER[stack.tier] ?? 'border-zinc-700'} ${
                    isSel ? 'ring-2 ring-amber-400 border-amber-300 z-10' : 'hover:border-amber-400/75'
                  }`}
                >
                  <span className="pointer-events-none absolute left-1 top-0.5 text-[8px] font-black text-amber-200">
                    T{stack.tier}
                  </span>
                  {stack.stars > 0 && (
                    <span className="pointer-events-none absolute right-1 top-0.5 text-[8px] font-black text-rose-300">
                      ★{stack.stars}
                    </span>
                  )}
                  <img src={meta.icon} alt={meta.name} className="h-[68%] w-[68%] object-contain" />
                  <span className="pointer-events-none absolute bottom-0.5 right-1 rounded bg-black/85 px-1 text-[8px] font-bold text-zinc-100">
                    ×{stack.count}
                  </span>
                </button>
              );
            })}
            {stackedGems.length === 0 && (
              <div className="col-span-full py-8 text-center text-[10px] text-zinc-500">Tidak ada Batu Roh cocok.</div>
            )}
          </div>
        </div>

        {/* Single Contextual Action Bar for the Selected Gem */}
        {activeGem && (
          <div className="rounded-xl border border-zinc-800 bg-black/65 p-2 space-y-1.5 shrink-0">
            <div className="flex items-center gap-2">
              <img src={GEM_META[activeGem.kind].icon} alt={activeGem.kind} className="h-8 w-8 shrink-0 object-contain" />
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[11px] font-bold" style={{ color: GEM_META[activeGem.kind].color }}>
                  {GEM_META[activeGem.kind].name} T{activeGem.tier}
                  {activeGem.stars > 0 ? ` ★${activeGem.stars}` : ''} <span className="text-zinc-400">×{activeGem.count}</span>
                </div>
                <div className="truncate text-[9px] text-zinc-300">
                  {getGemStatLabel(activeGem.kind, activeGem.tier, activeGem.stars)}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <button
                type="button"
                disabled={!canSocketActive}
                onClick={() => {
                  if (!selected || !activeGem) return;
                  audioEngine.playAnvilClang(2);
                  onSocketGem(selected.id, activeGem.sampleId);
                  onToast(`${GEM_META[activeGem.kind].name} T${activeGem.tier} dipasang!`, 'jade');
                }}
                className="btn-murim-jade min-h-[34px] w-full rounded-lg text-[10px] font-bold disabled:opacity-35"
              >
                {maxSockets === 0 ? 'Item Tanpa Socket' : socketed.length >= maxSockets ? 'Socket Penuh' : 'Pasang ke Slot'}
              </button>

              {canFuseActive && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between text-[8px] text-zinc-400">
                    <span>
                      Fuse → <strong className="text-amber-300">T{activeGem.tier + 1}</strong> ({getGemFuseSuccessRate(activeGem.tier)}%)
                    </span>
                    <span className={activeGem.tier === 1 ? 'text-emerald-300' : 'text-rose-300'}>
                      {activeGem.tier === 1 ? '100% Aman' : 'Risiko Pecah'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => runBatchFuse(1)}
                      className={`min-h-[30px] rounded-lg text-[9px] font-bold ${
                        activeGem.tier === 1
                          ? 'btn-murim-gold'
                          : 'border border-rose-500/60 bg-rose-950/75 text-rose-100 hover:bg-rose-900'
                      }`}
                    >
                      Fuse 1×
                    </button>
                    <button
                      type="button"
                      disabled={maxFuseForActive < 2}
                      onClick={() => runBatchFuse(10)}
                      className={`min-h-[30px] rounded-lg text-[9px] font-bold disabled:opacity-35 ${
                        activeGem.tier === 1
                          ? 'btn-murim-obsidian text-amber-200'
                          : 'border border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-900'
                      }`}
                    >
                      Fuse 10×
                    </button>
                    <button
                      type="button"
                      onClick={() => runBatchFuse('max')}
                      className={`min-h-[30px] rounded-lg text-[9px] font-bold ${
                        activeGem.tier === 1
                          ? 'btn-murim-jade'
                          : 'border border-amber-400/70 bg-rose-950/90 text-amber-200 hover:bg-rose-900'
                      }`}
                    >
                      Max ({maxFuseForActive}×)
                    </button>
                  </div>
                </div>
              )}

              {activeGem.tier === 5 && (
                <button
                  type="button"
                  onClick={() => onGoAscendGem(activeGem.sampleId)}
                  className="btn-murim-crimson inline-flex min-h-[30px] w-full items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                >
                  <Star className="h-3 w-3 fill-current" /> Ascend Batu T5
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
