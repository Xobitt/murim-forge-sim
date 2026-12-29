import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseHoldRepeatOptions {
  /**
   * Called on initial press (stepMultiplier = 1) and repeatedly while held.
   * Return `false` to immediately halt repeating (e.g. out of Gold/materials or hit cap).
   */
  onAction: (stepMultiplier: number) => boolean | void;
  disabled?: boolean;
  initialDelayMs?: number;
  startIntervalMs?: number;
  minIntervalMs?: number;
  accelFactor?: number;
  /** Enable progressive step multiplier acceleration (0.4s -> 90ms, 1.5s -> ×5, 3.0s -> ×25) */
  accelerateSteps?: boolean;
}

export function useHoldRepeat({
  onAction,
  disabled = false,
  initialDelayMs = 380,
  startIntervalMs = 110,
  minIntervalMs = 70,
  accelFactor = 0.88,
  accelerateSteps = false,
}: UseHoldRepeatOptions) {
  const [holding, setHolding] = useState(false);
  const [holdCount, setHoldCount] = useState(0);

  const actionRef = useRef(onAction);
  const disabledRef = useRef(disabled);
  const accelStepsRef = useRef(accelerateSteps);
  const timerRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const startedAtRef = useRef(0);
  const intervalRef = useRef(startIntervalMs);
  const countRef = useRef(0);

  actionRef.current = onAction;
  disabledRef.current = disabled;
  accelStepsRef.current = accelerateSteps;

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
        const elapsed = Date.now() - startedAtRef.current;
        const stepMult = accelStepsRef.current
          ? elapsed >= 3000
            ? 25
            : elapsed >= 1500
              ? 5
              : 1
          : 1;
        const res = actionRef.current(stepMult);
        if (res === false) {
          stop();
          return;
        }
        countRef.current += stepMult;
        setHoldCount(countRef.current);
        const nextDelay = accelStepsRef.current
          ? elapsed >= 400
            ? 90
            : intervalRef.current
          : Math.max(minIntervalMs, Math.round(intervalRef.current * accelFactor));
        intervalRef.current = nextDelay;
        scheduleNext(nextDelay);
      }, delay);
    },
    [accelFactor, minIntervalMs, stop],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (disabledRef.current) return;
      stop();
      const first = actionRef.current(1);
      if (first === false) return;
      activeRef.current = true;
      startedAtRef.current = Date.now();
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
