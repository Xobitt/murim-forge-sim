import React, { useState } from 'react';
import { Award, CalendarCheck, CheckCheck, CheckCircle2, Flame, ScrollText, Trophy, X } from 'lucide-react';
import {
  ACHIEVEMENTS,
  FORGE_PASS_MAX_LEVEL,
  LOGIN_REWARDS_7D,
  TITLE_MAP,
  getAchievementMetric,
  getForgePassReward,
  getTodayKey,
} from '../../core/engine';
import type { GameState } from '../../core/types';

type DrawerTab = 'missions' | 'login' | 'pass' | 'achievements';

interface Props {
  state: GameState;
  onClose: () => void;
  onClaimMission: (missionId: string) => void;
  onClaimLogin: (dayIndex: number) => void;
  onClaimPassLevel: (level: number) => void;
  onClaimAchievement: (achId: string) => void;
  onClaimAllRewards: () => void;
  onToggleAutoClaim: () => void;
  onSelectTitle: (titleId: string | null) => void;
}

export const LiveOpsDrawer: React.FC<Props> = ({
  state,
  onClose,
  onClaimMission,
  onClaimLogin,
  onClaimPassLevel,
  onClaimAchievement,
  onClaimAllRewards,
  onToggleAutoClaim,
  onSelectTitle,
}) => {
  const [tab, setTab] = useState<DrawerTab>('missions');
  const today = getTodayKey();
  const canClaimLoginToday =
    state.loginStreak.lastClaimDate !== today && state.loginStreak.dayIndex < LOGIN_REWARDS_7D.length;

  const unlockedTitles = ACHIEVEMENTS.filter((a) => state.achievements.claimedIds.includes(a.id)).map((a) => a.titleId);
  if (state.forgePass.claimedLevels.includes(30)) unlockedTitles.push('grandmaster_pass');
  const uniqueTitles = Array.from(new Set(unlockedTitles));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs">
      <div className="obsidian-glass flex h-full w-full max-w-md flex-col border-l border-amber-500/35 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-500/25 px-4 py-3">
          <div>
            <h2 className="font-display text-base font-bold text-amber-200">Misi, Event & Forge Pass</h2>
            <p className="text-[10px] text-zinc-400">Aktivitas harian, streak 7 hari, pass gratis & gelar</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-black/50 px-3 py-1.5">
          <button
            type="button"
            onClick={onToggleAutoClaim}
            className={`min-h-[30px] rounded-lg border px-2.5 text-[10px] font-bold transition-all ${
              state.automation.autoClaim
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            Auto-Claim: {state.automation.autoClaim ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={onClaimAllRewards}
            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-gradient-to-r from-emerald-600 to-amber-500 px-3 text-[10px] font-bold text-black hover:brightness-110"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Klaim Semua
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1 border-b border-zinc-800/80 bg-black/35 p-2">
          <TabPill active={tab === 'missions'} label="Misi" icon={<ScrollText className="h-3.5 w-3.5" />} onClick={() => setTab('missions')} />
          <TabPill active={tab === 'login'} label="7 Hari" icon={<CalendarCheck className="h-3.5 w-3.5" />} dot={canClaimLoginToday} onClick={() => setTab('login')} />
          <TabPill active={tab === 'pass'} label="Pass" icon={<Flame className="h-3.5 w-3.5" />} onClick={() => setTab('pass')} />
          <TabPill active={tab === 'achievements'} label="Gelar" icon={<Trophy className="h-3.5 w-3.5" />} onClick={() => setTab('achievements')} />
        </div>

        {/* Body */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3 min-h-0">
          {tab === 'missions' &&
            state.dailyMissions.missions.map((m) => {
              const done = m.progress >= m.target;
              const pct = Math.min(100, (m.progress / m.target) * 100);
              return (
                <div key={m.id} className="rounded-xl border border-zinc-800 bg-black/45 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#f2ece1]">{m.title}</span>
                    <span className="text-[11px] font-bold text-amber-300">
                      {m.progress}/{m.target}
                    </span>
                  </div>
                  <div className="my-2 h-2 overflow-hidden rounded-full bg-zinc-900">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-zinc-400">
                      Hadiah: {m.rewardGold}g · {m.rewardStones} Batu+ · {m.rewardPassXp} XP Pass
                    </span>
                    <button
                      type="button"
                      disabled={!done || m.claimed}
                      onClick={() => onClaimMission(m.id)}
                      className={`min-h-[34px] rounded-lg px-3 text-[11px] font-bold transition-all ${
                        m.claimed
                          ? 'bg-emerald-950/50 text-emerald-300 border border-emerald-500/30'
                          : done
                            ? 'bg-gradient-to-r from-amber-600 to-orange-500 text-black hover:brightness-110'
                            : 'bg-zinc-800 text-zinc-500'
                      }`}
                    >
                      {m.claimed ? 'Diklaim' : done ? 'Klaim' : 'Berjalan'}
                    </button>
                  </div>
                </div>
              );
            })}

          {tab === 'login' && (
            <div className="grid grid-cols-2 gap-2">
              {LOGIN_REWARDS_7D.map((r, idx) => {
                const claimed = state.loginStreak.claimedDays.includes(idx);
                const claimable = !claimed && idx === state.loginStreak.dayIndex && canClaimLoginToday;
                return (
                  <div
                    key={r.day}
                    className={`flex flex-col justify-between rounded-xl border p-2.5 ${
                      idx === 6 ? 'col-span-2 border-amber-400/60 bg-amber-950/25' : 'border-zinc-800 bg-black/45'
                    } ${claimable ? 'ring-2 ring-emerald-400/80' : ''}`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-display text-xs font-bold text-amber-300">Hari {r.day}</span>
                        {claimed && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-200">{r.label}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!claimable}
                      onClick={() => onClaimLogin(idx)}
                      className={`mt-2 min-h-[34px] w-full rounded-lg text-[11px] font-bold ${
                        claimed
                          ? 'bg-emerald-950/50 text-emerald-300'
                          : claimable
                            ? 'bg-emerald-600 text-black hover:bg-emerald-500'
                            : 'bg-zinc-800/80 text-zinc-500'
                      }`}
                    >
                      {claimed ? 'Sudah Diklaim' : claimable ? 'Klaim Hari Ini' : 'Terkunci'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'pass' && (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-amber-200">Forge Pass — Level {state.forgePass.level}/{FORGE_PASS_MAX_LEVEL}</span>
                  <span className="text-emerald-300">{state.forgePass.xp % 100}/100 XP</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/60">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-rose-400 transition-all"
                    style={{ width: `${Math.min(100, state.forgePass.xp % 100)}%` }}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                {Array.from({ length: FORGE_PASS_MAX_LEVEL }, (_, i) => i + 1).map((lv) => {
                  const reward = getForgePassReward(lv);
                  const unlocked = state.forgePass.level >= lv;
                  const claimed = state.forgePass.claimedLevels.includes(lv);
                  return (
                    <div
                      key={lv}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                        unlocked ? 'border-amber-500/40 bg-black/50' : 'border-zinc-800 bg-zinc-950/40 opacity-70'
                      }`}
                    >
                      <div>
                        <span className="font-bold text-amber-300 mr-2">Lv.{lv}</span>
                        <span className="text-zinc-200">{reward.label}</span>
                      </div>
                      <button
                        type="button"
                        disabled={!unlocked || claimed}
                        onClick={() => onClaimPassLevel(lv)}
                        className={`min-h-[30px] rounded-lg px-2.5 text-[10px] font-bold ${
                          claimed
                            ? 'bg-emerald-950/60 text-emerald-300'
                            : unlocked
                              ? 'bg-amber-500 text-black hover:bg-amber-400'
                              : 'bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        {claimed ? 'Diklaim' : unlocked ? 'Klaim' : 'Kunci'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'achievements' && (
            <div className="space-y-2.5">
              {/* Active Title Picker */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <Award className="h-4 w-4" />
                  Gelar Aktif
                </div>
                <select
                  value={state.activeTitleId ?? ''}
                  onChange={(e) => onSelectTitle(e.target.value || null)}
                  className="w-full min-h-[38px] rounded-lg border border-zinc-700 bg-black/70 px-2.5 text-xs text-zinc-100 outline-none focus:border-amber-400"
                >
                  <option value="">Tanpa Gelar</option>
                  {uniqueTitles.map((tid) => (
                    <option key={tid} value={tid}>
                      {TITLE_MAP[tid]?.name} ({TITLE_MAP[tid]?.bonusLabel})
                    </option>
                  ))}
                </select>
              </div>

              {ACHIEVEMENTS.map((a) => {
                const cur = getAchievementMetric(state, a.metric);
                const done = cur >= a.target;
                const claimed = state.achievements.claimedIds.includes(a.id);
                const t = TITLE_MAP[a.titleId];
                return (
                  <div key={a.id} className="rounded-xl border border-zinc-800 bg-black/45 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-amber-200">{a.name}</div>
                        <div className="text-[10px] text-zinc-400">{a.desc}</div>
                        <div className="mt-1 text-[10px] text-emerald-300">
                          +{a.rewardGold}g · Gelar “{t?.name}” ({t?.bonusLabel})
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!done || claimed}
                        onClick={() => onClaimAchievement(a.id)}
                        className={`min-h-[34px] shrink-0 rounded-lg px-2.5 text-[10px] font-bold ${
                          claimed
                            ? 'bg-emerald-950/50 text-emerald-300'
                            : done
                              ? 'bg-amber-500 text-black'
                              : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {claimed ? 'Aktif' : done ? 'Klaim' : `${cur}/${a.target}`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const TabPill: React.FC<{
  active: boolean;
  label: string;
  icon: React.ReactNode;
  dot?: boolean;
  onClick: () => void;
}> = ({ active, label, icon, dot, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`relative inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border text-[11px] font-bold transition-all ${
      active
        ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
        : 'border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:text-zinc-200'
    }`}
  >
    {icon}
    <span>{label}</span>
    {dot && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" />}
  </button>
);
