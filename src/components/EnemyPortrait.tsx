import React, { useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Heart,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { ENEMY_CASTE_META, ROLE_MAP } from '../core/engine';
import type { EnemyCaste, HeroRoleId, SquadFormationResult } from '../core/types';

interface EnemyPortraitProps {
  portraitKey: string;
  name: string;
  accentColor?: string;
  caste?: EnemyCaste;
  tierBadge?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLS: Record<NonNullable<EnemyPortraitProps['size']>, string> = {
  xs: 'h-7 w-7 rounded-lg',
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-16 w-16 rounded-2xl',
  lg: 'h-[76px] w-[76px] sm:h-[84px] sm:w-[84px] rounded-2xl',
  xl: 'h-20 w-20 sm:h-24 sm:w-24 rounded-2xl',
};

/**
 * Renders `/assets/enemies/{portraitKey}.webp` with a Murim-styled SVG emblem fallback
 * so missing or failed images never cause broken <img> or console errors.
 */
export const EnemyPortrait: React.FC<EnemyPortraitProps> = ({
  portraitKey,
  name,
  accentColor = '#f43f5e',
  caste,
  tierBadge,
  size = 'md',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const src = `/assets/enemies/${portraitKey}.webp`;
  const casteMeta = caste ? ENEMY_CASTE_META[caste] : null;
  const isBoss = caste === 'boss' || caste === 'miniboss';

  return (
    <div
      title={name}
      className={`relative shrink-0 overflow-hidden border bg-black ${SIZE_CLS[size]} ${className}`}
      style={{
        borderColor: `${accentColor}${isBoss ? 'cc' : '77'}`,
        boxShadow: isBoss
          ? `0 0 18px ${accentColor}44, inset 0 0 14px rgba(0,0,0,0.85)`
          : `0 0 8px ${accentColor}26`,
      }}
    >
      {!failed ? (
        <img
          src={src}
          alt={name}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center p-1 text-center"
          style={{
            background: `radial-gradient(circle at 50% 35%, ${accentColor}38, #0a090d 82%)`,
          }}
        >
          <Skull className="h-1/2 w-1/2" style={{ color: accentColor }} />
        </div>
      )}

      {/* Bottom subtle vignette so badge stays crisp */}
      {(tierBadge || (casteMeta && size !== 'xs' && size !== 'sm')) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-1 pb-0.5 pt-2 text-center">
          <span
            className="block truncate text-[7px] font-black uppercase tracking-wider leading-none"
            style={{ color: accentColor }}
          >
            {tierBadge ?? casteMeta?.label}
          </span>
        </div>
      )}
    </div>
  );
};

const ROLE_ICON: Record<HeroRoleId, React.FC<{ className?: string }>> = {
  tank: Shield,
  fighter: Swords,
  assassin: Zap,
  breaker: Flame,
  controller: Sparkles,
  support: Heart,
};

export const RoleBadge: React.FC<{
  roleId: HeroRoleId;
  showPosition?: boolean;
  compact?: boolean;
}> = ({ roleId, showPosition = false, compact = false }) => {
  const role = ROLE_MAP[roleId];
  if (!role) return null;
  const Icon = ROLE_ICON[roleId];
  return (
    <span
      title={`${role.name} (${role.position === 'front' ? 'Garis Depan' : 'Baris Belakang'}) · ${role.description}`}
      className={`inline-flex items-center gap-1 rounded-md border font-bold leading-none ${
        compact ? 'px-1 py-0.5 text-[8px]' : 'px-1.5 py-0.5 text-[9px]'
      }`}
      style={{
        borderColor: `${role.color}66`,
        backgroundColor: `${role.color}1c`,
        color: role.color,
      }}
    >
      <Icon className={compact ? 'h-2.5 w-2.5 shrink-0' : 'h-3 w-3 shrink-0'} />
      <span>{role.name}</span>
      {showPosition && (
        <span className="rounded bg-black/55 px-1 py-0.2 text-[7px] text-zinc-200">
          {role.position === 'front' ? 'Depan' : 'Belakang'}
        </span>
      )}
    </span>
  );
};

export const FormationBadge: React.FC<{
  formation: SquadFormationResult;
  showDetail?: boolean;
}> = ({ formation, showDetail = false }) => (
  <div
    title={`${formation.name} (${formation.frontCount} Depan / ${formation.backCount} Belakang) · ${formation.bonusLabel}`}
    className={`rounded-xl border px-2 py-1 text-[9px] leading-tight ${
      formation.isPenalty ? 'animate-pulse' : ''
    }`}
    style={{
      borderColor: `${formation.color}70`,
      backgroundColor: `${formation.color}18`,
    }}
  >
    <div className="flex items-center justify-between gap-1.5 font-bold" style={{ color: formation.color }}>
      <span className="inline-flex items-center gap-1 truncate">
        {formation.isPenalty ? (
          <AlertTriangle className="h-3 w-3 shrink-0" />
        ) : (
          <Shield className="h-3 w-3 shrink-0" />
        )}
        <span className="truncate">{formation.name}</span>
      </span>
      <span className="shrink-0 rounded bg-black/55 px-1 py-0.2 text-[8px] text-zinc-200">
        {formation.frontCount}D·{formation.backCount}B
      </span>
    </div>
    {showDetail && (
      <div className="mt-0.5 truncate text-[8px] text-zinc-200/90">{formation.bonusLabel}</div>
    )}
  </div>
);
