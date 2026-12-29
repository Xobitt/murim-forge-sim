import React from 'react';
import { Bot, CheckCheck, FlaskConical, Hammer, Lock, Store, Swords, TowerControl, Trash2, X } from 'lucide-react';
import { DUNGEON_DIFFICULTIES, DUNGEONS, getDungeonDifficultyUnlock } from '../core/engine';
import type { AutomationSettings, AutoShopStrategy, BuffPotionId, DungeonDifficulty, GameState, SafeBulkRarity, SquadId, SquadState } from '../core/types';

interface Props {
  state: GameState;
  onPatchAutomation: (patch: Partial<AutomationSettings>) => void;
  onPatchSquad: (squadId: SquadId, patch: Partial<SquadState>) => void;
  onToggleElixirAuto: (id: BuffPotionId) => void;
  onClose: () => void;
}

export const AutoHubModal: React.FC<Props> = ({ state, onPatchAutomation, onPatchSquad, onToggleElixirAuto, onClose }) => {
  const auto = state.automation;
  const activeCount = [
    auto.autoClaim,
    auto.autoForge,
    auto.autoShop,
    auto.autoRaid,
    auto.autoClimbAbyss,
    auto.autoPotionQi,
    auto.autoSalvage,
  ].filter(Boolean).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3">
      <div className="obsidian-glass flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-2xl border border-emerald-500/40 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-emerald-500/25 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-emerald-300" />
            <div>
              <h2 className="font-display text-base font-bold text-emerald-200">Auto Hub — Pusat Otomatisasi</h2>
              <p className="text-[10px] text-zinc-400">Aktif saat ini: <strong className="text-emerald-300">{activeCount}/7 fitur Auto</strong></p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto p-3 sm:grid-cols-2 min-h-0 content-start">
          {/* Auto-Claim */}
          <ToggleCard
            icon={<CheckCheck className="h-4 w-4 text-emerald-300" />}
            title="Auto-Claim Hadiah"
            desc="Klaim otomatis Misi, Forge Pass, Pencapaian & Inbox dalam 1 batch toast."
            checked={auto.autoClaim}
            onToggle={() => onPatchAutomation({ autoClaim: !auto.autoClaim })}
          />

          {/* Auto-Forge */}
          <ToggleCard
            icon={<Hammer className="h-4 w-4 text-amber-300" />}
            title="Auto-Forge"
            desc="Tempa otomatis resep yang sudah Mastered (3×)."
            checked={auto.autoForge}
            onToggle={() => onPatchAutomation({ autoForge: !auto.autoForge })}
          />

          {/* Auto-Shop */}
          <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-2">
            <ToggleRow
              icon={<Store className="h-4 w-4 text-amber-300" />}
              title="Auto-Shop Asisten"
              checked={auto.autoShop}
              onToggle={() => onPatchAutomation({ autoShop: !auto.autoShop })}
            />
            <p className="text-[9px] text-zinc-400">
              Kecepatan: hingga <strong className="text-emerald-300">25 item/siklus</strong> (+0 ★0, CP terendah dulu; Mythic aman).
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <select
                value={auto.autoShopStrategy}
                onChange={(e) => onPatchAutomation({ autoShopStrategy: e.target.value as AutoShopStrategy })}
                className="min-h-[32px] rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 text-zinc-200 outline-none"
              >
                <option value="fast">Jual Cepat</option>
                <option value="safe_surcharge">Tawar Aman (+25%)</option>
                <option value="reputation">Kejar Reputasi</option>
              </select>
              <select
                value={auto.autoShopMaxRarity}
                onChange={(e) =>
                  onPatchAutomation({ autoShopMaxRarity: e.target.value as SafeBulkRarity })
                }
                className="min-h-[32px] rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 text-zinc-200 outline-none"
              >
                <option value="common">Maks: Common</option>
                <option value="rare">Maks: Rare</option>
                <option value="epic">Maks: Epic</option>
                <option value="legendary">Maks: Legendary</option>
              </select>
            </div>
          </div>

          {/* Auto-Raid (All 3 Squads + 4 Dungeon Difficulties) */}
          <div className="sm:col-span-2 rounded-xl border border-sky-500/35 bg-black/50 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-200">
                <Swords className="h-4 w-4 text-sky-300" />
                Auto-Raid Multi-Regu (3 Regu · 4 Kesulitan)
              </div>
              <button
                type="button"
                onClick={() => onPatchAutomation({ raidSpeed: auto.raidSpeed === 1 ? 2 : 1 })}
                className={`min-h-[28px] rounded-lg border px-2.5 text-[10px] font-bold ${
                  auto.raidSpeed === 2
                    ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                }`}
              >
                Kecepatan Raid: {auto.raidSpeed}×
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {state.squads.map((sq) => {
                const diff: DungeonDifficulty = sq.autoRaidDifficulty ?? 'normal';
                return (
                  <div
                    key={sq.id}
                    className={`rounded-xl border p-2 space-y-1.5 text-[10px] ${
                      sq.unlocked ? 'border-zinc-800 bg-black/60' : 'border-zinc-800/60 bg-black/35 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-[#f2ece1] inline-flex items-center gap-1">
                        {!sq.unlocked && <Lock className="h-3 w-3 text-rose-400" />}
                        Regu {sq.id}
                      </span>
                      <button
                        type="button"
                        disabled={!sq.unlocked}
                        onClick={() => onPatchSquad(sq.id, { autoRaid: !sq.autoRaid })}
                        className={`min-h-[24px] min-w-[44px] rounded-full border text-[9px] font-bold disabled:opacity-40 ${
                          sq.autoRaid
                            ? 'border-emerald-400 bg-emerald-500 text-black'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                        }`}
                      >
                        {sq.autoRaid ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <select
                      disabled={!sq.unlocked}
                      value={sq.autoRaidDungeonId}
                      onChange={(e) => {
                        const newDid = e.target.value;
                        const stillUnlocked = getDungeonDifficultyUnlock(state, newDid, diff).unlocked;
                        onPatchSquad(sq.id, {
                          autoRaidDungeonId: newDid,
                          autoRaidDifficulty: stillUnlocked ? diff : 'normal',
                        });
                      }}
                      className="min-h-[28px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 text-zinc-200 outline-none disabled:opacity-50"
                    >
                      {DUNGEONS.map((d) => (
                        <option key={d.id} value={d.id}>
                          T{d.tier} · {d.name}
                        </option>
                      ))}
                    </select>
                    <select
                      disabled={!sq.unlocked}
                      value={diff}
                      onChange={(e) =>
                        onPatchSquad(sq.id, { autoRaidDifficulty: e.target.value as DungeonDifficulty })
                      }
                      className="min-h-[28px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-1.5 text-amber-200 outline-none disabled:opacity-50"
                    >
                      {DUNGEON_DIFFICULTIES.map((df) => {
                        const ul = getDungeonDifficultyUnlock(state, sq.autoRaidDungeonId, df.id);
                        return (
                          <option key={df.id} value={df.id} disabled={!ul.unlocked}>
                            {df.label}{!ul.unlocked ? ` (Terkunci ${ul.prevClears}/${ul.reqClears})` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Auto-Climb Abyss */}
          <ToggleCard
            icon={<TowerControl className="h-4 w-4 text-purple-300" />}
            title="Auto-Climb Menara Abyss"
            desc="Otomatis lanjut Lantai N→N+1 saat menang; berhenti otomatis jika kalah."
            checked={auto.autoClimbAbyss}
            onToggle={() => onPatchAutomation({ autoClimbAbyss: !auto.autoClimbAbyss })}
          />

          {/* Auto-Salvage */}
          <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-2">
            <ToggleRow
              icon={<Trash2 className="h-4 w-4 text-rose-300" />}
              title="Auto-Salvage (+0 ★0)"
              checked={auto.autoSalvage}
              onToggle={() => onPatchAutomation({ autoSalvage: !auto.autoSalvage })}
            />
            <p className="text-[9px] text-zinc-400">
              Otomatis lebur item bebas jika inventori &gt; 18 item (Mythic &amp; +1+ selalu aman).
            </p>
            <select
              value={auto.autoSalvageMaxRarity ?? 'rare'}
              onChange={(e) =>
                onPatchAutomation({ autoSalvageMaxRarity: e.target.value as SafeBulkRarity })
              }
              className="min-h-[30px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-[10px] text-zinc-200 outline-none"
            >
              <option value="common">Maksimal Common</option>
              <option value="rare">Maksimal Rare</option>
              <option value="epic">Maksimal Epic</option>
              <option value="legendary">Maksimal Legendary</option>
            </select>
          </div>

          {/* Auto-Potion & Restock */}
          <div className="sm:col-span-2 rounded-xl border border-amber-500/30 bg-amber-950/15 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200">
                <FlaskConical className="h-4 w-4" />
                Auto-Potion & Auto-Restock (Batas aman Gold ≥ 1.000g)
              </div>
              <div className="flex gap-1.5">
                <ChipToggle
                  active={auto.autoPotionQi}
                  label="Auto Pil Qi"
                  onClick={() => onPatchAutomation({ autoPotionQi: !auto.autoPotionQi })}
                />
                <ChipToggle
                  active={auto.autoRestockPotions}
                  label="Auto-Restock"
                  onClick={() => onPatchAutomation({ autoRestockPotions: !auto.autoRestockPotions })}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['dragon_elixir', 'Api Naga'],
                  ['luck_elixir', 'Hoki Murim'],
                  ['merchant_elixir', 'Saudagar'],
                ] as [BuffPotionId, string][]
              ).map(([id, label]) => (
                <ChipToggle
                  key={id}
                  active={auto.autoPotionElixirs[id]}
                  label={`Perpanjang ${label}`}
                  onClick={() => onToggleElixirAuto(id)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const ToggleRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  checked: boolean;
  onToggle: () => void;
}> = ({ icon, title, checked, onToggle }) => (
  <div className="flex items-center justify-between gap-2">
    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f2ece1]">
      {icon}
      {title}
    </div>
    <button
      type="button"
      onClick={onToggle}
      className={`min-h-[30px] min-w-[54px] rounded-full border text-[10px] font-bold transition-all ${
        checked
          ? 'border-emerald-400 bg-emerald-500 text-black'
          : 'border-zinc-700 bg-zinc-900 text-zinc-400'
      }`}
    >
      {checked ? 'ON' : 'OFF'}
    </button>
  </div>
);

const ToggleCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}> = ({ icon, title, desc, checked, onToggle }) => (
  <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 flex flex-col justify-between gap-1.5">
    <ToggleRow icon={icon} title={title} checked={checked} onToggle={onToggle} />
    <p className="text-[10px] text-zinc-400 leading-snug">{desc}</p>
  </div>
);

const ChipToggle: React.FC<{ active: boolean; label: string; onClick: () => void }> = ({
  active,
  label,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`min-h-[30px] rounded-lg border px-2.5 text-[10px] font-bold transition-all ${
      active
        ? 'border-amber-400 bg-amber-500/25 text-amber-200'
        : 'border-zinc-700 bg-zinc-900/70 text-zinc-400'
    }`}
  >
    {label}: {active ? 'ON' : 'OFF'}
  </button>
);
