import React, { useEffect } from 'react';
import { ArrowRight, Compass, Sparkles, X } from 'lucide-react';
import { ITEM_INFO_CATALOG, RARITY_META } from '../core/engine';
import type { ForgeSubTab, GameState, ItemGuideCategory, MaterialId, PermanentPillId, PotionId, TabId } from '../core/types';

interface Props {
  itemId: string;
  state: GameState;
  onNavigate: (tab: TabId, forgeSubTab?: ForgeSubTab) => void;
  onClose: () => void;
}

const CATEGORY_LABEL: Record<ItemGuideCategory, { label: string; cls: string }> = {
  forge: { label: 'Bahan Tempa', cls: 'border-amber-400/60 bg-amber-950/60 text-amber-200' },
  enhance: { label: 'Penguatan & Altar', cls: 'border-rose-400/60 bg-rose-950/60 text-rose-200' },
  hero: { label: 'Progresi Hero', cls: 'border-sky-400/60 bg-sky-950/60 text-sky-200' },
  currency: { label: 'Mata Uang', cls: 'border-purple-400/60 bg-purple-950/60 text-purple-200' },
};

function getOwnedQuantity(state: GameState, itemId: string): number {
  if (itemId in state.materials) return state.materials[itemId as MaterialId] ?? 0;
  if (itemId === 'stabilizer') return state.consumables.stabilizer ?? 0;
  if (itemId === 'reforge_essence') return state.consumables.reforgeCrystal ?? 0;
  if (itemId === 'star_seal') return state.consumables.starSeal ?? 0;
  if (itemId === 'transfer_scroll') return state.transferScrolls ?? 0;
  if (itemId === 'skill_book') return state.skillBooks ?? 0;
  if (itemId === 'abyss_coin') return state.abyssCoins ?? 0;
  if (itemId === 'boss_medal') return state.bossMedals ?? 0;
  if (itemId === 'arena_coin') return state.arenaCoins ?? 0;
  if (itemId === 'jade_currency') return state.jadeCurrency ?? 0;
  if (itemId === 'relic_ticket') return state.relicChest.tickets ?? 0;
  if (itemId in (state.permanentPills ?? {})) return state.permanentPills[itemId as PermanentPillId] ?? 0;
  if (itemId in state.potions) return state.potions[itemId as Exclude<PotionId, 'stabilizer'>] ?? 0;
  return 0;
}

/** Modern RPG Item & Material Guide Card ("Untuk Apa & Dapat Di Mana" + Direct Go-To Shortcuts) */
export const MaterialInfoModal: React.FC<Props> = ({ itemId, state, onNavigate, onClose }) => {
  const info = ITEM_INFO_CATALOG[itemId];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!info) return null;
  const owned = getOwnedQuantity(state, itemId);
  const rMeta = RARITY_META[info.rarity];
  const catMeta = CATEGORY_LABEL[info.category];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="obsidian-glass murim-ornate flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-amber-500/50 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2.5 border-b border-amber-500/25 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`rpg-slot flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 p-1.5 ${rMeta.border}`}>
              <img
                src={info.icon}
                alt={info.name}
                className={`h-full w-full object-contain drop-shadow ${info.tintStarSeal ? 'icon-star-seal-tint' : ''}`}
              />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold leading-tight text-[#f2ece1] truncate">
                {info.name}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[9px] font-bold">
                <span className={`rounded border px-1.5 py-0.2 ${catMeta.cls}`}>{catMeta.label}</span>
                <span style={{ color: rMeta.color }}>{rMeta.label}</span>
                <span className="text-zinc-500">·</span>
                <span className="text-amber-300">Milik: {owned.toLocaleString('id-ID')}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup info material"
            onClick={onClose}
            className="btn-murim-obsidian flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
          <p className="text-xs leading-relaxed text-zinc-200">{info.description}</p>

          {/* Uses */}
          <div className="rounded-xl border border-zinc-800 bg-black/55 p-2.5 space-y-1.5">
            <div className="font-display text-[11px] font-bold text-amber-200 flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Kegunaan Utama
            </div>
            <ul className="space-y-1 text-[11px] text-zinc-300">
              {info.uses.map((u) => (
                <li key={u} className="flex items-start gap-1.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  <span>{u}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Sources with Direct Navigation */}
          <div className="rounded-xl border border-emerald-500/35 bg-black/55 p-2.5 space-y-1.5">
            <div className="font-display text-[11px] font-bold text-emerald-200 flex items-center gap-1">
              <Compass className="h-3.5 w-3.5 text-emerald-400" /> Lokasi Mendapatkan
            </div>
            <div className="space-y-1.5">
              {info.sources.map((src) => (
                <div
                  key={src.label}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-black/60 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="text-zinc-200 leading-tight">{src.label}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate(src.navTab, src.forgeSubTab);
                    }}
                    className="btn-murim-jade inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[10px] font-bold"
                  >
                    <span>Pergi</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
