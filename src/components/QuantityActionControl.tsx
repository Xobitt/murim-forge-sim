import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HoldRepeatButton } from './HoldRepeatButton';

export interface QuantityActionControlProps {
  /** Maximum currently affordable / usable quantity. */
  maxQty: number;
  /** Upper cap when pressing Max or typing (defaults to 99_999). */
  maxCap?: number;
  /** Initial displayed quantity (defaults to 1). */
  defaultQty?: number;
  /** Quick preset pill row under the input: 'percent' (25%|50%|75%|MAX) or 'fixed' (+10|+100|+1K|MAX). */
  presetMode?: 'percent' | 'fixed';
  /** Executes the atomic O(1) action for `qty`. Return `false` to halt hold-repeat. */
  onExecute: (qty: number) => boolean | void;
  /** Formats primary button text dynamically with live cost/result preview. */
  formatActionLabel: (qty: number, isOverMax: boolean) => React.ReactNode;
  /** Primary button visual variant. */
  variant?: 'gold' | 'jade' | 'obsidian' | 'crimson';
  /** Optional accessibility prefix for inputs/buttons. */
  ariaLabelPrefix?: string;
  /** Extra compact spacing for narrow 4-5 column cards. */
  compact?: boolean;
  /** Disabled override. */
  disabled?: boolean;
  /** Optional badge prefix when holding execute button. */
  repeatBadgePrefix?: string;
}

const VARIANT_CLS: Record<NonNullable<QuantityActionControlProps['variant']>, string> = {
  gold: 'btn-murim-gold text-black',
  jade: 'btn-murim-jade text-black',
  obsidian: 'btn-murim-obsidian text-amber-200 border-amber-500/40',
  crimson: 'btn-murim-crimson text-white',
};

/**
 * Compact Universal Quantity & Hold-Repeat Action Control (v3.5.2):
 * - Row 1: [-] (hold-accel) | numeric input (Enter executes) | [+] (hold-accel) | optional [Max]
 * - Optional Preset Row: 'percent' (25%|50%|75%|MAX) or 'fixed' (+10|+100|+1K|MAX accumulative)
 * - Primary Execute Row: HoldRepeatButton executing O(1) batch for current qty.
 */
export const QuantityActionControl: React.FC<QuantityActionControlProps> = ({
  maxQty,
  maxCap = 99_999,
  defaultQty = 1,
  presetMode,
  onExecute,
  formatActionLabel,
  variant = 'gold',
  ariaLabelPrefix = 'Jumlah',
  compact = false,
  disabled = false,
  repeatBadgePrefix = '×',
}) => {
  const safeMax = Math.max(0, Math.min(maxCap, Math.floor(maxQty)));
  const [rawInput, setRawInput] = useState<string>(String(Math.max(1, defaultQty)));

  const parsedNum = rawInput.trim() === '' ? 0 : Math.floor(Number(rawInput));
  const validQty = Number.isFinite(parsedNum) && parsedNum >= 1 ? Math.min(maxCap, parsedNum) : 0;
  const isOverMax = validQty > safeMax && safeMax >= 0;
  const canExecute = !disabled && safeMax > 0 && validQty >= 1 && validQty <= safeMax;

  const qtyRef = useRef(validQty);
  qtyRef.current = validQty;
  const safeMaxRef = useRef(safeMax);
  safeMaxRef.current = safeMax;
  const canExecuteRef = useRef(canExecute);
  canExecuteRef.current = canExecute;

  useEffect(() => {
    if (safeMax > 0 && rawInput === '0') {
      setRawInput('1');
    }
  }, [rawInput, safeMax]);

  const setQtyDirect = useCallback((next: number) => {
    const clamped = Math.max(1, Math.min(maxCap, Math.floor(next)));
    qtyRef.current = clamped;
    setRawInput(String(clamped));
  }, [maxCap]);

  const stepBy = useCallback(
    (delta: number): boolean => {
      const limit = Math.max(1, safeMaxRef.current);
      const cur = qtyRef.current >= 1 ? qtyRef.current : 1;
      const next = Math.max(1, Math.min(limit, cur + delta));
      if (next === cur && delta !== 0) return false;
      qtyRef.current = next;
      setRawInput(String(next));
      return true;
    },
    [],
  );

  const handleSetMax = useCallback(() => {
    setQtyDirect(Math.max(1, safeMaxRef.current));
  }, [setQtyDirect]);

  const handlePercentPreset = useCallback(
    (pct: 25 | 50 | 75 | 100) => {
      const limit = Math.max(1, safeMaxRef.current);
      const target = pct >= 100 ? limit : Math.max(1, Math.floor(limit * (pct / 100)));
      setQtyDirect(target);
    },
    [setQtyDirect],
  );

  const handleFixedAdd = useCallback(
    (delta: number) => {
      const limit = Math.max(1, safeMaxRef.current);
      const cur = qtyRef.current;
      // When starting at default 1 (or empty), clicking +10 yields 10 (not 11!), then 20, 30...
      const next = cur <= 1 ? Math.min(limit, delta) : Math.min(limit, cur + delta);
      setQtyDirect(Math.max(1, next));
    },
    [setQtyDirect],
  );

  const executeCurrent = useCallback((): boolean => {
    const q = qtyRef.current;
    if (disabled || safeMaxRef.current <= 0 || q < 1 || q > safeMaxRef.current) return false;
    const res = onExecute(q);
    return res !== false;
  }, [disabled, onExecute]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = e.target.value.replace(/[^\d]/g, '');
    if (digitsOnly === '') {
      setRawInput('');
      return;
    }
    const n = Math.min(maxCap, parseInt(digitsOnly, 10));
    setRawInput(String(n));
  };

  const handleInputBlur = () => {
    if (rawInput.trim() === '' || parsedNum < 1) {
      setRawInput('1');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && canExecuteRef.current) {
      e.preventDefault();
      executeCurrent();
    }
  };

  const rowH = compact ? 'min-h-[26px]' : 'min-h-[30px]';
  const btnH = compact ? 'min-h-[30px]' : 'min-h-[34px]';

  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      {/* Row 1: [-] | input | [+] | optional [Max] when no preset bar */}
      <div className="flex w-full min-w-0 items-stretch gap-1">
        <HoldRepeatButton
          disabled={disabled || validQty <= 1}
          onStep={(mult) => stepBy(-mult)}
          hideBadge
          ariaLabel={`Kurangi ${ariaLabelPrefix}`}
          className={`flex ${rowH} w-7 shrink-0 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900/90 text-xs font-black text-zinc-200 hover:border-amber-400/70 disabled:opacity-35`}
        >
          -
        </HoldRepeatButton>

        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={ariaLabelPrefix}
          value={rawInput}
          onChange={handleInputChange}
          onBlur={handleInputBlur}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          className={`${rowH} min-w-0 flex-1 rounded-md border bg-black/80 px-1.5 text-center font-mono text-[11px] font-bold outline-none transition-colors ${
            isOverMax
              ? 'border-rose-500/80 text-rose-300 focus:border-rose-400'
              : 'border-zinc-700 text-amber-100 focus:border-amber-400'
          }`}
        />

        <HoldRepeatButton
          disabled={disabled || safeMax <= 0 || validQty >= safeMax}
          onStep={(mult) => stepBy(mult)}
          hideBadge
          ariaLabel={`Tambah ${ariaLabelPrefix}`}
          className={`flex ${rowH} w-7 shrink-0 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900/90 text-xs font-black text-zinc-200 hover:border-amber-400/70 disabled:opacity-35`}
        >
          +
        </HoldRepeatButton>

        {!presetMode && (
          <button
            type="button"
            disabled={disabled || safeMax <= 0}
            onClick={handleSetMax}
            title={`Isi maksimum (${safeMax.toLocaleString('id-ID')})`}
            className={`${rowH} shrink-0 rounded-md border border-amber-500/45 bg-amber-950/50 px-1.5 text-[9px] font-black uppercase text-amber-200 hover:bg-amber-900/60 disabled:opacity-35`}
          >
            Max
          </button>
        )}
      </div>

      {/* Quick Preset Pills Row ('percent' | 'fixed') */}
      {presetMode === 'percent' && (
        <div className="grid grid-cols-4 gap-1">
          {([25, 50, 75, 100] as const).map((pct) => (
            <button
              key={pct}
              type="button"
              disabled={disabled || safeMax <= 0}
              onClick={() => handlePercentPreset(pct)}
              className={`min-h-[22px] rounded border text-[9px] font-bold transition-colors disabled:opacity-35 ${
                pct === 100
                  ? 'border-amber-500/50 bg-amber-950/50 text-amber-200 hover:bg-amber-900/60'
                  : 'border-zinc-700/80 bg-zinc-900/80 text-zinc-300 hover:border-amber-400/60 hover:text-amber-100'
              }`}
            >
              {pct === 100 ? 'MAX' : `${pct}%`}
            </button>
          ))}
        </div>
      )}

      {presetMode === 'fixed' && (
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { label: '+10', val: 10 },
              { label: '+100', val: 100 },
              { label: '+1K', val: 1000 },
            ] as const
          ).map((p) => (
            <button
              key={p.label}
              type="button"
              disabled={disabled || safeMax <= 0}
              onClick={() => handleFixedAdd(p.val)}
              className="min-h-[22px] rounded border border-zinc-700/80 bg-zinc-900/80 text-[9px] font-bold text-zinc-300 hover:border-amber-400/60 hover:text-amber-100 disabled:opacity-35"
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            disabled={disabled || safeMax <= 0}
            onClick={handleSetMax}
            className="min-h-[22px] rounded border border-amber-500/50 bg-amber-950/50 text-[9px] font-black text-amber-200 hover:bg-amber-900/60 disabled:opacity-35"
          >
            MAX
          </button>
        </div>
      )}

      {/* Primary Execute Button (also supports Hold-Repeat!) */}
      <HoldRepeatButton
        disabled={!canExecute}
        onAction={executeCurrent}
        repeatBadgePrefix={repeatBadgePrefix}
        className={`flex ${btnH} w-full min-w-0 items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-bold leading-tight disabled:opacity-35 ${
          isOverMax && safeMax >= 0
            ? 'border border-rose-500/50 bg-rose-950/40 text-rose-300'
            : VARIANT_CLS[variant]
        }`}
      >
        <span className="truncate">{formatActionLabel(Math.max(1, validQty), isOverMax)}</span>
      </HoldRepeatButton>
    </div>
  );
};
