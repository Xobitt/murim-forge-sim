import React, { useCallback, useEffect, useState } from 'react';
import {
  Anvil,
  Store,
  Backpack,
  Compass,
  Coins,
  Award,
  Volume2,
  VolumeX,
  ArrowUpCircle,
  Calendar,
  X,
  Sparkles,
} from 'lucide-react';
import { audioEngine } from './game/audio';
import {
  EVENT_MAP,
  MARKET_EVENTS,
  MATERIAL_MAP,
  MATERIALS,
  SLOT_ORDER,
  WORKSHOP_META,
  canAffordMaterials,
  createCraftedItem,
  generateCustomer,
  getEnhanceInfo,
  getItemPowerScore,
  getSalvageYield,
  getUpgradeCost,
  loadGameState,
  resolveExpedition,
  saveGameState,
  buildExpedition,
} from './game/engine';
import type {
  BlueprintDef,
  CraftedItem,
  GameState,
  MaterialId,
  OfflineReward,
  SlotId,
  TabId,
  WorkshopKey,
} from './types';
import { ForgeCanvas } from './components/ForgeCanvas';
import { ShopTab } from './components/ShopTab';
import { InventoryTab } from './components/InventoryTab';
import { ExpeditionTab } from './components/ExpeditionTab';

interface Toast {
  id: number;
  msg: string;
  tone: 'amber' | 'jade' | 'crimson';
}

export function App() {
  const [boot] = useState(() => loadGameState());
  const [state, setState] = useState<GameState>(boot.state);
  const [offlineReward, setOfflineReward] = useState<OfflineReward | null>(boot.offlineReward);
  const [activeTab, setActiveTab] = useState<TabId>('forge');
  const [showUpgrades, setShowUpgrades] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const event = EVENT_MAP[state.eventId] ?? MARKET_EVENTS[0];

  const pushToast = useCallback((msg: string, tone: 'amber' | 'jade' | 'crimson' = 'amber') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, msg, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // Sync audio settings & unlock on first user interaction
  useEffect(() => {
    audioEngine.setSettings(state.audio);
  }, [state.audio]);

  useEffect(() => {
    const unlockOnce = () => {
      audioEngine.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Persist to localStorage automatically
  useEffect(() => {
    saveGameState(state);
  }, [state]);

  // Tick active expeditions to completion
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setState((prev) => {
        const hasDue = prev.expeditions.some((e) => !e.completed && now >= e.startedAt + e.durationMs);
        if (!hasDue) return prev;
        return {
          ...prev,
          expeditions: prev.expeditions.map((e) =>
            !e.completed && now >= e.startedAt + e.durationMs ? resolveExpedition(prev, e) : e,
          ),
        };
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, []);

  const handleStartForge = useCallback(
    (blueprint: BlueprintDef): boolean => {
      let ok = false;
      setState((prev) => {
        if (!canAffordMaterials(prev.materials, blueprint.materials)) return prev;
        ok = true;
        const nextMats = { ...prev.materials };
        (Object.entries(blueprint.materials) as [MaterialId, number][]).forEach(([mid, amt]) => {
          nextMats[mid] = Math.max(0, (nextMats[mid] ?? 0) - amt);
        });
        return { ...prev, materials: nextMats };
      });
      return ok;
    },
    [],
  );

  const handleCompleteForge = useCallback(
    (blueprint: BlueprintDef, qualityScore: number): CraftedItem => {
      const item = createCraftedItem(blueprint, qualityScore, state.upgrades.anvil);
      setState((prev) => ({
        ...prev,
        inventory: [item, ...prev.inventory],
        mastery: { ...prev.mastery, [blueprint.id]: (prev.mastery[blueprint.id] ?? 0) + 1 },
        stats: { ...prev.stats, totalForged: prev.stats.totalForged + 1 },
      }));
      return item;
    },
    [state.upgrades.anvil],
  );

  const handleSellItem = useCallback((customerId: string, itemId: string, price: number, repDelta: number) => {
    setState((prev) => {
      const maxQueue = 2 + prev.upgrades.rack;
      const remaining = prev.customers.filter((c) => c.id !== customerId);
      while (remaining.length < Math.min(5, maxQueue)) {
        remaining.push(generateCustomer(prev));
      }
      const nextSales = prev.salesToday + 1;
      const advanceDay = nextSales >= 4;
      const nextDay = advanceDay ? prev.day + 1 : prev.day;
      const nextEventId = advanceDay ? MARKET_EVENTS[nextDay % MARKET_EVENTS.length].id : prev.eventId;

      return {
        ...prev,
        gold: prev.gold + price,
        reputation: prev.reputation + repDelta,
        day: nextDay,
        salesToday: advanceDay ? 0 : nextSales,
        eventId: nextEventId,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
        customers: remaining,
        stats: { ...prev.stats, totalSold: prev.stats.totalSold + 1 },
      };
    });
  }, []);

  const handleNegotiate = useCallback(
    (customerId: string, action: 'surcharge' | 'discount' | 'decline') => {
      setState((prev) => {
        if (action === 'decline') {
          const rest = prev.customers.filter((c) => c.id !== customerId);
          rest.push(generateCustomer(prev));
          return { ...prev, customers: rest };
        }
        const updated = prev.customers
          .map((c) => {
            if (c.id !== customerId) return c;
            if (action === 'surcharge') {
              return {
                ...c,
                surcharged: true,
                priceMult: c.priceMult * 1.25,
                patience: c.patience - 35,
              };
            }
            return {
              ...c,
              discounted: true,
              priceMult: c.priceMult * 0.85,
              patience: Math.min(c.maxPatience, c.patience + 20),
            };
          })
          .filter((c) => c.patience > 0);
        if (updated.length < prev.customers.length) {
          pushToast('Pelanggan kehilangan kesabaran dan pergi!', 'crimson');
          updated.push(generateCustomer(prev));
        }
        return {
          ...prev,
          reputation: action === 'discount' ? prev.reputation + 5 : prev.reputation,
          customers: updated,
        };
      });
    },
    [pushToast],
  );

  const handleBuyMaterial = useCallback((materialId: MaterialId, qty: number) => {
    const def = MATERIAL_MAP[materialId];
    const total = def.buyPrice * qty;
    setState((prev) => {
      if (prev.gold < total) return prev;
      return {
        ...prev,
        gold: prev.gold - total,
        materials: { ...prev.materials, [materialId]: (prev.materials[materialId] ?? 0) + qty },
      };
    });
  }, []);

  const handleToggleLock = useCallback((itemId: string) => {
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.map((it) => (it.id === itemId ? { ...it, locked: !it.locked } : it)),
    }));
  }, []);

  const handleEnhance = useCallback(
    (itemId: string): { success: boolean; level: number; milestone: boolean } | null => {
      const target = state.inventory.find((i) => i.id === itemId);
      if (!target || target.enhanceLevel >= 15) return null;
      const info = getEnhanceInfo(target);
      if (state.gold < info.goldCost || (state.materials.enhance_stone ?? 0) < info.stoneCost) return null;

      const success = Math.random() * 100 <= info.effectiveChance;
      const newLevel = success ? target.enhanceLevel + 1 : target.enhanceLevel;
      const newPity = success ? 0 : Math.min(100, target.enhancePity + 20);

      setState((prev) => ({
        ...prev,
        gold: prev.gold - info.goldCost,
        materials: { ...prev.materials, enhance_stone: prev.materials.enhance_stone - info.stoneCost },
        inventory: prev.inventory.map((it) =>
          it.id === itemId ? { ...it, enhanceLevel: newLevel, enhancePity: newPity } : it,
        ),
        stats: { ...prev.stats, highestEnhance: Math.max(prev.stats.highestEnhance, newLevel) },
      }));

      return { success, level: newLevel, milestone: info.isMilestone };
    },
    [state.gold, state.inventory, state.materials.enhance_stone],
  );

  const handleSalvageOne = useCallback((itemId: string) => {
    setState((prev) => {
      const item = prev.inventory.find((i) => i.id === itemId);
      if (!item || item.locked || item.equippedBy) return prev;
      const ev = EVENT_MAP[prev.eventId] ?? MARKET_EVENTS[0];
      const gained = getSalvageYield(item, ev);
      const nextMats = { ...prev.materials };
      (Object.entries(gained) as [MaterialId, number][]).forEach(([k, v]) => {
        nextMats[k] = (nextMats[k] ?? 0) + v;
      });
      return {
        ...prev,
        materials: nextMats,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
      };
    });
  }, []);

  const handleAutoSalvage = useCallback((): { count: number } => {
    let count = 0;
    setState((prev) => {
      const ev = EVENT_MAP[prev.eventId] ?? MARKET_EVENTS[0];
      const toSalvage = prev.inventory.filter(
        (i) => !i.locked && !i.equippedBy && (i.rarity === 'common' || i.rarity === 'rare'),
      );
      if (toSalvage.length === 0) return prev;
      count = toSalvage.length;
      const ids = new Set(toSalvage.map((i) => i.id));
      const nextMats = { ...prev.materials };
      toSalvage.forEach((it) => {
        const gained = getSalvageYield(it, ev);
        (Object.entries(gained) as [MaterialId, number][]).forEach(([k, v]) => {
          nextMats[k] = (nextMats[k] ?? 0) + v;
        });
      });
      return {
        ...prev,
        materials: nextMats,
        inventory: prev.inventory.filter((i) => !ids.has(i.id)),
      };
    });
    return { count };
  }, []);

  const handleEquipItem = useCallback((heroId: string, slot: SlotId, itemId: string | null) => {
    setState((prev) => {
      const nextLoadouts = { ...prev.heroLoadouts };
      const currentHero = { ...(nextLoadouts[heroId] ?? {}) };
      const oldItemId = currentHero[slot];
      if (itemId) currentHero[slot] = itemId;
      else delete currentHero[slot];
      nextLoadouts[heroId] = currentHero;

      const nextInv = prev.inventory.map((it) => {
        if (it.id === oldItemId && it.id !== itemId) return { ...it, equippedBy: null };
        if (it.id === itemId) return { ...it, equippedBy: heroId };
        return it;
      });
      return { ...prev, heroLoadouts: nextLoadouts, inventory: nextInv };
    });
  }, []);

  const handleAutoEquipHero = useCallback((heroId: string) => {
    setState((prev) => {
      const nextLoadouts = { ...prev.heroLoadouts };
      const heroLoad = { ...(nextLoadouts[heroId] ?? {}) };
      const assigned = new Map<string, string | null>();
      prev.inventory.forEach((i) => assigned.set(i.id, i.equippedBy));

      SLOT_ORDER.forEach((slot) => {
        const candidates = prev.inventory
          .filter((i) => i.slot === slot && (assigned.get(i.id) === null || assigned.get(i.id) === heroId))
          .sort((a, b) => getItemPowerScore(b) - getItemPowerScore(a));
        const best = candidates[0];
        if (!best) return;
        const prevId = heroLoad[slot];
        if (prevId && prevId !== best.id) assigned.set(prevId, null);
        heroLoad[slot] = best.id;
        assigned.set(best.id, heroId);
      });

      nextLoadouts[heroId] = heroLoad;
      return {
        ...prev,
        heroLoadouts: nextLoadouts,
        inventory: prev.inventory.map((i) => ({ ...i, equippedBy: assigned.get(i.id) ?? null })),
      };
    });
  }, []);

  const handleStartExpedition = useCallback((dungeonId: string, heroIds: string[]) => {
    setState((prev) => ({
      ...prev,
      expeditions: [buildExpedition(prev, dungeonId, heroIds), ...prev.expeditions],
    }));
  }, []);

  const handleClaimExpedition = useCallback(
    (expeditionId: string) => {
      setState((prev) => {
        const exp = prev.expeditions.find((e) => e.id === expeditionId);
        if (!exp || !exp.completed) return prev;
        const nextMats = { ...prev.materials };
        (Object.entries(exp.rewardMaterials ?? {}) as [MaterialId, number][]).forEach(([k, v]) => {
          nextMats[k] = (nextMats[k] ?? 0) + v;
        });
        return {
          ...prev,
          gold: prev.gold + (exp.rewardGold ?? 0),
          materials: nextMats,
          expeditions: prev.expeditions.filter((e) => e.id !== expeditionId),
          stats: { ...prev.stats, totalExpeditions: prev.stats.totalExpeditions + 1 },
        };
      });
      pushToast('Hadiah ekspedisi diklaim!', 'amber');
    },
    [pushToast],
  );

  const handleBuyUpgrade = useCallback(
    (key: WorkshopKey) => {
      const meta = WORKSHOP_META[key];
      const current = state.upgrades[key];
      if (current >= meta.maxLevel) return;
      const cost = getUpgradeCost(key, current);
      if (state.gold < cost) {
        pushToast('Gold tidak cukup untuk upgrade bengkel!', 'crimson');
        return;
      }
      audioEngine.playGong('medium');
      setState((prev) => ({
        ...prev,
        gold: prev.gold - cost,
        upgrades: { ...prev.upgrades, [key]: current + 1 },
      }));
      pushToast(`${meta.name} naik ke Level ${current + 1}!`, 'jade');
    },
    [pushToast, state.gold, state.upgrades],
  );

  const handleNextDay = useCallback(() => {
    setState((prev) => {
      const nextDay = prev.day + 1;
      const nextEvent = MARKET_EVENTS[nextDay % MARKET_EVENTS.length];
      pushToast(`Hari ${nextDay}: ${nextEvent.name} (${nextEvent.badge})`, 'amber');
      return {
        ...prev,
        day: nextDay,
        salesToday: 0,
        eventId: nextEvent.id,
        customers: [generateCustomer(prev), generateCustomer(prev), generateCustomer(prev)],
      };
    });
  }, [pushToast]);

  const completedExpCount = state.expeditions.filter((e) => e.completed).length;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0b0b0f] text-[#f2ece1]">
      {/* Top HUD Bar */}
      <header className="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-gradient-to-r from-[#121019] via-[#171420] to-[#121019] px-3 py-2 shadow-lg">
        {/* Brand & Day/Event */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/60 bg-amber-500/15 text-amber-300">
              <Anvil className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <h1 className="font-display text-sm font-bold tracking-wider text-amber-200">MURIM FORGE</h1>
              <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
                <Calendar className="h-3 w-3 text-amber-400/80" />
                <span>Hari {state.day}</span>
                <button
                  type="button"
                  onClick={handleNextDay}
                  className="ml-1 rounded bg-zinc-800 px-1.5 py-0.2 text-[9px] text-amber-300 hover:bg-zinc-700"
                  title="Ganti Hari & Event Pasar"
                >
                  +Hari
                </button>
              </div>
            </div>
          </div>

          <div
            className="hidden items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[10px] font-semibold md:flex"
            title={event.description}
            style={{
              color: event.color,
              borderColor: `${event.color}55`,
              backgroundColor: `${event.color}18`,
            }}
          >
            <Sparkles className="h-3 w-3" />
            <span>{event.name}:</span>
            <span className="font-bold">{event.badge}</span>
          </div>
        </div>

        {/* Currencies & Compact Material Strip */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-black/50 px-2.5 py-1 text-xs font-bold text-amber-300">
            <Coins className="h-3.5 w-3.5" />
            {state.gold.toLocaleString('id-ID')}g
          </div>
          <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-black/50 px-2 py-1 text-xs font-bold text-emerald-300">
            <Award className="h-3.5 w-3.5" />
            {state.reputation}
          </div>

          <div className="hidden items-center gap-1.5 rounded-xl border border-zinc-800 bg-black/45 px-2 py-1 xl:flex">
            {MATERIALS.map((mat) => (
              <div
                key={mat.id}
                title={`${mat.name}: ${state.materials[mat.id] ?? 0}`}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-200"
              >
                <img src={mat.icon} alt={mat.shortName} className="h-4 w-4 object-contain" />
                <span>{state.materials[mat.id] ?? 0}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowUpgrades(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-900/50"
          >
            <ArrowUpCircle className="h-3.5 w-3.5" />
            Upgrade
          </button>

          {/* Audio Controls */}
          <div className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-black/50 px-2 py-1">
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, audio: { ...prev.audio, muted: !prev.audio.muted } }))}
              className="text-amber-300 hover:text-amber-200"
              title="Mute / Unmute"
            >
              {state.audio.muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <label className="hidden items-center gap-1 text-[9px] text-zinc-400 sm:flex">
              BGM
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.audio.bgmVolume}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, audio: { ...prev.audio, bgmVolume: parseFloat(e.target.value) } }))
                }
                className="w-12 accent-amber-400"
              />
            </label>
            <label className="hidden items-center gap-1 text-[9px] text-zinc-400 sm:flex">
              SFX
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.audio.sfxVolume}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, audio: { ...prev.audio, sfxVolume: parseFloat(e.target.value) } }))
                }
                className="w-12 accent-amber-400"
              />
            </label>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-hidden p-3 min-h-0">
        {activeTab === 'forge' && (
          <ForgeCanvas
            state={state}
            onStartForge={handleStartForge}
            onCompleteForge={handleCompleteForge}
            onToast={pushToast}
          />
        )}
        {activeTab === 'shop' && (
          <ShopTab
            state={state}
            onSellItem={handleSellItem}
            onNegotiate={handleNegotiate}
            onBuyMaterial={handleBuyMaterial}
            onToast={pushToast}
          />
        )}
        {activeTab === 'inventory' && (
          <InventoryTab
            state={state}
            onToggleLock={handleToggleLock}
            onEnhance={handleEnhance}
            onSalvageOne={handleSalvageOne}
            onAutoSalvage={handleAutoSalvage}
            onToast={pushToast}
          />
        )}
        {activeTab === 'expedition' && (
          <ExpeditionTab
            state={state}
            onEquipItem={handleEquipItem}
            onAutoEquipHero={handleAutoEquipHero}
            onStartExpedition={handleStartExpedition}
            onClaimExpedition={handleClaimExpedition}
            onToast={pushToast}
          />
        )}
      </main>

      {/* Bottom 4-Tab Navigation Bar */}
      <nav className="z-30 grid grid-cols-4 gap-2 border-t border-amber-500/25 bg-[#121019]/95 px-3 py-2 backdrop-blur-md">
        <NavButton
          active={activeTab === 'forge'}
          icon={<Anvil className="h-4 w-4" />}
          label="Bengkel Tempa"
          onClick={() => setActiveTab('forge')}
        />
        <NavButton
          active={activeTab === 'shop'}
          icon={<Store className="h-4 w-4" />}
          label="Toko Senjata"
          badge={state.customers.length}
          onClick={() => setActiveTab('shop')}
        />
        <NavButton
          active={activeTab === 'inventory'}
          icon={<Backpack className="h-4 w-4" />}
          label="Inventori & +15"
          badge={state.inventory.length}
          onClick={() => setActiveTab('inventory')}
        />
        <NavButton
          active={activeTab === 'expedition'}
          icon={<Compass className="h-4 w-4" />}
          label="Ekspedisi Hero"
          badge={completedExpCount > 0 ? completedExpCount : state.expeditions.length || undefined}
          badgeTone={completedExpCount > 0 ? 'emerald' : 'sky'}
          onClick={() => setActiveTab('expedition')}
        />
      </nav>

      {/* Toast stack */}
      <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-xl backdrop-blur-md ${
              t.tone === 'jade'
                ? 'border-emerald-400/60 bg-emerald-950/90 text-emerald-100'
                : t.tone === 'crimson'
                  ? 'border-rose-400/60 bg-rose-950/90 text-rose-100'
                  : 'border-amber-400/60 bg-amber-950/90 text-amber-100'
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>

      {/* Workshop Upgrades Modal */}
      {showUpgrades && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="obsidian-glass w-full max-w-lg rounded-2xl border border-amber-500/40 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-amber-200">Upgrade Bengkel</h2>
                <p className="text-xs text-zinc-400">Tingkatkan kualitas tempa, harga toko, dan kecepatan idle.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowUpgrades(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(Object.keys(WORKSHOP_META) as WorkshopKey[]).map((key) => {
                const meta = WORKSHOP_META[key];
                const lv = state.upgrades[key];
                const maxed = lv >= meta.maxLevel;
                const cost = getUpgradeCost(key, lv);
                return (
                  <div key={key} className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-black/50 p-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-amber-300">{meta.name}</span>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200">
                          Lv {lv}/{meta.maxLevel}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-400">{meta.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={maxed || state.gold < cost}
                      onClick={() => handleBuyUpgrade(key)}
                      className={`mt-3 w-full rounded-xl py-1.5 text-xs font-bold transition-all ${
                        maxed
                          ? 'bg-emerald-950/50 text-emerald-300 border border-emerald-500/30 cursor-default'
                          : state.gold >= cost
                            ? 'bg-gradient-to-r from-amber-600 to-orange-500 text-black hover:brightness-110'
                            : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      {maxed ? 'Maksimal' : `Upgrade (${cost}g)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Offline Idle Rewards Modal */}
      {offlineReward && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="obsidian-glass w-full max-w-sm rounded-2xl border border-emerald-400/50 p-5 text-center shadow-2xl">
            <h2 className="font-display text-lg font-bold text-emerald-300">Hadiah Idle Offline!</h2>
            <p className="mt-1 text-xs text-zinc-300">
              Murid bengkelmu bekerja selama {Math.round(offlineReward.secondsAway / 60)} menit saat kamu pergi.
            </p>
            <div className="my-4 rounded-xl bg-black/50 p-3 space-y-1.5 text-sm">
              <div className="font-bold text-amber-300">+{offlineReward.gold} Gold</div>
              {(Object.entries(offlineReward.materials) as [MaterialId, number][]).map(([k, v]) => (
                <div key={k} className="inline-flex items-center gap-1.5 mx-2 text-xs text-zinc-200">
                  <img src={MATERIAL_MAP[k].icon} alt={MATERIAL_MAP[k].shortName} className="h-4 w-4" />+{v}{' '}
                  {MATERIAL_MAP[k].shortName}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                audioEngine.playCoins();
                setState((prev) => {
                  const nextMats = { ...prev.materials };
                  (Object.entries(offlineReward.materials) as [MaterialId, number][]).forEach(([k, v]) => {
                    nextMats[k] = (nextMats[k] ?? 0) + v;
                  });
                  return { ...prev, gold: prev.gold + offlineReward.gold, materials: nextMats };
                });
                setOfflineReward(null);
              }}
              className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 py-2 text-xs font-bold text-black hover:brightness-110"
            >
              Klaim Semua
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const NavButton: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  badgeTone?: 'amber' | 'emerald' | 'sky';
  onClick: () => void;
}> = ({ active, icon, label, badge, badgeTone = 'amber', onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`relative flex items-center justify-center gap-2 rounded-xl border py-2 text-xs font-bold transition-all ${
      active
        ? 'border-amber-400/80 bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 text-amber-200 shadow-inner'
        : 'border-zinc-800/80 bg-black/40 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
    }`}
  >
    {icon}
    <span className="truncate">{label}</span>
    {badge !== undefined && badge > 0 && (
      <span
        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
          badgeTone === 'emerald'
            ? 'bg-emerald-500 text-black'
            : badgeTone === 'sky'
              ? 'bg-sky-500 text-black'
              : 'bg-amber-500/90 text-black'
        }`}
      >
        {badge}
      </span>
    )}
  </button>
);

export default App;
