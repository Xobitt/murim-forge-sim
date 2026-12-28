import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseHoldRepeatOptions {
  /** Return `false` to immediately halt repeating (e.g. out of Gold/materials or hit cap). */
  onAction: () => boolean | void;
  disabled?: boolean;
  initialDelayMs?: number;
  startIntervalMs?: number;
  minIntervalMs?: number;
  accelFactor?: number;
}

export function useHoldRepeat({
  onAction,
  disabled = false,
  initialDelayMs = 300,
  startIntervalMs = 150,
  minIntervalMs = 60,
  accelFactor = 0.84,
}: UseHoldRepeatOptions) {
  const [holding, setHolding] = useState(false);
  const [holdCount, setHoldCount] = useState(0);

  const actionRef = useRef(onAction);
  const disabledRef = useRef(disabled);
  const timerRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const intervalRef = useRef(startIntervalMs);
  const countRef = useRef(0);

  actionRef.current = onAction;
  disabledRef.current = disabled;

  const stop = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (activeRef.current) {
      activeRef.current = false;
      setHolding(false);
    }
  }, []);

  useEffect(() => {
    if (disabled) stop();
  }, [disabled, stop]);

  useEffect(() => {
    const onGlobalUp = () => stop();
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    window.addEventListener('blur', onGlobalUp);
    return () => {
      stop();
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
      window.removeEventListener('blur', onGlobalUp);
    };
  }, [stop]);

  const scheduleNext = useCallback(
    (delay: number) => {
      timerRef.current = window.setTimeout(() => {
        if (!activeRef.current || disabledRef.current) {
          stop();
          return;
        }
        const res = actionRef.current();
        if (res === false) {
          stop();
          return;
        }
        countRef.current += 1;
        setHoldCount(countRef.current);
        intervalRef.current = Math.max(minIntervalMs, Math.round(intervalRef.current * accelFactor));
        scheduleNext(intervalRef.current);
      }, delay);
    },
    [accelFactor, minIntervalMs, stop],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      // Only primary mouse button or touch/pen
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (disabledRef.current) return;
      stop();
      const first = actionRef.current();
      if (first === false) return;
      activeRef.current = true;
      countRef.current = 1;
      intervalRef.current = startIntervalMs;
      setHolding(true);
      setHoldCount(1);
      scheduleNext(initialDelayMs);
    },
    [initialDelayMs, scheduleNext, startIntervalMs, stop],
  );

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
  }, []);

  return {
    holding,
    holdCount,
    bind: {
      onPointerDown,
      onPointerUp: stop,
      onPointerLeave: stop,
      onPointerCancel: stop,
      onContextMenu,
    },
  };
}
