import React from 'react';
import { useHoldRepeat } from '../hooks/useHoldRepeat';

interface HoldRepeatButtonProps {
  /** Return `false` to stop repeating immediately. */
  onAction: () => boolean | void;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  repeatBadgePrefix?: string;
  initialDelayMs?: number;
  startIntervalMs?: number;
  minIntervalMs?: number;
  children: React.ReactNode;
}

/**
 * Universal Hold-to-Repeat button for SAFE repeatable actions only.
 * Never use on destructive actions (Ascension, risky T2+ Gem Fuse, Salvage, Reset).
 */
export const HoldRepeatButton: React.FC<HoldRepeatButtonProps> = ({
  onAction,
  disabled = false,
  className = '',
  style,
  title,
  repeatBadgePrefix = '+',
  initialDelayMs,
  startIntervalMs,
  minIntervalMs,
  children,
}) => {
  const { holding, holdCount, bind } = useHoldRepeat({
    onAction,
    disabled,
    initialDelayMs,
    startIntervalMs,
    minIntervalMs,
  });

  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      style={style}
      {...bind}
      className={`relative select-none touch-none ${holding ? 'scale-[0.97] brightness-110' : ''} ${className}`}
    >
      {children}
      {holding && holdCount >= 2 && (
        <span
          key={holdCount}
          className="float-pop pointer-events-none absolute -top-5 left-1/2 z-30 -translate-x-1/2 rounded-full border border-amber-300/80 bg-[#1a130b]/95 px-2 py-0.5 text-[10px] font-black text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.55)] whitespace-nowrap"
        >
          {repeatBadgePrefix}
          {holdCount}
        </span>
      )}
    </button>
  );
};
