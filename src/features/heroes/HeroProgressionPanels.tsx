import React from 'react';
import { Award, CheckCircle2, Flame, FlaskConical, Lock, Shield, Sparkles } from 'lucide-react';
import {
  ARTIFACTS,
  HERO_MAP,
  MATERIAL_MAP,
  MAX_ARTIFACT_LEVEL,
  MAX_MERIDIAN_NODE,
  MAX_PERMANENT_PILLS_PER_HERO,
  MERIDIAN_REALMS,
  PERMANENT_PILLS,
  getArtifactEffectiveStats,
  getArtifactUpgradeCost,
  getHeroMeridianInfo,
  getHeroPillBonus,
  getMeridianUpgradeCost,
  getSquadArtifact,
} from '../../core/engine';
import type { ArtifactId, GameState, PermanentPillId, SectLegionBonus, SquadId } from '../../core/types';
import { HoldRepeatButton } from '../../components/HoldRepeatButton';
import { QuantityActionControl } from '../../components/QuantityActionControl';
import { RoleBadge } from '../../components/EnemyPortrait';

interface MeridianPillProps {
  state: GameState;
  heroId: string;
  heroName: string;
  onUpgradeMeridian: (heroId: string, payWith?: 'abyss' | 'material', opts?: { silent?: boolean }) => boolean;
  onConsumePill: (heroId: string, pillId: PermanentPillId, amount?: number | 'max') => boolean;
  onOpenAlchemy: () => void;
}

/** Sub-Panel 3: Kultivasi Meridian (6 Realms × 5 Nodes = 30) + Pil Abadi Permanen (max 30/Hero) */
export const HeroMeridianPillPanel: React.FC<MeridianPillProps> = ({
  state,
  heroId,
  heroName,
  onUpgradeMeridian,
  onConsumePill,
  onOpenAlchemy,
}) => {
  const mer = getHeroMeridianInfo(state, heroId);
  const cost = getMeridianUpgradeCost(mer.node);
  const pillBonus = getHeroPillBonus(state, heroId);
  const haveMat = state.materials[cost.matId] ?? 0;
  const canAffordMat = haveMat >= cost.matQty;
  const canAffordAbyss = (state.abyssCoins ?? 0) >= cost.abyssCoins;
  const canUpgradeMer = !cost.maxed && state.gold >= cost.gold && (canAffordMat || canAffordAbyss);

  return (
    <div className="space-y-2.5">
      {/* Meridian Cultivation Card */}
      <div className="rounded-2xl border border-amber-500/35 bg-black/55 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-amber-200 flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-orange-400" />
                Kultivasi Meridian — {heroName}
              </h3>
              <span
                className="rounded-md border px-2 py-0.5 text-[10px] font-bold"
                style={{ borderColor: `${mer.realmColor}77`, color: mer.realmColor, backgroundColor: `${mer.realmColor}1a` }}
              >
                {mer.realmName} ({mer.node}/{MAX_MERIDIAN_NODE})
              </span>
            </div>
            <p className="mt-0.5 text-[10px] text-zinc-400">
              Bonus Aktif: <strong className="text-rose-300">+{mer.bonus.atk} ATK</strong> ·{' '}
              <strong className="text-emerald-300">+{mer.bonus.hp} HP</strong> ·{' '}
              <strong className="text-sky-300">+{mer.bonus.def} DEF</strong> ·{' '}
              <strong className="text-orange-300">+{mer.bonus.critDmg}% CritDMG</strong> ·{' '}
              <strong className="text-purple-300">+{mer.bonus.finalDmgPct}% Final DMG</strong>
            </p>
          </div>
          <span className="text-[10px] font-bold text-purple-200">
            Koin Abyss: {(state.abyssCoins ?? 0).toLocaleString('id-ID')}
          </span>
        </div>

        {/* 6 Realms × 5 Nodes Visual Track */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-6">
          {MERIDIAN_REALMS.map((r) => {
            const startNode = r.index * 5;
            const filledInRealm = Math.max(0, Math.min(5, mer.node - startNode));
            const cleared = filledInRealm === 5;
            return (
              <div
                key={r.name}
                className={`rounded-xl border p-2 text-[9px] ${
                  cleared
                    ? 'border-amber-400/70 bg-amber-950/35'
                    : filledInRealm > 0
                      ? 'border-sky-400/50 bg-sky-950/25'
                      : 'border-zinc-800 bg-black/50 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between font-bold" style={{ color: r.color }}>
                  <span className="truncate">{r.name}</span>
                  <span>{filledInRealm}/5</span>
                </div>
                <div className="mt-1 flex gap-0.5">
                  {Array.from({ length: 5 }, (_, idx) => (
                    <div
                      key={idx}
                      className="h-1.5 flex-1 rounded-sm"
                      style={{
                        backgroundColor: idx < filledInRealm ? r.color : 'rgba(39,39,42,0.9)',
                      }}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {!cost.maxed ? (
          <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-black/60 p-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 text-[10px]">
              <div className="font-bold text-zinc-200">
                {cost.isBreakthrough ? (
                  <span className="text-amber-300">★ TEROBOSAN ALAM {cost.nextRealmName} (+14% CritDMG &amp; +3% Final DMG!)</span>
                ) : (
                  <span>Titik Berikutnya: Alam {cost.nextRealmName} ({mer.node + 1}/30)</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-zinc-300">
                <span className={state.gold >= cost.gold ? 'text-amber-300 font-bold' : 'text-rose-400 font-bold'}>
                  {cost.gold.toLocaleString('id-ID')}g
                </span>
                <span>+</span>
                <span className={`inline-flex items-center gap-1 ${canAffordMat ? 'text-emerald-300 font-bold' : 'text-zinc-400'}`}>
                  <img src={MATERIAL_MAP[cost.matId].icon} alt={cost.matId} className="h-3.5 w-3.5 object-contain" />
                  {haveMat}/{cost.matQty} {MATERIAL_MAP[cost.matId].shortName}
                </span>
                <span className="text-zinc-500">atau</span>
                <span className={canAffordAbyss ? 'text-purple-300 font-bold' : 'text-zinc-500'}>
                  {cost.abyssCoins} Koin Abyss
                </span>
              </div>
            </div>

            <HoldRepeatButton
              disabled={!canUpgradeMer}
              onAction={() => onUpgradeMeridian(heroId, canAffordMat ? 'material' : 'abyss', { silent: true })}
              repeatBadgePrefix="+"
              className="btn-murim-gold inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{cost.isBreakthrough ? 'Terobos Alam!' : 'Kultivasi (Tahan)'}</span>
            </HoldRepeatButton>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-400/60 bg-amber-950/35 py-2 text-center font-display text-xs font-bold text-amber-200">
            ★★★★★ PUNCAK KAISAR ABADI (30/30) TERCAPAI!
          </div>
        )}
      </div>

      {/* Permanent Alchemy Pills Card */}
      <div className="rounded-2xl border border-emerald-500/35 bg-black/55 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-emerald-200 flex items-center gap-1.5">
              <FlaskConical className="h-4 w-4 text-emerald-400" />
              Pil Abadi Permanen (Maks {MAX_PERMANENT_PILLS_PER_HERO} Butir / Jenis)
            </h3>
            <p className="text-[10px] text-zinc-400">
              Total Pil {heroName}: +{pillBonus.atk} ATK · +{pillBonus.critDmg}% CritDMG · +{pillBonus.hp} HP · +{pillBonus.lifesteal}% LS · +{pillBonus.def} DEF · +{pillBonus.dmgRed}% Reduksi
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAlchemy}
            className="btn-murim-obsidian inline-flex min-h-[30px] items-center gap-1 rounded-xl px-2.5 text-[10px] font-bold text-emerald-200"
          >
            <FlaskConical className="h-3 w-3" /> Racik di Alkimia
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {PERMANENT_PILLS.map((pill) => {
            const consumed =
              pill.id === 'blade_pill'
                ? pillBonus.bladeCount
                : pill.id === 'dragon_blood_pill'
                  ? pillBonus.dragonCount
                  : pillBonus.jadeCount;
            const stock = state.permanentPills?.[pill.id] ?? 0;
            return (
              <div
                key={pill.id}
                className="flex flex-col justify-between gap-2 rounded-xl border bg-black/60 p-2.5"
                style={{ borderColor: `${pill.color}55` }}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <img src={pill.icon} alt={pill.name} className="h-9 w-9 shrink-0 rounded-lg border border-zinc-700 bg-black/70 p-1 object-contain" />
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-xs font-bold text-[#f2ece1]">{pill.name}</div>
                      <div className="text-[9px] text-zinc-400">
                        Stok Tas: <strong style={{ color: pill.color }}>{stock}</strong> · Terpakai:{' '}
                        <strong className="text-zinc-200">{consumed}/{MAX_PERMANENT_PILLS_PER_HERO}</strong>
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-zinc-900">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${(consumed / MAX_PERMANENT_PILLS_PER_HERO) * 100}%`,
                        backgroundColor: pill.color,
                      }}
                    />
                  </div>
                </div>
                <QuantityActionControl
                  compact
                  presetMode="percent"
                  maxQty={Math.min(stock, Math.max(0, MAX_PERMANENT_PILLS_PER_HERO - consumed))}
                  maxCap={MAX_PERMANENT_PILLS_PER_HERO}
                  ariaLabelPrefix={`Jumlah minum ${pill.shortName}`}
                  variant="jade"
                  onExecute={(qty) => onConsumePill(heroId, pill.id, qty)}
                  formatActionLabel={(qty, isOver) =>
                    consumed >= MAX_PERMANENT_PILLS_PER_HERO
                      ? 'Maks 30/30'
                      : isOver
                        ? 'Stok / Slot Kurang'
                        : `Minum ×${qty}`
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

interface ArtifactLegionProps {
  state: GameState;
  activeSquadId: SquadId;
  sectLegion: SectLegionBonus;
  onUpgradeArtifact: (artifactId: ArtifactId, payWith?: 'currency' | 'cores') => boolean;
  onEquipArtifact: (squadId: SquadId, artifactId: ArtifactId | null) => boolean;
}

/** Sub-Panel 4: Pusaka Regu (5 Squad Artifacts) + Formasi Sekte Global (12 Hero Legion) */
export const HeroArtifactLegionPanel: React.FC<ArtifactLegionProps> = ({
  state,
  activeSquadId,
  sectLegion,
  onUpgradeArtifact,
  onEquipArtifact,
}) => {
  const equipped = getSquadArtifact(state, activeSquadId);

  return (
    <div className="space-y-2.5">
      {/* Squad Artifacts Section */}
      <div className="rounded-2xl border border-amber-500/40 bg-black/55 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-amber-200 flex items-center gap-1.5">
              <Award className="h-4 w-4 text-amber-400" />
              Pusaka Regu {activeSquadId} (Aktif di Simulasi Pertarungan)
            </h3>
            <p className="text-[10px] text-zinc-400">
              Terpasang:{' '}
              {equipped ? (
                <strong style={{ color: equipped.def.color }}>
                  {equipped.def.name} Lv.{equipped.level}
                </strong>
              ) : (
                <span className="text-zinc-500">Belum ada Pusaka</span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
            <span className="rounded-lg border border-sky-400/50 bg-sky-950/50 px-2 py-0.5 text-sky-200">
              Inti Pusaka: {(state.artifactCores ?? 0).toLocaleString('id-ID')}
            </span>
            <span className="rounded-lg border border-purple-500/40 bg-purple-950/50 px-2 py-0.5 text-purple-200">
              Koin Abyss: {(state.abyssCoins ?? 0).toLocaleString('id-ID')}
            </span>
            <span className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-2 py-0.5 text-rose-200">
              Lencana Boss: {(state.bossMedals ?? 0).toLocaleString('id-ID')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ARTIFACTS.map((art) => {
            const lv = state.artifacts?.levels?.[art.id] ?? 0;
            const unlocked = lv > 0;
            const isEquippedHere = state.artifacts?.equippedBySquad?.[activeSquadId] === art.id;
            const equippedOther = ([1, 2, 3] as SquadId[]).find(
              (sid) => sid !== activeSquadId && state.artifacts?.equippedBySquad?.[sid] === art.id,
            );
            const eff = getArtifactEffectiveStats(art.id, Math.max(1, lv));
            const cost = getArtifactUpgradeCost(art.id, lv);
            const curBal = cost.currency === 'abyssCoins' ? (state.abyssCoins ?? 0) : (state.bossMedals ?? 0);
            const canUp = !cost.maxed && state.gold >= cost.gold && curBal >= cost.currencyCost;
            const canUpCore = !cost.maxed && state.gold >= cost.gold && (state.artifactCores ?? 0) >= cost.coreCost;

            const statChips: string[] = [];
            if (eff.atkPct) statChips.push(`+${eff.atkPct}% ATK`);
            if (eff.hpPct) statChips.push(`+${eff.hpPct}% HP`);
            if (eff.critDmg) statChips.push(`+${eff.critDmg}% CritDMG`);
            if (eff.dmgRed) statChips.push(`+${eff.dmgRed}% Reduksi`);
            if (eff.armorPen) statChips.push(`+${eff.armorPen}% Pen`);
            if (eff.acc) statChips.push(`+${eff.acc}% Akurasi`);
            if (eff.spd) statChips.push(`+${eff.spd} SPD`);
            if (eff.bossDmg) statChips.push(`+${eff.bossDmg}% BossDMG`);
            if (eff.crit) statChips.push(`+${eff.crit}% CRIT`);
            if (eff.lifesteal) statChips.push(`+${eff.lifesteal}% LS`);

            return (
              <div
                key={art.id}
                className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 ${
                  isEquippedHere
                    ? 'border-amber-400 bg-amber-950/35 shadow-[0_0_14px_rgba(245,158,11,0.22)]'
                    : unlocked
                      ? 'border-zinc-700 bg-black/60'
                      : 'border-zinc-800/80 bg-black/45 opacity-80'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start gap-2">
                    <div
                      className="rpg-slot flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border p-1"
                      style={{ borderColor: `${art.color}80` }}
                    >
                      <img src={art.icon} alt={art.name} className={`h-8 w-8 object-contain ${!unlocked ? 'grayscale opacity-50' : ''}`} />
                    </div>
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-display text-xs font-bold" style={{ color: art.color }}>
                          {art.name}
                        </span>
                        <span className="shrink-0 rounded bg-black/80 px-1.5 py-0.2 text-[9px] font-bold text-amber-300">
                          {unlocked ? `Lv.${lv}/${MAX_ARTIFACT_LEVEL}` : 'Terkunci'}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1 text-[8px] font-bold text-emerald-300">
                        {statChips.map((s) => (
                          <span key={s} className="rounded bg-black/70 border border-zinc-800 px-1 py-0.2">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <p className="text-[9px] text-zinc-300 leading-snug">
                    <Shield className="inline h-2.5 w-2.5 mr-0.5 text-amber-400" />
                    {art.battleEffectLabel}
                  </p>
                </div>

                <div className="space-y-1 border-t border-zinc-800/80 pt-1.5">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onEquipArtifact(activeSquadId, isEquippedHere ? null : art.id)}
                      className={`min-h-[30px] rounded-lg text-[9px] font-bold disabled:opacity-35 ${
                        isEquippedHere ? 'btn-murim-obsidian text-rose-200' : 'btn-murim-jade'
                      }`}
                    >
                      {!unlocked ? (
                        <span className="inline-flex items-center gap-0.5"><Lock className="h-2.5 w-2.5" /> Terkunci</span>
                      ) : isEquippedHere ? (
                        'Lepas'
                      ) : equippedOther ? (
                        `Pindah (R${equippedOther})`
                      ) : (
                        `Pasang R${activeSquadId}`
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={!canUp}
                      title={
                        cost.maxed
                          ? 'Level Maksimum'
                          : `${cost.gold.toLocaleString('id-ID')}g + ${cost.currencyCost} ${
                              cost.currency === 'abyssCoins' ? 'Koin Abyss' : 'Lencana Boss'
                            }`
                      }
                      onClick={() => onUpgradeArtifact(art.id, 'currency')}
                      className="btn-murim-gold min-h-[30px] rounded-lg px-1 text-[9px] font-bold disabled:opacity-35"
                    >
                      {cost.maxed
                        ? 'MAX Lv.10'
                        : cost.isUnlock
                          ? `Buka (${cost.currencyCost} ${cost.currency === 'abyssCoins' ? 'Abyss' : 'Boss'})`
                          : `Naik (${cost.currencyCost} ${cost.currency === 'abyssCoins' ? 'Abyss' : 'Boss'})`}
                    </button>
                  </div>
                  {!cost.maxed && (
                    <button
                      type="button"
                      disabled={!canUpCore}
                      title={`${cost.gold.toLocaleString('id-ID')}g + ${cost.coreCost} Inti Pusaka (dari Paviliun Gacha Banner 3)`}
                      onClick={() => onUpgradeArtifact(art.id, 'cores')}
                      className="btn-murim-obsidian min-h-[26px] w-full rounded-lg border border-sky-400/50 px-1.5 text-[9px] font-bold text-sky-200 disabled:opacity-35"
                    >
                      {cost.isUnlock ? `Buka pakai ${cost.coreCost} Inti Pusaka` : `Naik pakai ${cost.coreCost} Inti Pusaka`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Formasi Sekte Global (18 Hero Legion) */}
      <div className="rounded-2xl border border-emerald-500/35 bg-black/55 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xs sm:text-sm font-bold text-emerald-200">
              Formasi Sekte Global — {sectLegion.totalHeroes} Hero ({sectLegion.activeHeroes}/{sectLegion.totalHeroes} Aktif)
            </h3>
            <p className="text-[10px] text-zinc-400">
              Bonus permanen lintas seluruh Regu dari setiap Pendekar Awakening ★3 &amp; ★5+.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[9px] font-bold">
            <span className="text-emerald-300">+{sectLegion.hpPct}% HP</span>
            <span className="text-rose-300">+{sectLegion.atkPct}% ATK</span>
            <span className="text-orange-300">+{sectLegion.critDmgPct}% CritDMG</span>
            <span className="text-amber-300">+{sectLegion.finalDmgPct}% FinalDMG</span>
            <span className="text-sky-300">+{sectLegion.qiGainPct}% Qi+</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
          {sectLegion.contributors.map((c) => {
            const h = HERO_MAP[c.heroId];
            return (
              <div
                key={c.heroId}
                className={`flex items-center gap-2 rounded-xl border p-1.5 text-[9px] ${
                  c.tier === 5
                    ? 'border-amber-400/70 bg-amber-950/35'
                    : c.tier === 3
                      ? 'border-emerald-400/50 bg-emerald-950/25'
                      : 'border-zinc-800 bg-black/50 opacity-75'
                }`}
              >
                {h && (
                  <img
                    src={h.portrait}
                    alt={c.name}
                    className="h-8 w-8 shrink-0 rounded-lg border border-amber-400/40 object-cover object-top"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-bold text-[#f2ece1]">{c.name}</span>
                    <span className="shrink-0 font-bold text-amber-300 inline-flex items-center gap-0.5">
                      ★{c.stars}
                      {c.tier > 0 && <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1">
                    <RoleBadge roleId={c.roleId} compact />
                  </div>
                  <div className={`truncate font-semibold ${c.tier > 0 ? 'text-emerald-300' : 'text-zinc-500'}`}>
                    {c.bonusLabel}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
