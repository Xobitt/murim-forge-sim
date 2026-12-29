import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Coins,
  FlaskConical,
  Flame,
  Info,
  Recycle,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import { useTick } from '../../core/TickContext';
import {
  HEROES,
  ITEM_ICONS,
  MATERIAL_MAP,
  MAX_HERO_STARS,
  PERMANENT_PILLS,
  POTIONS,
  TRANSMUTE_RECIPES,
  formatDurationCompact,
  getOverShardSummary,
  getTransmuteMaxCount,
} from '../../core/engine';
import type { BuffPotionId, GameState, MaterialId, PermanentPillId, PotionId } from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { QuantityActionControl } from '../../components/QuantityActionControl';

interface Props {
  state: GameState;
  onUsePotionBatch: (id: BuffPotionId, count: number, opts?: { silent?: boolean }) => boolean;
  onCraftPotionBatch: (id: PotionId, count: number | 'max', opts?: { silent?: boolean }) => boolean;
  onBuyPotion: (id: PotionId, qtyOrOpts?: number | { silent?: boolean }, opts?: { silent?: boolean }) => boolean;
  onCraftPermanentPillBatch: (id: PermanentPillId, count: number | 'max') => boolean;
  onTransmuteMaterial: (recipeId: string, count: number | 'max', opts?: { silent?: boolean }) => boolean;
  onConvertOverShards: (opts: {
    sourceHeroId: string | 'all';
    targetKind: 'skill_book' | 'hero_shard';
    targetHeroId?: string;
    count: number | 'max';
  }) => boolean;
  onToggleAutoRestock: () => void;
  onToggleAutoQi: () => void;
  onOpenHeroes: () => void;
  onInspectItem: (itemId: string) => void;
}

type AlchemyPanelTab = 'potions' | 'pills' | 'transmute';

/** Dedicated Forge Sub-Tab #5: Full Alchemy Station with Universal QuantityActionControl (v3.5.1) */
export const AlchemyStation: React.FC<Props> = ({
  state,
  onUsePotionBatch,
  onCraftPotionBatch,
  onBuyPotion,
  onCraftPermanentPillBatch,
  onTransmuteMaterial,
  onConvertOverShards,
  onToggleAutoRestock,
  onToggleAutoQi,
  onOpenHeroes,
  onInspectItem,
}) => {
  const { nowTs: now } = useTick();
  const [panel, setPanel] = useState<AlchemyPanelTab>('potions');

  const overShards = useMemo(() => getOverShardSummary(state), [state]);
  const nonMaxHeroes = useMemo(
    () => HEROES.filter((h) => (state.heroAwakening?.[h.id]?.stars ?? 0) < MAX_HERO_STARS),
    [state.heroAwakening],
  );
  const [targetHeroId, setTargetHeroId] = useState<string>(nonMaxHeroes[0]?.id ?? HEROES[0].id);
  const [overShardMode, setOverShardMode] = useState<'skill_book' | 'hero_shard'>('skill_book');

  const upcycleRecipes = TRANSMUTE_RECIPES.filter((r) => r.group === 'upcycle');
  const recycleRecipes = TRANSMUTE_RECIPES.filter((r) => r.group === 'recycle');

  const overShardUnit = overShardMode === 'skill_book' ? 2 : 3;
  const maxOverConvert = Math.floor(overShards.totalOverShards / overShardUnit);

  return (
    <div className="tab-enter obsidian-glass murim-ornate relative flex h-full flex-col gap-2 overflow-hidden rounded-2xl border border-emerald-500/35 p-2.5 min-h-0">
      <AmbientParticles variant="altar" />

      {/* Top 3-Panel Switcher + Auto Controls */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <div className="grid flex-1 grid-cols-3 gap-1.5 min-w-0 sm:max-w-xl">
          <button
            type="button"
            onClick={() => setPanel('potions')}
            className={`inline-flex min-h-[34px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-2 text-[10px] sm:text-xs font-bold transition-all ${
              panel === 'potions'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Ramuan &amp; Pil</span>
          </button>
          <button
            type="button"
            onClick={() => setPanel('pills')}
            className={`inline-flex min-h-[34px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-2 text-[10px] sm:text-xs font-bold transition-all ${
              panel === 'pills'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Flame className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Tungku Pil Abadi</span>
          </button>
          <button
            type="button"
            onClick={() => setPanel('transmute')}
            className={`relative inline-flex min-h-[34px] min-w-0 overflow-hidden items-center justify-center gap-1 rounded-xl border px-2 text-[10px] sm:text-xs font-bold transition-all ${
              panel === 'transmute'
                ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                : 'btn-murim-obsidian text-zinc-400'
            }`}
          >
            <Recycle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Transmutasi &amp; Shard</span>
            {overShards.totalOverShards >= 2 && (
              <span className="shrink-0 rounded-full bg-amber-400 px-1 text-[8px] font-black text-black">
                {overShards.totalOverShards}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px] shrink-0">
          <button
            type="button"
            onClick={onToggleAutoQi}
            className={`min-h-[30px] rounded-lg border px-2 font-bold ${
              state.automation.autoPotionQi
                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            Auto Pil Qi: {state.automation.autoPotionQi ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={onToggleAutoRestock}
            className={`min-h-[30px] rounded-lg border px-2 font-bold ${
              state.automation.autoRestockPotions
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            Restock: {state.automation.autoRestockPotions ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* PANEL 1: Ramuan & Pil Pertempuran (Manual Quantity + Hold-Repeat for Racik, Minum Elixir & Beli) */}
      {panel === 'potions' && (
        <div className="relative z-10 grid flex-1 grid-cols-1 content-start gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-2 lg:grid-cols-3 min-h-0">
          {POTIONS.map((p) => {
            const owned =
              p.id === 'stabilizer' ? (state.consumables.stabilizer ?? 0) : (state.potions[p.id] ?? 0);
            const matEntries = Object.entries(p.craftMaterials) as [MaterialId, number][];
            let maxCraft = Number.MAX_SAFE_INTEGER;
            matEntries.forEach(([mid, req]) => {
              maxCraft = Math.min(maxCraft, Math.floor((state.materials[mid] ?? 0) / Math.max(1, req)));
            });
            if (!Number.isFinite(maxCraft)) maxCraft = 0;

            const maxBuy = Math.floor(state.gold / Math.max(1, p.buyPrice));
            const activeUntil = p.kind === 'buff' ? (state.activeBuffs[p.id as BuffPotionId] ?? 0) : 0;
            const remSec = Math.max(0, Math.ceil((activeUntil - now) / 1000));
            const minsPerBottle = Math.round((p.durationSec || 300) / 60);

            return (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-2 rounded-2xl border bg-black/60 p-3 min-w-0"
                style={{ borderColor: `${p.color}55` }}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => onInspectItem(p.id)}
                      title="Klik untuk info kegunaan & sumber"
                      className="rpg-slot relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border p-1 hover:scale-105 transition-transform"
                      style={{ borderColor: `${p.color}75` }}
                    >
                      <img src={p.icon} alt={p.name} className="h-full w-full object-contain drop-shadow" />
                      <Info className="absolute right-0.5 top-0.5 h-2.5 w-2.5 text-zinc-300 opacity-75" />
                    </button>
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="text-xs font-bold text-[#f2ece1] truncate">{p.name}</div>
                      <div className="mt-0.5 text-[10px]" style={{ color: p.color }}>
                        Stok: <strong>{owned.toLocaleString('id-ID')}</strong>
                        {remSec > 0 && (
                          <span className="ml-2 font-bold text-emerald-300">
                            Aktif {formatDurationCompact(remSec)}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] leading-snug text-zinc-300">{p.effectLabel}</p>
                    </div>
                  </div>

                  {/* Clickable Material Chips */}
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex flex-wrap gap-1">
                      {matEntries.map(([mid, qty]) => {
                        const have = state.materials[mid] ?? 0;
                        return (
                          <button
                            key={mid}
                            type="button"
                            onClick={() => onInspectItem(mid)}
                            title={`Info ${MATERIAL_MAP[mid].name}`}
                            className={`inline-flex items-center gap-1 rounded border border-zinc-800 bg-black/70 px-1.5 py-0.5 text-[9px] hover:border-amber-400/60 ${
                              have >= qty ? 'text-zinc-200' : 'text-rose-400'
                            }`}
                          >
                            <img src={MATERIAL_MAP[mid].icon} alt={mid} className="h-3 w-3 object-contain" />
                            {have}/{qty}
                          </button>
                        );
                      })}
                    </div>
                    {p.kind === 'buff' && (
                      <HoldRepeatButton
                        disabled={state.gold < p.buyPrice}
                        onAction={() => onBuyPotion(p.id, 1, { silent: true })}
                        repeatBadgePrefix="+"
                        className="btn-murim-obsidian min-h-[24px] rounded-md px-2 text-[9px] font-bold text-amber-200 disabled:opacity-35"
                      >
                        Beli ({p.buyPrice}g)
                      </HoldRepeatButton>
                    )}
                  </div>
                </div>

                {/* Universal Quantity Controls: Racik + Minum Elixir (or Beli for Qi Pill / Stabilizer) */}
                <div className="space-y-2 border-t border-zinc-800/80 pt-2">
                  <QuantityActionControl
                    compact
                    presetMode="fixed"
                    maxQty={maxCraft}
                    ariaLabelPrefix={`Jumlah racik ${p.name}`}
                    variant="jade"
                    onExecute={(qty) => onCraftPotionBatch(p.id, qty, { silent: false })}
                    formatActionLabel={(qty, isOver) =>
                      isOver
                        ? `Bahan Kurang (Maks ${maxCraft.toLocaleString('id-ID')})`
                        : `Racik ×${qty.toLocaleString('id-ID')}`
                    }
                  />

                  {p.kind === 'buff' ? (
                    <QuantityActionControl
                      compact
                      presetMode="percent"
                      maxQty={owned}
                      ariaLabelPrefix={`Jumlah minum ${p.name}`}
                      variant="gold"
                      onExecute={(qty) => onUsePotionBatch(p.id as BuffPotionId, qty, { silent: false })}
                      formatActionLabel={(qty, isOver) =>
                        isOver
                          ? `Stok Kurang (Milik ${owned})`
                          : `Minum ×${qty.toLocaleString('id-ID')} (+${(qty * minsPerBottle).toLocaleString('id-ID')}m)`
                      }
                    />
                  ) : (
                    <QuantityActionControl
                      compact
                      presetMode="fixed"
                      maxQty={maxBuy}
                      ariaLabelPrefix={`Jumlah beli ${p.name}`}
                      variant="obsidian"
                      onExecute={(qty) => onBuyPotion(p.id, qty, { silent: false })}
                      formatActionLabel={(qty, isOver) =>
                        isOver
                          ? 'Gold Kurang'
                          : `Beli ×${qty.toLocaleString('id-ID')} (${(qty * p.buyPrice).toLocaleString('id-ID')}g)`
                      }
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PANEL 2: Tungku Pil Abadi (Permanen — QuantityActionControl + Shortcut ke Tab Hero) */}
      {panel === 'pills' && (
        <div className="relative z-10 flex flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-3 py-2 text-[10px] text-emerald-100">
            <span>
              <strong>Tungku Pil Abadi:</strong> Racik pil permanen (maks 30 butir/jenis/Hero), lalu minumkan langsung di Tab Hero!
            </span>
            <button
              type="button"
              onClick={onOpenHeroes}
              className="btn-murim-gold inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold"
            >
              <Users className="h-3 w-3" />
              <span>Tab Hero → Kultivasi &amp; Pil</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {PERMANENT_PILLS.map((pill) => {
              const stock = state.permanentPills?.[pill.id] ?? 0;
              const matEntries = Object.entries(pill.craftMaterials) as [MaterialId, number][];
              let maxByMat = Number.MAX_SAFE_INTEGER;
              matEntries.forEach(([mid, req]) => {
                maxByMat = Math.min(maxByMat, Math.floor((state.materials[mid] ?? 0) / Math.max(1, req)));
              });
              const maxCraft = Math.max(0, Math.min(maxByMat, Math.floor(state.gold / Math.max(1, pill.goldCost))));

              return (
                <div
                  key={pill.id}
                  className="flex flex-col justify-between gap-2.5 rounded-2xl border bg-black/60 p-3 min-w-0"
                  style={{ borderColor: `${pill.color}66` }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onInspectItem(pill.id)}
                        className="rpg-slot relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border p-1 hover:scale-105 transition-transform"
                        style={{ borderColor: `${pill.color}88` }}
                      >
                        <img src={pill.icon} alt={pill.name} className="h-full w-full object-contain drop-shadow" />
                        <Info className="absolute right-0.5 top-0.5 h-2.5 w-2.5 text-zinc-300 opacity-75" />
                      </button>
                      <div className="min-w-0 leading-tight">
                        <div className="text-xs font-bold text-[#f2ece1]">{pill.name}</div>
                        <div className="text-[10px] font-bold" style={{ color: pill.color }}>
                          Stok Tas: {stock.toLocaleString('id-ID')}
                        </div>
                      </div>
                    </div>
                    <p className="text-[10px] text-zinc-300 leading-snug">{pill.desc}</p>
                    <div className="flex flex-wrap gap-1">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded border border-zinc-800 bg-black/65 px-1.5 py-0.5 text-[9px] font-bold ${
                          state.gold >= pill.goldCost ? 'text-amber-300' : 'text-rose-400'
                        }`}
                      >
                        <Coins className="h-2.5 w-2.5" /> {pill.goldCost}g
                      </span>
                      {matEntries.map(([mid, qty]) => {
                        const have = state.materials[mid] ?? 0;
                        return (
                          <button
                            key={mid}
                            type="button"
                            onClick={() => onInspectItem(mid)}
                            className={`inline-flex items-center gap-0.5 rounded border border-zinc-800 bg-black/65 px-1.5 py-0.5 text-[9px] hover:border-amber-400/60 ${
                              have >= qty ? 'text-zinc-200' : 'text-rose-400'
                            }`}
                          >
                            <img src={MATERIAL_MAP[mid].icon} alt={mid} className="h-3 w-3 object-contain" />
                            {have}/{qty}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t border-zinc-800/80 pt-2">
                    <QuantityActionControl
                      presetMode="fixed"
                      maxQty={maxCraft}
                      ariaLabelPrefix={`Jumlah racik ${pill.name}`}
                      variant="jade"
                      onExecute={(qty) => onCraftPermanentPillBatch(pill.id, qty)}
                      formatActionLabel={(qty, isOver) =>
                        isOver
                          ? `Bahan/Gold Kurang (Maks ${maxCraft})`
                          : `Racik ×${qty.toLocaleString('id-ID')} (${(qty * pill.goldCost).toLocaleString('id-ID')}g)`
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PANEL 3: Transmutasi Material (T1->T5 & Stabilizer Recycle) + Hero ★5 Over-Shard Conversion */}
      {panel === 'transmute' && (
        <div className="relative z-10 flex flex-1 flex-col gap-3 overflow-y-auto pr-0.5 min-h-0">
          {/* Hero ★5 Over-Shard Conversion Card */}
          <div className="rounded-2xl border border-amber-400/45 bg-amber-950/20 p-3 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-xs sm:text-sm font-bold text-amber-200 flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  Konversi Kelebihan Shard Hero (★{MAX_HERO_STARS} Maks)
                </h3>
                <p className="text-[10px] text-zinc-300">
                  Sisa Shard ★{MAX_HERO_STARS}: <strong className="text-amber-300">{overShards.totalOverShards} butir</strong> ·
                  Rasio: <strong>2× → 1 Kitab Jurus</strong> atau <strong>3× → 1 Shard Hero lain</strong>.
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOverShardMode('skill_book')}
                    className={`inline-flex min-h-[26px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold ${
                      overShardMode === 'skill_book'
                        ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    <img src={ITEM_ICONS.skill_book} alt="Kitab" className="h-3.5 w-3.5 object-contain" />
                    → Kitab Jurus (2:1)
                  </button>
                  {nonMaxHeroes.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setOverShardMode('hero_shard')}
                        className={`inline-flex min-h-[26px] items-center gap-1 rounded-lg border px-2 text-[10px] font-bold ${
                          overShardMode === 'hero_shard'
                            ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                        }`}
                      >
                        → Shard Hero (3:1)
                      </button>
                      {overShardMode === 'hero_shard' && (
                        <select
                          value={targetHeroId}
                          onChange={(e) => setTargetHeroId(e.target.value)}
                          className="min-h-[26px] rounded-lg border border-amber-500/40 bg-zinc-950 px-2 text-[10px] font-bold text-amber-200 outline-none"
                        >
                          {nonMaxHeroes.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name} (★{state.heroAwakening?.[h.id]?.stars ?? 1})
                            </option>
                          ))}
                        </select>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="w-full sm:w-56 shrink-0">
                <QuantityActionControl
                  compact
                  presetMode="percent"
                  maxQty={maxOverConvert}
                  ariaLabelPrefix="Jumlah konversi Over-Shard"
                  variant="gold"
                  onExecute={(qty) =>
                    onConvertOverShards({
                      sourceHeroId: 'all',
                      targetKind: overShardMode,
                      targetHeroId: overShardMode === 'hero_shard' ? targetHeroId : undefined,
                      count: qty,
                    })
                  }
                  formatActionLabel={(qty, isOver) =>
                    isOver
                      ? `Over-Shard Kurang (Maks ${maxOverConvert})`
                      : `Tukar ×${qty} (${qty * overShardUnit} Shard)`
                  }
                />
              </div>
            </div>

            {overShards.entries.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {overShards.entries.map((e) => (
                  <span
                    key={e.heroId}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-black/60 px-2 py-1 text-[10px] text-amber-100"
                  >
                    <img src={e.portrait} alt={e.name} className="h-5 w-5 rounded-full object-cover object-top" />
                    <strong>{e.name} ★{MAX_HERO_STARS}:</strong> {e.shards} Shard
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-[10px] text-zinc-400">
                Belum ada Hero ★{MAX_HERO_STARS} dengan kelebihan Shard saat ini.
              </div>
            )}
          </div>

          {/* Section A: Upcycling T1 -> T5 */}
          <div className="space-y-1.5">
            <h4 className="font-display text-xs font-bold text-emerald-200 flex items-center gap-1.5">
              <RefreshCw className="h-3.5 w-3.5 text-emerald-400" /> Naikkan Tier Bahan Tempa (T1 → T5)
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {upcycleRecipes.map((r) => {
                const maxCnt = getTransmuteMaxCount(state, r);
                const stock =
                  r.inputKind === 'stabilizer'
                    ? (state.consumables.stabilizer ?? 0)
                    : (state.materials[r.inputId as MaterialId] ?? 0);
                return (
                  <div key={r.id} className="rpg-slot flex flex-col justify-between gap-2 rounded-xl border border-zinc-800 p-2.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectItem(r.inputId)}
                        className="h-9 w-9 shrink-0 rounded-lg border border-zinc-700 bg-black/70 p-1 hover:border-amber-400"
                      >
                        <img src={r.inputIcon} alt={r.inputId} className="h-full w-full object-contain" />
                      </button>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <button
                        type="button"
                        onClick={() => onInspectItem(r.outputId === 'reforge' ? 'reforge_essence' : r.outputId)}
                        className="h-9 w-9 shrink-0 rounded-lg border border-emerald-400/60 bg-black/70 p-1 hover:border-amber-400"
                      >
                        <img src={r.outputIcon} alt={r.outputId} className="h-full w-full object-contain" />
                      </button>
                      <div className="min-w-0 leading-tight">
                        <div className="text-[11px] font-bold text-[#f2ece1] truncate">{r.label}</div>
                        <div className="text-[9px] text-zinc-400">
                          Milik: <strong className={stock >= r.inputQty ? 'text-emerald-300' : 'text-rose-400'}>{stock.toLocaleString('id-ID')}</strong> ·{' '}
                          <span className="text-amber-300">{r.goldCost}g/×</span>
                        </div>
                      </div>
                    </div>
                    <QuantityActionControl
                      compact
                      presetMode="percent"
                      maxQty={maxCnt}
                      ariaLabelPrefix={`Jumlah transmutasi ${r.label}`}
                      variant="jade"
                      onExecute={(qty) => onTransmuteMaterial(r.id, qty, { silent: false })}
                      formatActionLabel={(qty, isOver) =>
                        isOver
                          ? `Bahan/Gold Kurang (Maks ${maxCnt})`
                          : `Transmutasi ×${qty.toLocaleString('id-ID')} (+${(qty * r.outputQty).toLocaleString('id-ID')})`
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section B: Surplus Recycling (Stabilizer / Low Ore -> Reforge Essence & Enhance Stones) */}
          <div className="space-y-1.5">
            <h4 className="font-display text-xs font-bold text-purple-200 flex items-center gap-1.5">
              <Recycle className="h-3.5 w-3.5 text-purple-400" /> Daur Ulang Surplus (Stabilizer &amp; Besi → Essence / Batu+)
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {recycleRecipes.map((r) => {
                const maxCnt = getTransmuteMaxCount(state, r);
                const stock =
                  r.inputKind === 'stabilizer'
                    ? (state.consumables.stabilizer ?? 0)
                    : (state.materials[r.inputId as MaterialId] ?? 0);
                return (
                  <div key={r.id} className="rpg-slot flex flex-col justify-between gap-2 rounded-xl border border-purple-500/30 p-2.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectItem(r.inputId)}
                        className="h-9 w-9 shrink-0 rounded-lg border border-zinc-700 bg-black/70 p-1 hover:border-amber-400"
                      >
                        <img src={r.inputIcon} alt={r.inputId} className="h-full w-full object-contain" />
                      </button>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-purple-300" />
                      <button
                        type="button"
                        onClick={() => onInspectItem(r.outputId === 'reforge' ? 'reforge_essence' : r.outputId)}
                        className="h-9 w-9 shrink-0 rounded-lg border border-purple-400/60 bg-black/70 p-1 hover:border-amber-400"
                      >
                        <img src={r.outputIcon} alt={r.outputId} className="h-full w-full object-contain" />
                      </button>
                      <div className="min-w-0 leading-tight">
                        <div className="text-[11px] font-bold text-[#f2ece1] truncate">{r.label}</div>
                        <div className="text-[9px] text-zinc-400">
                          Milik: <strong className={stock >= r.inputQty ? 'text-emerald-300' : 'text-rose-400'}>{stock.toLocaleString('id-ID')}</strong> ·{' '}
                          <span className="text-amber-300">{r.goldCost}g/×</span>
                        </div>
                      </div>
                    </div>
                    <QuantityActionControl
                      compact
                      presetMode="percent"
                      maxQty={maxCnt}
                      ariaLabelPrefix={`Jumlah daur ulang ${r.label}`}
                      variant="gold"
                      onExecute={(qty) => onTransmuteMaterial(r.id, qty, { silent: false })}
                      formatActionLabel={(qty, isOver) =>
                        isOver
                          ? `Bahan/Gold Kurang (Maks ${maxCnt})`
                          : `Daur Ulang ×${qty.toLocaleString('id-ID')} (+${(qty * r.outputQty).toLocaleString('id-ID')})`
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
