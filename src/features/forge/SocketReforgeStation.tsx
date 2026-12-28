import React, { useMemo, useState } from 'react';
import { Check, Gem, RefreshCw, Sparkles, Star, X } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import {
  GEM_KINDS,
  GEM_META,
  RARITY_META,
  SLOT_LABELS,
  getGemFuseSuccessRate,
  getGemStatLabel,
  getItemMaxSockets,
  getItemPowerScore,
} from '../../core/engine';
import type { CraftedItem, GameState, GemKind } from '../../core/types';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { ItemIcon } from '../../components/ItemCard';
import {
  EquipmentBadgeRow,
  EquipmentFilterTabs,
  type EquipOwnershipFilter,
} from '../../components/EquipmentMeta';

interface Props {
  state: GameState;
  selectedItemId: string | null;
  onSelectItemId: (id: string) => void;
  onSocketGem: (itemId: string, gemId: string) => void;
  onUnsocketGem: (itemId: string, gemId: string) => void;
  onFuseGems: (kind: GemKind, tier: number) => { ok: boolean; success: boolean; nextTier: number };
  onFuseAllGems: () => number;
  onRollReforge: (itemId: string) => boolean;
  onApplyReforge: (itemId: string, accept: boolean) => void;
  onGoAscendGem: (gemId: string) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

const GEM_TIER_STYLE: Record<number, string> = {
  1: 'border-slate-500/70',
  2: 'border-sky-400/80',
  3: 'border-purple-400/85 shadow-[0_0_8px_rgba(192,132,252,0.3)]',
  4: 'border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.4)]',
  5: 'border-rose-400 enhance-glow-15',
};

export const SocketReforgeStation: React.FC<Props> = ({
  state,
  selectedItemId,
  onSelectItemId,
  onSocketGem,
  onUnsocketGem,
  onFuseGems,
  onFuseAllGems,
  onRollReforge,
  onApplyReforge,
  onGoAscendGem,
  onToast,
}) => {
  const [shatterMsg, setShatterMsg] = useState<string | null>(null);
  const [ownerFilter, setOwnerFilter] = useState<EquipOwnershipFilter>('all');

  const equippedCount = useMemo(() => state.inventory.filter((i) => !!i.equippedBy).length, [state.inventory]);
  const freeCount = state.inventory.length - equippedCount;

  const sortedItems = useMemo(
    () =>
      state.inventory
        .filter((it) => (ownerFilter === 'all' ? true : ownerFilter === 'equipped' ? !!it.equippedBy : !it.equippedBy))
        .sort(
          (a, b) =>
            (b.equippedBy ? 1 : 0) - (a.equippedBy ? 1 : 0) ||
            getItemMaxSockets(b.rarity) - getItemMaxSockets(a.rarity) ||
            getItemPowerScore(b) - getItemPowerScore(a),
        ),
    [ownerFilter, state.inventory],
  );
  const selected: CraftedItem | undefined = sortedItems.find((i) => i.id === selectedItemId) ?? sortedItems[0];
  const maxSockets = selected ? getItemMaxSockets(selected.rarity) : 0;
  const socketed = selected?.gems ?? [];

  const stackedGems = useMemo(() => {
    const map = new Map<string, { key: string; kind: GemKind; tier: number; stars: number; count: number; sampleId: string }>();
    state.gems.forEach((g) => {
      const stars = g.stars ?? 0;
      const key = `${g.kind}_${g.tier}_${stars}`;
      const ex = map.get(key);
      if (ex) ex.count += 1;
      else map.set(key, { key, kind: g.kind, tier: g.tier, stars, count: 1, sampleId: g.id });
    });
    return Array.from(map.values()).sort(
      (a, b) => b.tier - a.tier || b.stars - a.stars || GEM_KINDS.indexOf(a.kind) - GEM_KINDS.indexOf(b.kind),
    );
  }, [state.gems]);

  const fuseOptions = useMemo(
    () => stackedGems.filter((s) => s.tier < 5 && s.stars === 0 && s.count >= 3),
    [stackedGems],
  );
  const hasSafeT1 = fuseOptions.some((o) => o.tier === 1);

  return (
    <div className="tab-enter grid h-full grid-cols-1 gap-2.5 md:grid-cols-[260px_1fr] lg:grid-cols-[300px_1fr] min-h-0 overflow-hidden">
      {/* Left: Equipment Selector */}
      <aside className="obsidian-glass murim-ornate flex flex-col gap-2 overflow-hidden rounded-2xl border border-emerald-500/30 p-2.5 min-h-0">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-display text-xs font-bold text-emerald-200">Pilih Equipment</h3>
          <span className="text-[10px] text-zinc-400">Epic+ punya socket</span>
        </div>
        <EquipmentFilterTabs
          value={ownerFilter}
          onChange={setOwnerFilter}
          totalCount={state.inventory.length}
          equippedCount={equippedCount}
          freeCount={freeCount}
        />
        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 min-h-0">
          {sortedItems.map((it) => {
            const active = selected?.id === it.id;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => onSelectItemId(it.id)}
                className={`flex w-full items-start gap-2 rounded-xl border p-2 text-left transition-all ${
                  active
                    ? 'border-emerald-400 bg-emerald-950/35'
                    : 'border-zinc-800/90 bg-black/45 hover:border-emerald-500/40'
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
                  <div className="truncate text-[10px] font-bold text-[#f2ece1]">{it.name}</div>
                  <EquipmentBadgeRow item={it} />
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right: Socket, Fuse & Spacious Reforge Desk */}
      <section className="flex flex-col gap-2.5 overflow-y-auto pr-0.5 min-h-0">
        {shatterMsg && (
          <button
            type="button"
            onClick={() => setShatterMsg(null)}
            className="shatter-shake rounded-xl border border-rose-500 bg-rose-950/90 px-3 py-2 text-center text-xs font-bold text-rose-100"
          >
            {shatterMsg}
          </button>
        )}

        {/* Socket & Reforge Row */}
        {selected && (
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {/* Socket Panel */}
            <div className="obsidian-glass murim-ornate rounded-2xl border border-emerald-500/35 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <ItemIcon icon={selected.icon} tint={selected.tint} alt={selected.name} className="h-9 w-9 shrink-0" />
                  <div className="min-w-0">
                    <div className="truncate font-display text-xs font-bold text-emerald-200">
                      Socket Batu Roh ({socketed.length}/{maxSockets})
                    </div>
                    <div className="text-[10px] text-zinc-400 truncate">
                      {selected.name} · {SLOT_LABELS[selected.slot]}
                    </div>
                  </div>
                </div>
              </div>

              {maxSockets > 0 ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {Array.from({ length: maxSockets }, (_, idx) => {
                    const g = socketed[idx];
                    return g ? (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          onUnsocketGem(selected.id, g.id);
                          onToast(`${GEM_META[g.kind].name} T${g.tier} dilepas.`, 'amber');
                        }}
                        className="flex items-center gap-2 rounded-xl border px-2 py-2 text-left text-[10px] hover:brightness-110"
                        style={{
                          color: GEM_META[g.kind].color,
                          borderColor: `${GEM_META[g.kind].color}77`,
                          backgroundColor: GEM_META[g.kind].bg,
                        }}
                      >
                        <img src={GEM_META[g.kind].icon} alt={g.kind} className="h-7 w-7 shrink-0 object-contain" />
                        <div className="min-w-0 leading-tight">
                          <div className="font-bold truncate">
                            {GEM_META[g.kind].name} T{g.tier} {(g.stars ?? 0) > 0 ? `★${g.stars}` : ''} (×)
                          </div>
                          <div className="text-[9px] text-zinc-200 truncate">{getGemStatLabel(g.kind, g.tier, g.stars ?? 0)}</div>
                        </div>
                      </button>
                    ) : (
                      <div
                        key={`empty_${idx}`}
                        className="flex min-h-[52px] items-center justify-center rounded-xl border border-dashed border-emerald-500/45 bg-black/40 text-[10px] text-emerald-300/80"
                      >
                        Ketuk Batu di bawah
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-zinc-700 bg-black/40 p-3 text-center text-[10px] text-zinc-500">
                  Item Common/Rare tidak memiliki slot socket. Pilih item Epic+.
                </div>
              )}
            </div>

            {/* Reforge Desk (Spacious Lama vs Baru) */}
            <div className="obsidian-glass murim-ornate rounded-2xl border border-amber-500/30 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-xs font-bold text-amber-200">Meja Reforge Sub-Stat</h4>
                  <p className="text-[9px] text-zinc-400">
                    Essence: <strong>{state.consumables.reforgeCrystal ?? 0}</strong> · Alternatif: 2 Batu+ + 120g
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (onRollReforge(selected.id)) {
                      audioEngine.playAnvilClang(1);
                      onToast('Kandidat sub-stat baru siap dibandingkan!', 'jade');
                    } else {
                      onToast('Butuh 1 Reforge Essence atau 2 Batu+ + 120g.', 'crimson');
                    }
                  }}
                  className="btn-murim-jade inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-[10px] font-bold"
                >
                  <RefreshCw className="h-3 w-3" /> Acak Ulang
                </button>
              </div>

              {selected.pendingReforge ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div className="rounded-lg border border-zinc-700 bg-black/55 p-2">
                      <div className="font-bold text-zinc-400 mb-1">Sub-Stat Lama</div>
                      {(selected.subStats ?? []).map((s, i) => (
                        <div key={i} className="text-zinc-200">{s.label} +{s.value}{s.suffix}</div>
                      ))}
                    </div>
                    <div className="rounded-lg border border-emerald-400/55 bg-emerald-950/30 p-2">
                      <div className="font-bold text-emerald-300 mb-1">Sub-Stat Baru</div>
                      {selected.pendingReforge.map((s, i) => (
                        <div key={i} className="font-bold text-emerald-200">{s.label} +{s.value}{s.suffix}</div>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onApplyReforge(selected.id, false)}
                      className="btn-murim-obsidian inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                    >
                      <X className="h-3 w-3" /> Batalkan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyReforge(selected.id, true);
                        onToast('Sub-stat baru disimpan!', 'jade');
                      }}
                      className="btn-murim-jade inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg text-[10px] font-bold"
                    >
                      <Check className="h-3 w-3" /> Simpan Baru
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-zinc-800 bg-black/45 p-2 space-y-0.5 text-[10px]">
                  <div className="text-[9px] text-zinc-400 mb-0.5">Sub-Stat Saat Ini:</div>
                  {(selected.subStats ?? []).length > 0 ? (
                    selected.subStats.map((s, i) => (
                      <div key={i} className="flex justify-between text-zinc-200">
                        <span>{s.label}</span>
                        <strong className="text-amber-300">+{s.value}{s.suffix}</strong>
                      </div>
                    ))
                  ) : (
                    <span className="text-zinc-500">Belum ada sub-stat.</span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Gem Fuse & Quick Socket Tray */}
        <div className="obsidian-glass murim-ornate flex-1 flex flex-col gap-2 rounded-2xl border border-emerald-500/30 p-3 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-emerald-200">
              <Gem className="h-4 w-4" />
              Meja Fuse &amp; Pasang Batu Roh ({state.gems.length})
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {fuseOptions.map((opt) => {
                const rate = getGemFuseSuccessRate(opt.tier);
                const risky = opt.tier >= 2;
                if (!risky) {
                  // SAFE T1 -> T2 supports Hold-to-Repeat!
                  return (
                    <HoldRepeatButton
                      key={`fuse_${opt.key}`}
                      repeatBadgePrefix="×"
                      onAction={() => {
                        const res = onFuseGems(opt.kind, 1);
                        if (res.ok && res.success) {
                          audioEngine.playAnvilClang(2);
                          return true;
                        }
                        return false;
                      }}
                      className="btn-murim-gold inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[9px] font-bold"
                    >
                      <img src={GEM_META[opt.kind].icon} alt={opt.kind} className="h-3.5 w-3.5 object-contain" />
                      <span>T1→T2 (100% · Tahan)</span>
                    </HoldRepeatButton>
                  );
                }
                // RISKY T2+ NEVER uses Hold-to-Repeat!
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
                        setShatterMsg(`PECAH! 3× ${GEM_META[opt.kind].name} T${opt.tier} hancur gagal naik ke T${res.nextTier}.`);
                        onToast(`Fuse gagal! 3× ${GEM_META[opt.kind].name} T${opt.tier} pecah!`, 'crimson');
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/60 bg-rose-950/65 px-2 py-1 text-[9px] font-bold text-rose-200 hover:bg-rose-900/75"
                  >
                    <img src={GEM_META[opt.kind].icon} alt={opt.kind} className="h-3.5 w-3.5 object-contain" />
                    <span>T{opt.tier}→T{opt.tier + 1} ({rate}% Risiko Pecah)</span>
                  </button>
                );
              })}
              {hasSafeT1 && (
                <button
                  type="button"
                  onClick={() => {
                    const c = onFuseAllGems();
                    if (c > 0) {
                      audioEngine.playGong('grand');
                      onToast(`Fuse Semua (Aman T1→T2): ${c}× naik ke T2!`, 'amber');
                    }
                  }}
                  className="btn-murim-jade inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[9px] font-bold"
                >
                  <Sparkles className="h-3 w-3" /> Fuse Semua T1→T2
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4 overflow-y-auto pr-1 min-h-0 content-start">
            {stackedGems.map((stack) => {
              const meta = GEM_META[stack.kind];
              const canSock = !!selected && maxSockets > 0 && socketed.length < maxSockets;
              return (
                <div
                  key={stack.key}
                  className={`flex flex-col justify-between gap-1.5 rounded-xl border bg-black/55 p-2 ${GEM_TIER_STYLE[stack.tier] ?? 'border-zinc-700'}`}
                >
                  <div className="flex items-center gap-2">
                    <div className="relative h-10 w-10 shrink-0 rounded-lg bg-black/70 p-0.5">
                      <img src={meta.icon} alt={meta.name} className="h-full w-full object-contain" />
                      <span className="absolute -left-1 -top-1 rounded bg-black/95 px-1 text-[8px] font-bold text-amber-200 border border-zinc-700">
                        T{stack.tier}
                      </span>
                      {stack.stars > 0 && (
                        <span className="absolute -right-1 -top-1 rounded bg-rose-950 px-1 text-[8px] font-bold text-amber-300 border border-amber-400/70">
                          ★{stack.stars}
                        </span>
                      )}
                      <span className="absolute -bottom-1 -right-1 rounded bg-black/95 px-1 text-[8px] font-bold text-zinc-200 border border-zinc-700">
                        ×{stack.count}
                      </span>
                    </div>
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-[10px] font-bold" style={{ color: meta.color }}>
                        {meta.name}
                      </div>
                      <div className="text-[9px] text-zinc-300 truncate">
                        {getGemStatLabel(stack.kind, stack.tier, stack.stars)}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={!canSock}
                      onClick={() => {
                        if (!selected) return;
                        audioEngine.playAnvilClang(2);
                        onSocketGem(selected.id, stack.sampleId);
                        onToast(`${meta.name} T${stack.tier} dipasang!`, 'jade');
                      }}
                      className="btn-murim-jade flex-1 min-h-[26px] rounded-md text-[9px] font-bold disabled:opacity-35"
                    >
                      Pasang
                    </button>
                    {stack.tier === 5 && (
                      <button
                        type="button"
                        onClick={() => onGoAscendGem(stack.sampleId)}
                        className="btn-murim-obsidian inline-flex min-h-[26px] items-center justify-center rounded-md px-1.5 text-[9px] font-bold text-amber-300"
                        title="Buka Altar Ascension Batu T5"
                      >
                        <Star className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {stackedGems.length === 0 && (
              <div className="col-span-full py-6 text-center text-xs text-zinc-500">
                Belum ada Batu Roh bebas di Tas.
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
