import React, { useMemo } from 'react';
import {
  Anvil,
  ArrowRight,
  ArrowUpCircle,
  Award,
  BookOpen,
  Calendar,
  Gem,
  Mail,
  ScrollText,
  Settings,
  Sparkles,
  Swords,
  TowerControl,
  Trophy,
  Users,
} from 'lucide-react';
import { useGame } from '../../core/GameContext';
import { useTick } from '../../core/TickContext';
import {
  ITEM_ICONS,
  POTION_MAP,
  REDEEM_CODES,
  computeHeroStats,
  formatDurationCompact,
  getActiveSeasonalEventCycle,
  getActiveTitle,
} from '../../core/engine';
import { services } from '../../services';
import type { BuffPotionId } from '../../core/types';
import { AmbientParticles } from '../../components/AmbientParticles';

export const HomeScreen: React.FC = () => {
  const {
    state,
    event,
    repLv,
    totalRosterCp,
    playerRank,
    claimableCount,
    unreadMailCount,
    codexSummary,
    smithTitle,
    hasAvailableDailyTopUp,
    setActiveTab,
    setModal,
    openAlchemy,
  } = useGame();
  const { nowTs } = useTick();

  const title = getActiveTitle(state);
  const activeBuffs = (['dragon_elixir', 'luck_elixir', 'merchant_elixir'] as BuffPotionId[])
    .map((id) => ({ id, rem: Math.max(0, Math.ceil(((state.activeBuffs[id] ?? 0) - nowTs) / 1000)), def: POTION_MAP[id] }))
    .filter((b) => b.rem > 0);

  const avgUpgradeLv = (
    (state.upgrades.furnace + state.upgrades.anvil + state.upgrades.rack + state.upgrades.apprentice) /
    4
  ).toFixed(1);
  const totalGachaTickets =
    (state.heroSeals ?? 0) + (state.innerArtScrolls ?? 0) + (state.relicKeys ?? 0);
  const activeSeasonal = getActiveSeasonalEventCycle(services.time.getDailyKey());
  const mainSquadIds = state.squads?.[0]?.heroIds ?? [];
  const mainSquadCp = useMemo(
    () => mainSquadIds.reduce((sum, hid) => sum + computeHeroStats(state, hid).cp, 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state.squads,
      state.inventory,
      state.heroLoadouts,
      state.heroAwakening,
      state.heroMeridians,
      state.heroPillsConsumed,
      state.innerArts,
      state.artifacts,
      state.sect,
      state.codex,
      state.activeTitleId,
    ],
  );
  const redeemCodeCount = Object.keys(REDEEM_CODES).length;

  const menuCards = [
    {
      id: 'liveOps',
      title: 'Misi & Forge Pass',
      sub: `Harian ${state.dailyActivityPoints ?? 0}/100 · Mingguan ${state.weeklyActivityPoints ?? 0}/100`,
      icon: <ScrollText className="h-5 w-5" />,
      accent: 'text-rose-300 border-rose-500/40 bg-rose-950/35',
      badge: claimableCount > 0 ? claimableCount : undefined,
      onClick: () => setModal('liveOps', true),
    },
    {
      id: 'leaderboard',
      title: 'Peringkat Murim',
      sub: `Rank #${playerRank} dari 50 Bengkel`,
      icon: <Trophy className="h-5 w-5" />,
      accent: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/35',
      onClick: () => setModal('leaderboard', true),
    },
    {
      id: 'relic',
      title: 'Peti Suplai Bengkel',
      sub: `${state.relicChest.tickets} Tiket · Pity ${state.relicChest.pity}/10`,
      icon: <img src={ITEM_ICONS.relic_chest} alt="Suplai" className="h-7 w-7 object-contain" />,
      accent: 'text-purple-300 border-purple-500/40 bg-purple-950/35',
      badge: state.relicChest.tickets > 0 ? state.relicChest.tickets : undefined,
      onClick: () => setModal('relic', true),
    },
    {
      id: 'alchemy',
      title: 'Alkimia & Transmutasi',
      sub: `Pil Qi: ${state.potions.qi_pill ?? 0} · ${activeBuffs.length} Buff`,
      icon: <img src={ITEM_ICONS.dragon_elixir} alt="Alkimia" className="h-7 w-7 object-contain" />,
      accent: 'text-amber-300 border-amber-500/40 bg-amber-950/35',
      onClick: () => openAlchemy(),
    },
    {
      id: 'upgrades',
      title: 'Upgrade Bengkel',
      sub: `Rata-rata Lv.${avgUpgradeLv}`,
      icon: <ArrowUpCircle className="h-5 w-5" />,
      accent: 'text-orange-300 border-orange-500/40 bg-orange-950/35',
      onClick: () => setModal('upgrades', true),
    },
    {
      id: 'inbox',
      title: 'Kotak Surat & Redeem',
      sub: unreadMailCount > 0 ? `${unreadMailCount} surat belum diklaim` : `${redeemCodeCount} Kode Redeem aktif`,
      icon: <Mail className="h-5 w-5" />,
      accent: 'text-sky-300 border-sky-500/40 bg-sky-950/35',
      badge: unreadMailCount > 0 ? unreadMailCount : undefined,
      onClick: () => setModal('inbox', true),
    },
    {
      id: 'topUp',
      title: 'Paviliun Top-Up',
      sub: `${(state.jadeCurrency ?? 0).toLocaleString('id-ID')} Giok Abadi · Bebas`,
      icon: <Gem className="h-5 w-5" />,
      accent: 'text-emerald-300 border-emerald-400/50 bg-emerald-950/40',
      badge: hasAvailableDailyTopUp ? 'Bundel' : undefined,
      onClick: () => setModal('topUp', true),
    },
    {
      id: 'settings',
      title: 'Save & Pengaturan',
      sub: `Schema v${state.schemaVersion} · Export / Import`,
      icon: <Settings className="h-5 w-5" />,
      accent: 'text-zinc-200 border-zinc-600/60 bg-zinc-900/65',
      onClick: () => setModal('settings', true),
    },
  ];

  return (
    <div className="relative h-full overflow-hidden rounded-2xl border border-amber-500/25">
      {/* Atmospheric Lobby Background */}
      <img
        src="/assets/bg/bg_forge.webp"
        alt="Balai Murim"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-58"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0b0b0f]/86 via-[#0b0b0f]/58 to-[#1a1109]/76" />
      <AmbientParticles variant="embers" />

      <div className="relative z-10 grid h-full grid-cols-1 gap-3 overflow-y-auto p-3 md:grid-cols-[1.05fr_1.35fr] md:overflow-hidden min-h-0">
        {/* Left: Workshop Summary Card */}
        <section className="obsidian-glass murim-ornate flex flex-col justify-between gap-2.5 rounded-2xl border border-amber-500/35 p-3.5 shadow-2xl min-h-0 overflow-y-auto">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-950/50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-amber-300">
                  Balai Murim
                </div>
                <h2 className="mt-1 font-display text-lg lg:text-2xl font-bold text-[#f2ece1] leading-tight">
                  {state.workshopName}
                </h2>
                <div className="mt-0.5 text-[11px] text-zinc-300 flex flex-wrap items-center gap-1.5">
                  <span className={`rounded border px-1.5 py-0.2 text-[9px] font-bold ${smithTitle.current.badgeCls}`}>
                    {smithTitle.current.name}
                  </span>
                  {title && (
                    <span className="font-semibold" style={{ color: title.color }}>
                      «{title.name}»
                    </span>
                  )}
                  <span>·</span>
                  <span className="text-emerald-300 font-bold">Rank #{playerRank}/50</span>
                </div>
              </div>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/60 bg-amber-500/15 text-amber-300 shadow-lg">
                <Anvil className="h-5 w-5" />
              </div>
            </div>

            {/* 4 Key Stat Pills */}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-2">
              <SummaryStat icon={<Award className="h-3.5 w-3.5 text-emerald-300" />} label="Reputasi" value={`Lv.${repLv} (${state.reputation})`} />
              <SummaryStat
                icon={<Swords className="h-3.5 w-3.5 text-amber-300" />}
                label={`CP Regu Utama (${mainSquadIds.length})`}
                value={mainSquadCp.toLocaleString('id-ID')}
                title={`CP Regu Utama (${mainSquadIds.length} Pendekar): ${mainSquadCp.toLocaleString('id-ID')} · Total CP 18 Pendekar: ${totalRosterCp.toLocaleString('id-ID')}`}
              />
              <SummaryStat icon={<TowerControl className="h-3.5 w-3.5 text-purple-300" />} label="Menara Abyss" value={`Lt. ${state.abyssTower.highestFloor}`} />
              <SummaryStat icon={<Trophy className="h-3.5 w-3.5 text-sky-300" />} label="Total Tempa" value={`${state.stats.totalForged} item`} />
            </div>

            {/* Daily Market Event Banner */}
            <div
              className="rounded-xl border px-3 py-2 text-xs"
              style={{
                borderColor: `${event.color}55`,
                backgroundColor: `${event.color}18`,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-bold" style={{ color: event.color }}>
                  <Sparkles className="h-3.5 w-3.5" />
                  Event Hari {state.day}: {event.name}
                </span>
                <span className="rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-bold" style={{ color: event.color }}>
                  {event.badge}
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-zinc-300 hidden sm:block">{event.description}</p>
            </div>

            {/* Active Buffs */}
            {activeBuffs.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeBuffs.map((b) => (
                  <span
                    key={b.id}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold"
                    style={{ borderColor: `${b.def.color}66`, color: b.def.color, backgroundColor: `${b.def.color}1a` }}
                  >
                    <img src={b.def.icon} alt={b.def.shortName} className="h-3.5 w-3.5 object-contain" />
                    {b.def.shortName} · {formatDurationCompact(b.rem)}
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('forge')}
            className="btn-murim-gold inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-display text-xs lg:text-sm font-bold"
          >
            <Anvil className="h-4 w-4" />
            Masuk Bengkel Tempa
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>

        {/* Right: Quick Menu Grid (7 Secondary Systems) */}
        <section className="flex flex-col gap-2 min-h-0 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="font-display text-xs lg:text-sm font-bold text-amber-200">Layanan &amp; Fitur Balai Murim</h3>
            <button
              type="button"
              onClick={() => setModal('codex', true)}
              className="btn-murim-obsidian relative inline-flex min-h-[30px] items-center gap-1.5 rounded-xl border border-amber-400/55 px-2.5 text-[10px] font-bold text-amber-200 hover:border-amber-300"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-300" />
              <span>Kitab Koleksi ({codexSummary.claimedCount}/{codexSummary.totalEntries})</span>
              {codexSummary.claimableCount > 0 && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white">
                  {codexSummary.claimableCount}
                </span>
              )}
            </button>
          </div>
          {/* Featured v3.6 3-Card Strip: Paviliun Gacha | Sekte Murim | Event Musiman */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 shrink-0">
            <button
              type="button"
              onClick={() => setModal('gacha', true)}
              className="obsidian-glass group relative flex flex-col justify-between gap-1.5 rounded-2xl border border-amber-400/60 bg-gradient-to-br from-amber-950/55 via-[#181122]/85 to-purple-950/45 p-2.5 text-left transition-colors hover:border-amber-300"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-amber-200 group-hover:text-amber-100">
                  <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
                  Paviliun Gacha
                </span>
                {totalGachaTickets > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[9px] font-black text-white">
                    {totalGachaTickets}
                  </span>
                )}
              </div>
              <div className="text-[9.5px] text-zinc-300 leading-tight">
                3 Banner · Wishlist &amp; Pity · Dust:{' '}
                <strong className="text-amber-300">{state.starDust ?? 0}</strong>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setModal('sect', true)}
              className="obsidian-glass group relative flex flex-col justify-between gap-1.5 rounded-2xl border border-emerald-400/55 bg-gradient-to-br from-emerald-950/55 via-[#11191a]/85 to-teal-950/40 p-2.5 text-left transition-colors hover:border-emerald-300"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-emerald-200 group-hover:text-emerald-100 truncate">
                  <Users className="h-4 w-4 text-emerald-300 shrink-0" />
                  <span className="truncate">{state.sect?.joined ? state.sect.name : 'Sekte Murim'}</span>
                </span>
                <span className="rounded bg-black/65 border border-emerald-500/40 px-1.5 py-0.2 text-[8.5px] font-bold text-emerald-200 shrink-0">
                  {state.sect?.joined ? `Lv.${state.sect.level}` : 'BARU'}
                </span>
              </div>
              <div className="text-[9.5px] text-zinc-300 leading-tight truncate">
                {state.sect?.joined
                  ? `Boss 6 Slot · Koin: ${state.sectCoins ?? 0}`
                  : 'Dirikan / Gabung · Boss & Toko F2P'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setModal('seasonalEvent', true)}
              className="obsidian-glass group relative flex flex-col justify-between gap-1.5 rounded-2xl border border-rose-400/55 bg-gradient-to-br from-rose-950/55 via-[#1c1018]/85 to-amber-950/40 p-2.5 text-left transition-colors hover:border-rose-300"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-rose-200 group-hover:text-rose-100 truncate">
                  <Calendar className="h-4 w-4 text-rose-300 shrink-0" />
                  <span className="truncate">Event Musiman</span>
                </span>
                <span className="rounded bg-black/65 border border-rose-400/45 px-1.5 py-0.2 text-[8.5px] font-bold text-amber-200 shrink-0">
                  {activeSeasonal.daysRemaining}h
                </span>
              </div>
              <div className="text-[9.5px] text-zinc-300 leading-tight truncate">
                {activeSeasonal.theme.name} · Koin: <strong className="text-rose-300">{state.eventCoins ?? 0}</strong>
              </div>
            </button>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4 content-start">
            {menuCards.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={c.onClick}
                className="obsidian-glass group relative flex min-h-[68px] flex-col justify-between gap-1.5 rounded-2xl border border-zinc-800/90 p-3 text-left transition-all hover:border-amber-400/70 hover:scale-[1.01] active:scale-[0.99]"
              >
                {c.badge !== undefined && (
                  <span className="absolute right-2 top-2 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow">
                    {c.badge}
                  </span>
                )}
                <div className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${c.accent}`}>
                  {c.icon}
                </div>
                <div>
                  <div className="text-xs font-bold text-[#f2ece1] group-hover:text-amber-200">{c.title}</div>
                  <div className="mt-0.5 text-[10px] text-zinc-400 leading-tight">{c.sub}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

const SummaryStat: React.FC<{ icon: React.ReactNode; label: string; value: string; title?: string }> = ({
  icon,
  label,
  value,
  title,
}) => (
  <div title={title} className="rounded-xl border border-zinc-800/80 bg-black/45 px-2.5 py-2">
    <div className="flex items-center gap-1 text-[10px] text-zinc-400">
      {icon}
      <span>{label}</span>
    </div>
    <div className="mt-0.5 text-xs lg:text-sm font-bold text-[#f2ece1]">{value}</div>
  </div>
);
