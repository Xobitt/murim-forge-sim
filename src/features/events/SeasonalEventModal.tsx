import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Coins,
  Gem,
  ScrollText,
  ShoppingBag,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { useGame } from '../../core/GameContext';
import {
  ENEMY_MAP,
  GEM_KINDS,
  GEM_META,
  INNER_ARTS,
  ROLE_MAP,
  SEASONAL_DAILY_STAGE_LIMIT,
  SEASONAL_EVENT_THEMES,
  ensureSeasonalEventCyclePure,
  getActiveSeasonalEventCycle,
} from '../../core/engine';
import { services } from '../../services';
import type { BattleSimReport, GemKind } from '../../core/types';
import { BattleReportModal } from '../../components/BattleReportModal';

interface Props {
  onClose: () => void;
}

type EventTab = 'missions' | 'stages' | 'shop' | 'schedule';

export const SeasonalEventModal: React.FC<Props> = ({ onClose }) => {
  const g = useGame();
  const { state } = g;

  const dailyKey = services.time.getDailyKey();
  const cycle = useMemo(() => getActiveSeasonalEventCycle(dailyKey), [dailyKey]);
  const synced = useMemo(() => ensureSeasonalEventCyclePure(state, dailyKey), [dailyKey, state]);
  const evState = synced.seasonalEvent;
  const theme = cycle.theme;

  const [tab, setTab] = useState<EventTab>('stages');
  const [viewingReport, setViewingReport] = useState<BattleSimReport | null>(null);
  const [shopBook, setShopBook] = useState<string>(INNER_ARTS[0]?.id ?? 'ia_tank_aegis');
  const [shopGem, setShopGem] = useState<GemKind>('ruby');

  const claimableMissions = theme.missions.filter(
    (m) => (evState.missionProgress[m.id] ?? 0) >= m.target && !evState.claimedMissionIds.includes(m.id),
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-3">
      <div className="obsidian-glass murim-ornate flex h-[92dvh] max-h-[680px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-rose-400/50 shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/30 bg-[#150f15] px-3 py-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={theme.bannerIcon}
              alt={theme.name}
              className="h-9 w-9 shrink-0 rounded-xl border border-amber-400/55 object-cover object-top"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="font-display text-sm sm:text-base font-bold truncate" style={{ color: theme.accentColor }}>
                  {theme.name}
                </h2>
                <span className="rounded bg-black/75 border border-amber-400/45 px-1.5 py-0.2 text-[9px] font-bold text-amber-200">
                  Sisa {cycle.daysRemaining} Hari
                </span>
              </div>
              <p className="text-[10px] text-zinc-300 truncate">{theme.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span className="inline-flex items-center gap-1 rounded-lg border border-rose-400/50 bg-rose-950/55 px-2 py-1 text-rose-200">
              <Coins className="h-3 w-3 text-rose-300" />
              {(state.eventCoins ?? 0).toLocaleString('id-ID')} Koin Event
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-950/55 px-2 py-1 text-emerald-200">
              <Gem className="h-3 w-3 text-emerald-300" />
              {(state.jadeCurrency ?? 0).toLocaleString('id-ID')} Giok
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Event Musiman"
              className="btn-murim-obsidian inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Theme Mechanics Callout + Tabs */}
        <div className="border-b border-zinc-800 bg-black/55 px-3 py-1.5 space-y-1.5 shrink-0">
          <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-2.5 py-1 text-[10px] text-amber-100">
            <strong className="text-amber-300">Fokus Mekanik Siklus:</strong> {theme.mechanicFocus}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'stages', label: `Panggung Tantangan (${evState.clearedStageIds.length}/4)`, icon: <Swords className="h-3.5 w-3.5" /> },
                  { id: 'missions', label: `Misi Event${claimableMissions > 0 ? ` (${claimableMissions}!)` : ''}`, icon: <ScrollText className="h-3.5 w-3.5" /> },
                  { id: 'shop', label: 'Toko Event', icon: <ShoppingBag className="h-3.5 w-3.5" /> },
                  { id: 'schedule', label: 'Rotasi 3 Tema', icon: <Calendar className="h-3.5 w-3.5" /> },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-bold ${
                    tab === t.id
                      ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                      : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
            <span className="text-[9.5px] text-zinc-400">
              Berikutnya: <strong style={{ color: cycle.nextTheme.accentColor }}>{cycle.nextTheme.name}</strong>
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 min-h-0">
          {tab === 'stages' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                <span className="text-zinc-300">
                  Jatah Tantangan Harian:{' '}
                  <strong className="text-amber-300">
                    {SEASONAL_DAILY_STAGE_LIMIT - evState.dailyStageRunsUsed}/{SEASONAL_DAILY_STAGE_LIMIT}
                  </strong>{' '}
                  (Kalah tidak memotong jatah!)
                </span>
                {evState.lastReport && (
                  <button
                    type="button"
                    onClick={() => setViewingReport(evState.lastReport ?? null)}
                    className="btn-murim-obsidian rounded-lg px-2.5 py-1 text-[10px] font-bold text-amber-200"
                  >
                    Lihat Laporan Terakhir
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {theme.stages.map((st) => {
                  const cleared = evState.clearedStageIds.includes(st.id);
                  const bossDef = ENEMY_MAP[st.bossEnemyId];
                  const portrait = bossDef ? `/assets/bosses/${bossDef.portraitKey}.webp` : theme.bannerIcon;
                  const canRun = evState.dailyStageRunsUsed < SEASONAL_DAILY_STAGE_LIMIT;
                  return (
                    <div
                      key={st.id}
                      className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 ${
                        cleared
                          ? 'border-emerald-500/45 bg-emerald-950/15'
                          : 'border-zinc-800 bg-black/60'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start gap-2.5">
                          <img
                            src={portrait}
                            alt={st.title}
                            className="h-12 w-12 shrink-0 rounded-xl border border-amber-400/45 object-cover object-top"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-display text-xs font-bold text-[#f2ece1]">{st.title}</span>
                              {cleared ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600/30 border border-emerald-400/50 px-1.5 py-0.2 text-[8.5px] font-bold text-emerald-200">
                                  <CheckCircle2 className="h-2.5 w-2.5" /> Tuntas
                                </span>
                              ) : (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-[8.5px] font-bold text-amber-300">
                                  CP ~{st.recommendedCp.toLocaleString('id-ID')}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-400">{st.subtitle}</div>
                            <div className="mt-1 flex flex-wrap gap-1 text-[8.5px] font-bold">
                              <span className="rounded bg-black/75 border border-zinc-700 px-1.5 py-0.2 text-zinc-200">
                                Wave ×{st.minionWaveCount}
                              </span>
                              <span className="rounded bg-sky-950/60 border border-sky-500/40 px-1.5 py-0.2 text-sky-200">
                                Perisai {st.shieldPct}%
                              </span>
                              <span className="rounded bg-rose-950/60 border border-rose-500/40 px-1.5 py-0.2 text-rose-200">
                                {cleared
                                  ? `Ulang: +${st.repeatEventCoins} Koin`
                                  : `1st Clear: +${st.firstClearEventCoins} Koin & +${st.firstClearJade} Giok`}
                              </span>
                            </div>
                          </div>
                        </div>
                        <p className="text-[9.5px] text-amber-200/90 leading-snug">
                          <Sparkles className="inline h-3 w-3 mr-0.5 text-amber-400" /> {st.tacticalHint}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={!canRun}
                        onClick={() => {
                          const res = g.handleChallengeSeasonalStage(st.id);
                          if (res.ok) setViewingReport(res.report);
                        }}
                        className="btn-murim-gold inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl text-[10.5px] font-bold text-black disabled:opacity-35"
                      >
                        <Swords className="h-3.5 w-3.5" />
                        Tantang Stage {st.stageNum} (Regu 6 Slot)
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'missions' && (
            <div className="space-y-2">
              {theme.missions.map((m) => {
                const prog = evState.missionProgress[m.id] ?? 0;
                const claimed = evState.claimedMissionIds.includes(m.id);
                const ready = !claimed && prog >= m.target;
                const pct = Math.min(100, Math.round((prog / Math.max(1, m.target)) * 100));
                return (
                  <div
                    key={m.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                      claimed
                        ? 'border-emerald-500/35 bg-emerald-950/15 opacity-75'
                        : ready
                          ? 'border-amber-400 bg-amber-950/30'
                          : 'border-zinc-800 bg-black/55'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#f2ece1]">
                        <span>{m.title}</span>
                        <span className="text-[10px] text-amber-300">
                          ({prog}/{m.target})
                        </span>
                      </div>
                      <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-zinc-900">
                        <div className="h-full rounded-full bg-rose-400" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="text-[9.5px] text-zinc-400">
                        Hadiah: <strong className="text-rose-300">+{m.rewardEventCoins} Koin Event</strong> &amp;{' '}
                        <strong className="text-emerald-300">+{m.rewardJade} Giok Abadi</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => g.handleClaimSeasonalMission(m.id)}
                      className={`min-h-[32px] shrink-0 rounded-lg px-3.5 text-[10.5px] font-bold disabled:opacity-35 ${
                        ready ? 'btn-murim-gold text-black' : 'btn-murim-obsidian text-zinc-400'
                      }`}
                    >
                      {claimed ? 'Diklaim' : ready ? 'Klaim' : 'Berjalan'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'shop' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {theme.shop.map((item) => {
                const used = evState.shopClaims[item.id] ?? 0;
                const soldOut = used >= item.stockLimit;
                const canBuy = !soldOut && (state.eventCoins ?? 0) >= item.costEventCoins;
                const choice =
                  item.choiceType === 'inner_art'
                    ? shopBook
                    : item.choiceType === 'gem'
                      ? shopGem
                      : undefined;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-zinc-800 bg-black/60 p-2.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start gap-2">
                        <img
                          src={item.choiceType === 'gem' ? GEM_META[shopGem].icon : item.icon}
                          alt={item.label}
                          className="h-9 w-9 shrink-0 rounded-lg border border-rose-400/40 bg-black/70 object-contain p-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1 text-[8.5px]">
                            <span className="font-black text-rose-300">{item.badge ?? 'EVENT'}</span>
                            <span className="text-zinc-400">
                              {used}/{item.stockLimit}
                            </span>
                          </div>
                          <div className="text-[11px] font-bold text-[#f2ece1] leading-tight">{item.label}</div>
                        </div>
                      </div>
                      <p className="text-[9.5px] text-zinc-400 leading-snug">{item.desc}</p>

                      {item.choiceType === 'inner_art' && (
                        <select
                          aria-label="Pilih Kitab Toko Event"
                          value={shopBook}
                          onChange={(e) => setShopBook(e.target.value)}
                          className="w-full rounded-lg border border-zinc-700 bg-[#0d0c12] px-2 py-1 text-[10px] font-bold text-purple-200"
                        >
                          {INNER_ARTS.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} ({ROLE_MAP[b.roleId]?.name})
                            </option>
                          ))}
                        </select>
                      )}
                      {item.choiceType === 'gem' && (
                        <select
                          aria-label="Pilih Batu Toko Event"
                          value={shopGem}
                          onChange={(e) => setShopGem(e.target.value as GemKind)}
                          className="w-full rounded-lg border border-zinc-700 bg-[#0d0c12] px-2 py-1 text-[10px] font-bold text-sky-200"
                        >
                          {GEM_KINDS.map((k) => (
                            <option key={k} value={k}>
                              {GEM_META[k].name} T5
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!canBuy}
                      onClick={() => g.handleBuySeasonalShop(item.id, choice)}
                      className="btn-murim-gold min-h-[30px] w-full rounded-lg text-[10px] font-bold text-black disabled:opacity-35"
                    >
                      {soldOut ? 'Stok Habis' : `Tukar (${item.costEventCoins} Koin)`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'schedule' && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {SEASONAL_EVENT_THEMES.map((t) => {
                const isActive = t.id === theme.id;
                const isNext = t.id === cycle.nextTheme.id;
                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl border p-3 space-y-2 ${
                      isActive
                        ? 'border-amber-400 bg-amber-950/30'
                        : isNext
                          ? 'border-emerald-500/45 bg-emerald-950/15'
                          : 'border-zinc-800 bg-black/55'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <img
                        src={t.bannerIcon}
                        alt={t.name}
                        className="h-11 w-11 shrink-0 rounded-xl border border-zinc-700 object-cover object-top"
                      />
                      <div className="min-w-0">
                        <div className="text-[9px] font-black uppercase">
                          {isActive ? (
                            <span className="text-amber-300">AKTIF SEKARANG (Sisa {cycle.daysRemaining}h)</span>
                          ) : isNext ? (
                            <span className="text-emerald-300">SIKLUS BERIKUTNYA</span>
                          ) : (
                            <span className="text-zinc-500">ROTASI 7 HARI</span>
                          )}
                        </div>
                        <div className="font-display text-xs font-bold" style={{ color: t.accentColor }}>
                          {t.name}
                        </div>
                      </div>
                    </div>
                    <p className="text-[10px] text-zinc-300 leading-snug">{t.mechanicFocus}</p>
                    <div className="text-[9.5px] text-zinc-400">
                      • 5 Misi Event · 4 Stage Taktis 6 Slot · Hadiah Puncak Kitab T5 &amp; Batu T5
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {viewingReport && <BattleReportModal report={viewingReport} onClose={() => setViewingReport(null)} />}
    </div>
  );
};
