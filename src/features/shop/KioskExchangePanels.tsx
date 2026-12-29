import React, { useState } from 'react';
import { Award, Coins, FlaskConical, Info, Package, Skull, Sparkles, Swords, Tag, TowerControl } from 'lucide-react';
import { useGame } from '../../core/GameContext';
import {
  DAILY_KIOSK_OFFERS,
  EXCHANGE_SHOP_ITEMS,
  HEROES,
  MATERIALS,
  POTIONS,
  getTodayKey,
  isTierUnlocked,
} from '../../core/engine';
import type { GameState, MaterialId, PotionId } from '../../core/types';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { QuantityActionControl } from '../../components/QuantityActionControl';

const MAT_UNLOCK_TIER: Record<MaterialId, number> = {
  iron_ore: 1,
  enhance_stone: 1,
  blueprint_scroll: 1,
  jade_crystal: 2,
  demon_core: 3,
  phoenix_ingot: 3,
  dragon_scale: 4,
  celestial_essence: 5,
};

interface KioskProps {
  state: GameState;
  onBuyDailyKiosk: (offerId: string) => boolean;
  onBuyMaterial: (materialId: MaterialId, qty: number, opts?: { silent?: boolean }) => boolean;
  onBuyPotion: (potionId: PotionId, qtyOrOpts?: number | { silent?: boolean }, opts?: { silent?: boolean }) => boolean;
}

/** Sub-Tab 2: Kios Harian (Daily 30–50% Discount Deals + Permanent T1–T5 Materials & Potions) */
export const DailyKioskPanel: React.FC<KioskProps> = ({
  state,
  onBuyDailyKiosk,
  onBuyMaterial,
  onBuyPotion,
}) => {
  const { openItemInfo } = useGame();
  const today = getTodayKey();
  const claims = state.dailyKioskDate === today ? (state.dailyKioskClaims ?? {}) : {};

  // Strictly honor `buyable !== false`: T3–T5 rare materials are NOT infinitely buyable for Gold!
  const unlockedMaterials = MATERIALS.filter(
    (m) => m.buyable !== false && isTierUnlocked(state, MAT_UNLOCK_TIER[m.id]).unlocked,
  );

  return (
    <div className="obsidian-glass murim-ornate flex flex-1 flex-col gap-3 overflow-y-auto rounded-2xl border border-amber-500/35 p-3 min-h-0">
      {/* Section 1: Daily Discounted Offers */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-amber-200 flex items-center gap-1.5">
              <Tag className="h-4 w-4 text-rose-400" /> Promo Diskon Harian (-30% s/d -50%)
            </h3>
            <p className="text-[10px] text-zinc-400">Reset otomatis pukul 00:00 waktu perangkat · Stok terbatas harian</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-black/60 px-2.5 py-1 text-xs font-bold text-amber-300">
            <Coins className="h-3.5 w-3.5" /> {state.gold.toLocaleString('id-ID')}g
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {DAILY_KIOSK_OFFERS.map((offer) => {
            const bought = claims[offer.id] ?? 0;
            const left = Math.max(0, offer.dailyLimit - bought);
            const canBuy = left > 0 && state.gold >= offer.price;
            return (
              <div
                key={offer.id}
                className="rpg-slot relative flex flex-col justify-between gap-2 rounded-xl border border-amber-500/30 p-2.5"
              >
                <span className="absolute right-2 top-2 rounded-md bg-rose-600 px-1.5 py-0.5 text-[9px] font-black text-white shadow">
                  {offer.badge}
                </span>
                <div className="flex items-start gap-2 pr-10">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-black/70 p-1">
                    <img
                      src={offer.icon}
                      alt={offer.label}
                      className={`h-9 w-9 object-contain ${offer.tintStarSeal ? 'icon-star-seal-tint' : ''}`}
                    />
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="text-[11px] font-bold text-[#f2ece1] line-clamp-2">{offer.label}</div>
                    <p className="mt-0.5 text-[9px] text-zinc-400 line-clamp-2">{offer.desc}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
                  <div className="text-[9px]">
                    <span className="line-through text-zinc-500 mr-1">{offer.origPrice.toLocaleString('id-ID')}g</span>
                    <strong className="text-xs text-amber-300">{offer.price.toLocaleString('id-ID')}g</strong>
                    <div className="text-[8px] text-zinc-400">
                      Sisa: <strong className={left > 0 ? 'text-emerald-300' : 'text-rose-400'}>{left}/{offer.dailyLimit}</strong>
                    </div>
                  </div>
                  <HoldRepeatButton
                    disabled={!canBuy}
                    onAction={() => onBuyDailyKiosk(offer.id)}
                    repeatBadgePrefix="×"
                    className="btn-murim-gold min-h-[32px] shrink-0 rounded-lg px-3 text-[10px] font-bold disabled:opacity-35"
                  >
                    {left <= 0 ? 'Habis' : 'Beli'}
                  </HoldRepeatButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Permanent Materials (Buyable Basic Supply Only) with 1x / 10x / 50x */}
      <div className="space-y-2 border-t border-zinc-800 pt-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h3 className="font-display text-xs sm:text-sm font-bold text-emerald-200 flex items-center gap-1.5">
            <Package className="h-4 w-4 text-emerald-400" /> Pasokan Tetap Bahan Dasar
          </h3>
          <span className="text-[9px] text-zinc-400">
            Bahan langka T3–T5 tersedia via Promo Harian, Toko Tukar, Lelang, Alkimia &amp; Dungeon
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {unlockedMaterials.map((mat) => {
            const maxBuy = Math.floor(state.gold / Math.max(1, mat.buyPrice));
            return (
              <div key={mat.id} className="rpg-slot flex flex-col justify-between gap-2 rounded-xl border border-zinc-800 p-2.5 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => openItemInfo(mat.id)}
                    title="Ketuk untuk Panduan Kegunaan & Lokasi Sumber"
                    className="relative shrink-0 rounded-lg hover:ring-1 hover:ring-amber-400"
                  >
                    <img src={mat.icon} alt={mat.name} className="h-10 w-10 rounded-lg bg-black/60 p-1 object-contain border border-zinc-700" />
                    <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/90 text-amber-300 border border-amber-400/50">
                      <Info className="h-2 w-2" />
                    </span>
                  </button>
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-[11px] font-bold text-[#f2ece1]">{mat.name}</div>
                    <div className="text-[9px] text-zinc-400">
                      Milik: <strong className="text-emerald-300">{(state.materials[mat.id] ?? 0).toLocaleString('id-ID')}</strong> ·{' '}
                      <span className="text-amber-300">{mat.buyPrice}g/bh</span>
                    </div>
                  </div>
                </div>
                <QuantityActionControl
                  compact
                  presetMode="fixed"
                  maxQty={maxBuy}
                  ariaLabelPrefix={`Jumlah beli ${mat.name}`}
                  variant="gold"
                  onExecute={(qty) => onBuyMaterial(mat.id, qty, { silent: false })}
                  formatActionLabel={(qty, isOver) =>
                    isOver
                      ? `Kurang Gold (${(qty * mat.buyPrice).toLocaleString('id-ID')}g)`
                      : `Beli ×${qty.toLocaleString('id-ID')} (${(qty * mat.buyPrice).toLocaleString('id-ID')}g)`
                  }
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Permanent Potions & Elixirs */}
      <div className="space-y-2 border-t border-zinc-800 pt-2.5">
        <h3 className="font-display text-xs sm:text-sm font-bold text-sky-200 flex items-center gap-1.5">
          <FlaskConical className="h-4 w-4 text-sky-400" /> Pasokan Pil Qi &amp; Elixir Alkimia
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {POTIONS.map((p) => {
            const owned =
              p.id === 'stabilizer' ? (state.consumables.stabilizer ?? 0) : (state.potions[p.id] ?? 0);
            const maxBuy = Math.floor(state.gold / Math.max(1, p.buyPrice));
            return (
              <div key={p.id} className="rpg-slot flex flex-col justify-between gap-2 rounded-xl border border-zinc-800 p-2.5 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => openItemInfo(p.id)}
                    title="Ketuk untuk Panduan Sumber"
                    className="shrink-0 rounded-lg hover:ring-1 hover:ring-amber-400"
                  >
                    <img src={p.icon} alt={p.name} className="h-9 w-9 object-contain" />
                  </button>
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-[11px] font-bold text-[#f2ece1]">{p.shortName}</div>
                    <div className="text-[9px] text-zinc-400">
                      Milik: <strong className="text-sky-300">{owned.toLocaleString('id-ID')}</strong> ·{' '}
                      <span className="text-amber-300">{p.buyPrice}g</span>
                    </div>
                  </div>
                </div>
                <QuantityActionControl
                  compact
                  presetMode="fixed"
                  maxQty={maxBuy}
                  ariaLabelPrefix={`Jumlah beli ${p.shortName}`}
                  variant="obsidian"
                  onExecute={(qty) => onBuyPotion(p.id, qty, { silent: false })}
                  formatActionLabel={(qty, isOver) =>
                    isOver
                      ? `Kurang Gold`
                      : `Beli ×${qty.toLocaleString('id-ID')} (${(qty * p.buyPrice).toLocaleString('id-ID')}g)`
                  }
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface ExchangeProps {
  state: GameState;
  onBuyExchangeShop: (itemId: string, chosenHeroId?: string) => boolean;
}

/** Sub-Tab 3: Toko Tukar (Abyss Coins & Boss Medals Exchange Shop) */
export const ExchangeShopPanel: React.FC<ExchangeProps> = ({ state, onBuyExchangeShop }) => {
  const { openItemInfo } = useGame();
  const [chosenHeroId, setChosenHeroId] = useState<string>(HEROES[0].id);
  const today = getTodayKey();
  const claims = state.dailyKioskDate === today ? (state.exchangeShopClaims ?? {}) : {};

  const abyssItems = EXCHANGE_SHOP_ITEMS.filter((x) => x.currency === 'abyssCoins');
  const bossItems = EXCHANGE_SHOP_ITEMS.filter((x) => x.currency === 'bossMedals');
  const arenaItems = EXCHANGE_SHOP_ITEMS.filter((x) => x.currency === 'arenaCoins');

  return (
    <div className="obsidian-glass murim-ornate flex flex-1 flex-col gap-3 overflow-y-auto rounded-2xl border border-purple-500/35 p-3 min-h-0">
      {/* Currency Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/55 px-3 py-2">
        <div>
          <h3 className="font-display text-sm font-bold text-purple-200 flex items-center gap-1.5">
            <Award className="h-4 w-4 text-amber-300" /> Toko Tukar Kehormatan Murim
          </h3>
          <p className="text-[10px] text-zinc-400">
            Kumpulkan Koin Abyss, Lencana Boss, &amp; Koin Arena Murim untuk menukar material endgame.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <button
            type="button"
            onClick={() => openItemInfo('abyss_coin')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/50 bg-purple-950/60 px-2.5 py-1 text-purple-200 hover:border-amber-400"
            title="Ketuk untuk Panduan Sumber Koin Abyss"
          >
            <TowerControl className="h-3.5 w-3.5 text-purple-300" />
            Koin Abyss: {(state.abyssCoins ?? 0).toLocaleString('id-ID')}
          </button>
          <button
            type="button"
            onClick={() => openItemInfo('boss_medal')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-950/60 px-2.5 py-1 text-rose-200 hover:border-amber-400"
            title="Ketuk untuk Panduan Sumber Lencana Boss"
          >
            <Skull className="h-3.5 w-3.5 text-rose-300" />
            Lencana Boss: {(state.bossMedals ?? 0).toLocaleString('id-ID')}
          </button>
          <button
            type="button"
            onClick={() => openItemInfo('arena_coin')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/55 bg-amber-950/60 px-2.5 py-1 text-amber-200 hover:border-amber-300"
            title="Ketuk untuk Panduan Sumber Koin Arena"
          >
            <Swords className="h-3.5 w-3.5 text-amber-300" />
            Koin Arena: {(state.arenaCoins ?? 0).toLocaleString('id-ID')}
          </button>
        </div>
      </div>

      {/* Section 1: Abyss Coins Exchange */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display text-xs sm:text-sm font-bold text-purple-200 flex items-center gap-1.5">
            <TowerControl className="h-3.5 w-3.5 text-purple-400" /> Penukaran Koin Abyss
          </h4>
          <label className="inline-flex items-center gap-1.5 text-[10px] text-zinc-300">
            <span>Target Hero Shard:</span>
            <select
              value={chosenHeroId}
              onChange={(e) => setChosenHeroId(e.target.value)}
              className="rounded-lg border border-purple-500/40 bg-zinc-950 px-2 py-1 text-[10px] font-bold text-amber-200 outline-none"
            >
              {HEROES.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} (Regu {h.squadId ?? 1})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {abyssItems.map((it) => {
            const bought = claims[it.id] ?? 0;
            const left = Math.max(0, it.dailyLimit - bought);
            const canBuy = left > 0 && (state.abyssCoins ?? 0) >= it.cost;
            const heroPreview =
              it.kind === 'hero_shard_5' ? HEROES.find((h) => h.id === chosenHeroId)?.portrait ?? it.icon : it.icon;

            return (
              <div key={it.id} className="rpg-slot relative flex flex-col justify-between gap-2 rounded-xl border border-purple-500/35 p-2.5">
                {it.badge && (
                  <span className="absolute right-2 top-2 rounded bg-purple-600 px-1.5 py-0.2 text-[8px] font-black text-white">
                    {it.badge}
                  </span>
                )}
                <div className="flex items-start gap-2">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-purple-400/40 bg-black/70 p-1">
                    <img
                      src={heroPreview}
                      alt={it.label}
                      className={`h-9 w-9 ${it.kind === 'hero_shard_5' ? 'rounded-full object-cover object-top' : 'object-contain'}`}
                    />
                  </div>
                  <div className="min-w-0 leading-tight pr-14">
                    <div className="text-[11px] font-bold text-[#f2ece1] line-clamp-2">{it.label}</div>
                    <p className="mt-0.5 text-[9px] text-zinc-400 line-clamp-2">{it.desc}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1.5 border-t border-zinc-800/80 pt-1.5">
                  <div className="text-[9px]">
                    <div className="font-bold text-purple-200">{it.cost} Koin Abyss</div>
                    <div className="text-[8px] text-zinc-400">
                      Batas: <strong className={left > 0 ? 'text-emerald-300' : 'text-rose-400'}>{left}/{it.dailyLimit}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onBuyExchangeShop(it.id, it.kind === 'hero_shard_5' ? chosenHeroId : undefined)}
                    className="btn-murim-jade min-h-[30px] shrink-0 rounded-lg px-2.5 text-[10px] font-bold disabled:opacity-35"
                  >
                    {left <= 0 ? 'Habis' : 'Tukar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Boss Medals Exchange */}
      <div className="space-y-2 border-t border-zinc-800 pt-2.5">
        <h4 className="font-display text-xs sm:text-sm font-bold text-rose-200 flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-rose-400" /> Penukaran Lencana Boss (Endgame)
        </h4>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {bossItems.map((it) => {
            const bought = claims[it.id] ?? 0;
            const left = Math.max(0, it.dailyLimit - bought);
            const canBuy = left > 0 && (state.bossMedals ?? 0) >= it.cost;

            return (
              <div key={it.id} className="rpg-slot relative flex flex-col justify-between gap-2 rounded-xl border border-rose-500/35 p-2.5">
                {it.badge && (
                  <span className="absolute right-2 top-2 rounded bg-rose-600 px-1.5 py-0.2 text-[8px] font-black text-white">
                    {it.badge}
                  </span>
                )}
                <div className="flex items-start gap-2">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-400/40 bg-black/70 p-1">
                    <img
                      src={it.icon}
                      alt={it.label}
                      className={`h-9 w-9 object-contain ${it.tintStarSeal ? 'icon-star-seal-tint' : ''}`}
                    />
                  </div>
                  <div className="min-w-0 leading-tight pr-14">
                    <div className="text-[11px] font-bold text-[#f2ece1] line-clamp-2">{it.label}</div>
                    <p className="mt-0.5 text-[9px] text-zinc-400 line-clamp-2">{it.desc}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1.5 border-t border-zinc-800/80 pt-1.5">
                  <div className="text-[9px]">
                    <div className="font-bold text-rose-200">{it.cost} Lencana Boss</div>
                    <div className="text-[8px] text-zinc-400">
                      Batas: <strong className={left > 0 ? 'text-emerald-300' : 'text-rose-400'}>{left}/{it.dailyLimit}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onBuyExchangeShop(it.id)}
                    className="btn-murim-gold min-h-[30px] shrink-0 rounded-lg px-3 text-[10px] font-bold disabled:opacity-35"
                  >
                    {left <= 0 ? 'Habis' : 'Tukar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Arena Coins Exchange (Koin Arena Murim) */}
      <div className="space-y-2 border-t border-zinc-800 pt-2.5">
        <h4 className="font-display text-xs sm:text-sm font-bold text-amber-200 flex items-center gap-1.5">
          <Swords className="h-3.5 w-3.5 text-amber-400" /> Penukaran Koin Arena (Duel 4v4)
        </h4>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {arenaItems.map((it) => {
            const bought = claims[it.id] ?? 0;
            const left = Math.max(0, it.dailyLimit - bought);
            const canBuy = left > 0 && (state.arenaCoins ?? 0) >= it.cost;
            const heroPreview =
              it.kind === 'hero_shard_5' ? HEROES.find((h) => h.id === chosenHeroId)?.portrait ?? it.icon : it.icon;

            return (
              <div key={it.id} className="rpg-slot relative flex flex-col justify-between gap-2 rounded-xl border border-amber-500/35 p-2.5">
                {it.badge && (
                  <span className="absolute right-2 top-2 rounded bg-amber-600 px-1.5 py-0.2 text-[8px] font-black text-black">
                    {it.badge}
                  </span>
                )}
                <div className="flex items-start gap-2">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-black/70 p-1">
                    <img
                      src={heroPreview}
                      alt={it.label}
                      className={`h-9 w-9 ${it.kind === 'hero_shard_5' ? 'rounded-full object-cover object-top' : 'object-contain'} ${it.tintStarSeal ? 'icon-star-seal-tint' : ''}`}
                    />
                  </div>
                  <div className="min-w-0 leading-tight pr-14">
                    <div className="text-[11px] font-bold text-[#f2ece1] line-clamp-2">{it.label}</div>
                    <p className="mt-0.5 text-[9px] text-zinc-400 line-clamp-2">{it.desc}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1.5 border-t border-zinc-800/80 pt-1.5">
                  <div className="text-[9px]">
                    <div className="font-bold text-amber-200">{it.cost} Koin Arena</div>
                    <div className="text-[8px] text-zinc-400">
                      Batas: <strong className={left > 0 ? 'text-emerald-300' : 'text-rose-400'}>{left}/{it.dailyLimit}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onBuyExchangeShop(it.id, it.kind === 'hero_shard_5' ? chosenHeroId : undefined)}
                    className="btn-murim-gold min-h-[30px] shrink-0 rounded-lg px-2.5 text-[10px] font-bold disabled:opacity-35"
                  >
                    {left <= 0 ? 'Habis' : 'Tukar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
