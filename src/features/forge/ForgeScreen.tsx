import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Flame, Hammer, Droplets, Sparkles, CheckCircle2, Play, Pause, Lock, ShoppingBag, X } from 'lucide-react';
import { audioEngine } from '../../core/audio';
import { services } from '../../services';
import {
  BLUEPRINTS,
  MATERIAL_MAP,
  MATERIAL_SOURCES,
  MAX_BATCH_FORGE,
  RARITY_META,
  SET_MAP,
  SETS,
  SLOT_LABELS,
  WEAPON_CLASS_META,
  WEAPON_CLASS_ORDER,
  canAffordMaterials,
  getMaxBatchCraftCount,
  getWeaponClassForBlueprint,
  isTierUnlocked,
} from '../../core/engine';
import type { BatchForgeSummary, BlueprintDef, CraftedItem, GameState, MaterialId, SetId, WeaponClass } from '../../core/types';
import { ItemIcon } from '../../components/ItemCard';
import { QuantityActionControl } from '../../components/QuantityActionControl';

type ForgePhase = 'idle' | 'heat' | 'hammer' | 'quench' | 'reveal';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'ember' | 'spark' | 'steam';
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface Hotspot {
  xNorm: number;
  yOffset: number;
  hit: boolean;
}

interface Props {
  state: GameState;
  onStartForge: (blueprint: BlueprintDef) => boolean;
  onCompleteForge: (blueprint: BlueprintDef, qualityScore: number) => CraftedItem;
  onBatchForge: (blueprint: BlueprintDef, count: number) => BatchForgeSummary | null;
  onPatchAutomation: (patch: { autoForge?: boolean; autoForgeBlueprintId?: string }) => void;
  onFindMaterials: (targetTab: 'shop' | 'expedition', missingName: string) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
}

function vibrate(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // ignore unsupported
  }
}

export const ForgeCanvas: React.FC<Props> = ({
  state,
  onStartForge,
  onCompleteForge,
  onBatchForge,
  onPatchAutomation,
  onFindMaterials,
  onToast,
}) => {
  const initialBpId = state.automation.autoForgeBlueprintId || 'iw_weapon';
  const initialSetId = BLUEPRINTS.find((b) => b.id === initialBpId)?.setId ?? 'ironwolf';
  const [selectedSet, setSelectedSet] = useState<SetId>(initialSetId);
  const [selectedBpId, setSelectedBpId] = useState<string>(initialBpId);
  const [bpFilter, setBpFilter] = useState<'all' | 'armor' | WeaponClass>('all');
  const [phase, setPhase] = useState<ForgePhase>('idle');
  const [hammerHits, setHammerHits] = useState(0);
  const [revealedItem, setRevealedItem] = useState<CraftedItem | null>(null);
  const [batchSummary, setBatchSummary] = useState<BatchForgeSummary | null>(null);
  const autoForge = state.automation.autoForge;
  const setAutoForge = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const val = typeof next === 'function' ? next(state.automation.autoForge) : next;
      onPatchAutomation({ autoForge: val, autoForgeBlueprintId: selectedBpId });
    },
    [onPatchAutomation, selectedBpId, state.automation.autoForge],
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heatLabelRef = useRef<HTMLSpanElement | null>(null);
  const autoBarRef = useRef<HTMLDivElement | null>(null);
  const canvasSizeRef = useRef<{ w: number; h: number }>({ w: 800, h: 360 });
  const wakeCanvasRef = useRef<() => void>(() => {});
  const lastHeatIntRef = useRef<number>(-1);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const quenchStartYRef = useRef<number | null>(null);

  const phaseRef = useRef<ForgePhase>('idle');
  const bpRef = useRef<BlueprintDef>(BLUEPRINTS[0]);
  const materialsRef = useRef(state.materials);
  const upgradesRef = useRef(state.upgrades);
  const vipPointsRef = useRef(state.vipPoints);
  vipPointsRef.current = state.vipPoints;
  const autoForgeRef = useRef(autoForge);
  const onStartForgeRef = useRef(onStartForge);
  const onCompleteForgeRef = useRef(onCompleteForge);
  const onToastRef = useRef(onToast);
  const setAutoForgeRef = useRef(setAutoForge);
  const heatRef = useRef(0);
  const heatingHeldRef = useRef(false);
  const heatQualityRef = useRef(0);
  const hammerHitsRef = useRef(0);
  const hammerQualitySumRef = useRef(0);
  const hotspotsRef = useRef<Hotspot[]>([]);
  const pulseRef = useRef(0);
  const shakeRef = useRef(0);
  const anvilBounceRef = useRef(0);
  const particlesRef = useRef<Particle[]>([]);
  const textsRef = useRef<FloatingText[]>([]);
  const lastBellowsSfxRef = useRef(0);

  const selectedBp = BLUEPRINTS.find((b) => b.id === selectedBpId) ?? BLUEPRINTS[0];
  const filteredBps = BLUEPRINTS.filter((b) => {
    if (b.setId !== selectedSet) return false;
    if (bpFilter === 'all') return true;
    if (bpFilter === 'armor') return b.slot !== 'weapon';
    return b.slot === 'weapon' && getWeaponClassForBlueprint(b) === bpFilter;
  });
  const tierStatus = isTierUnlocked(state, selectedBp.tier);
  const currentMastery = state.mastery[selectedBp.id] ?? 0;
  const isMastered = currentMastery >= selectedBp.masteryRequired;
  const canCraft = tierStatus.unlocked && canAffordMaterials(state.materials, selectedBp.materials);
  const maxBatch = tierStatus.unlocked ? getMaxBatchCraftCount(state.materials, selectedBp, MAX_BATCH_FORGE) : 0;
  const missingEntry = (Object.entries(selectedBp.materials) as [MaterialId, number][]).find(
    ([mid, qty]) => (state.materials[mid] ?? 0) < qty,
  );
  const missingInfo = missingEntry
    ? { mat: MATERIAL_MAP[missingEntry[0]], src: MATERIAL_SOURCES[missingEntry[0]] }
    : null;

  const goldenMin = Math.max(54, 68 - (state.upgrades.furnace - 1) * 3.5);
  const goldenMax = Math.min(92, 82 + (state.upgrades.furnace - 1) * 2.5);
  const goldenMinRef = useRef(goldenMin);
  const goldenMaxRef = useRef(goldenMax);
  goldenMinRef.current = goldenMin;
  goldenMaxRef.current = goldenMax;
  bpRef.current = selectedBp;
  phaseRef.current = phase;
  materialsRef.current = state.materials;
  upgradesRef.current = state.upgrades;
  autoForgeRef.current = autoForge;
  onStartForgeRef.current = onStartForge;
  onCompleteForgeRef.current = onCompleteForge;
  onToastRef.current = onToast;
  setAutoForgeRef.current = setAutoForge;

  useEffect(() => {
    const img = new Image();
    img.src = '/assets/bg/bg_forge.webp';
    img.onload = () => {
      bgImgRef.current = img;
      wakeCanvasRef.current();
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let lastDraw = 0;
    let lastStep = performance.now();
    const MIN_FRAME_MS = 1000 / 60; // Cap at 60 FPS even on 144Hz/180Hz displays

    const syncSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const lowPower = document.documentElement.classList.contains('low-power-mode');
      const dpr = lowPower ? 1 : Math.min(1.25, window.devicePixelRatio || 1);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      canvasSizeRef.current = { w: rect.width, h: rect.height };
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastStep) / 1000));
      lastStep = now;

      const canvas = canvasRef.current;
      if (!canvas) return false;
      const { w, h } = canvasSizeRef.current;
      if (canvas.width === 0 || canvas.height === 0) syncSize();
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      const dprX = canvas.width / Math.max(1, w);
      const dprY = canvas.height / Math.max(1, h);

      ctx.save();
      ctx.scale(dprX, dprY);

      const isActiveForge =
        phaseRef.current === 'heat' || phaseRef.current === 'hammer' || phaseRef.current === 'quench';

      if (phaseRef.current === 'heat') {
        if (heatingHeldRef.current) {
          heatRef.current = Math.min(100, heatRef.current + dt * 58);
          if (now - lastBellowsSfxRef.current > 420) {
            audioEngine.playBellows();
            lastBellowsSfxRef.current = now;
          }
          if (Math.random() < 0.55) {
            particlesRef.current.push({
              x: w * 0.18 + (Math.random() - 0.5) * 80,
              y: h * 0.52 + (Math.random() - 0.5) * 40,
              vx: 35 + Math.random() * 65,
              vy: -55 - Math.random() * 90,
              life: 0,
              maxLife: 0.7 + Math.random() * 0.5,
              size: 2 + Math.random() * 2.5,
              color: Math.random() < 0.5 ? '#fbbf24' : '#fb923c',
              kind: 'ember',
            });
          }
        } else {
          heatRef.current = Math.max(0, heatRef.current - dt * 16);
        }
        // Direct ref text update — ZERO React re-renders during heat hold!
        const roundedHeat = Math.round(heatRef.current);
        if (roundedHeat !== lastHeatIntRef.current) {
          lastHeatIntRef.current = roundedHeat;
          if (heatLabelRef.current) {
            heatLabelRef.current.textContent = String(roundedHeat);
          }
        }
      }

      if (phaseRef.current === 'hammer') {
        pulseRef.current += dt * (3.0 + bpRef.current.difficulty * 0.4);
      }

      shakeRef.current = Math.max(0, shakeRef.current - dt * 28);
      anvilBounceRef.current = Math.max(0, anvilBounceRef.current - dt * 22);

      if (shakeRef.current > 0.1) {
        ctx.translate(
          (Math.random() - 0.5) * shakeRef.current * 1.8,
          (Math.random() - 0.5) * shakeRef.current * 1.4,
        );
      }

      const bg = bgImgRef.current;
      if (bg) {
        const scale = Math.max(w / bg.width, h / bg.height);
        const dw = bg.width * scale;
        const dh = bg.height * scale;
        ctx.drawImage(bg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#0d0c12';
        ctx.fillRect(0, 0, w, h);
      }

      const grad = ctx.createRadialGradient(w * 0.5, h * 0.55, w * 0.1, w * 0.5, h * 0.5, w * 0.75);
      grad.addColorStop(0, 'rgba(11,11,15,0.08)');
      grad.addColorStop(1, 'rgba(5,5,8,0.68)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const glowAlpha = 0.14 + (phaseRef.current === 'heat' ? (heatRef.current / 100) * 0.34 : 0.08);
      const fGrad = ctx.createRadialGradient(w * 0.22, h * 0.54, 15, w * 0.22, h * 0.54, w * 0.38);
      fGrad.addColorStop(0, `rgba(251, 146, 60, ${glowAlpha})`);
      fGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = fGrad;
      ctx.fillRect(0, 0, w, h);

      // Only spawn ambient embers while actively forging so idle canvas sleeps at 0 FPS!
      if (isActiveForge && particlesRef.current.length < 90 && Math.random() < 0.22) {
        particlesRef.current.push({
          x: Math.random() * w * 0.9,
          y: h * (0.62 + Math.random() * 0.38),
          vx: (Math.random() - 0.35) * 24,
          vy: -18 - Math.random() * 34,
          life: 0,
          maxLife: 1.6 + Math.random() * 1.4,
          size: 1.5 + Math.random() * 2,
          color: Math.random() < 0.65 ? '#f59e0b' : '#ef4444',
          kind: 'ember',
        });
      }

      const cx = w * 0.5;
      const cy = h * 0.5 + anvilBounceRef.current * 1.1;

      if (isActiveForge) {
        const barW = Math.min(380, w * 0.64);
        const barH = Math.min(40, Math.max(28, h * 0.1));
        const bx = cx - barW / 2;
        const by = cy - barH / 2;

        const t = phaseRef.current === 'quench' ? 0.85 : Math.max(0.08, heatRef.current / 100);
        const metalColor =
          t < 0.35
            ? `rgb(${Math.round(90 + t * 220)}, ${Math.round(70 + t * 50)}, ${Math.round(75 - t * 60)})`
            : t < 0.72
              ? `rgb(${Math.round(167 + (t - 0.35) * 230)}, ${Math.round(88 + (t - 0.35) * 260)}, ${Math.round(45 + (t - 0.35) * 80)})`
              : `rgb(255, ${Math.round(186 + (t - 0.72) * 240)}, ${Math.round(75 + (t - 0.72) * 580)})`;

        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath();
        ctx.roundRect(bx - 6, by + 10, barW + 12, barH + 4, 14);
        ctx.fill();

        // Lightweight translucent glow halo instead of expensive 56px ctx.shadowBlur Gaussian pass
        ctx.fillStyle = t > 0.72 ? 'rgba(255, 224, 140, 0.24)' : 'rgba(234, 88, 12, 0.22)';
        ctx.beginPath();
        ctx.roundRect(bx - 10, by - 8, barW + 24, barH + 16, 18);
        ctx.fill();

        ctx.fillStyle = metalColor;
        ctx.beginPath();
        ctx.moveTo(bx, by + barH * 0.2);
        ctx.lineTo(bx + barW - 38, by);
        ctx.lineTo(bx + barW + 8, by + barH / 2);
        ctx.lineTo(bx + barW - 38, by + barH);
        ctx.lineTo(bx, by + barH * 0.8);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 245, 220, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx + 8, by + barH * 0.5);
        ctx.lineTo(bx + barW - 12, by + barH * 0.5);
        ctx.stroke();

        if (phaseRef.current === 'hammer') {
          const idx = hammerHitsRef.current;
          hotspotsRef.current.forEach((hs, i) => {
            const hx = bx + barW * hs.xNorm;
            const hy = cy + hs.yOffset;
            if (hs.hit) {
              ctx.fillStyle = 'rgba(52, 211, 153, 0.85)';
              ctx.beginPath();
              ctx.arc(hx, hy, 7, 0, Math.PI * 2);
              ctx.fill();
            } else if (i === idx) {
              const osc = 0.5 + 0.5 * Math.sin(pulseRef.current);
              const ringR = 14 + osc * 28;
              const isGolden = Math.abs(ringR - 22) < 9;
              ctx.strokeStyle = isGolden ? '#fbbf24' : '#f97316';
              ctx.lineWidth = isGolden ? 3.5 : 2;
              ctx.beginPath();
              ctx.arc(hx, hy, ringR, 0, Math.PI * 2);
              ctx.stroke();

              ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.arc(hx, hy, 22, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);

              ctx.fillStyle = '#fff7ed';
              ctx.beginPath();
              ctx.arc(hx, hy, 10, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.strokeStyle = 'rgba(251, 146, 60, 0.35)';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(hx, hy, 10, 0, Math.PI * 2);
              ctx.stroke();
            }
          });
        }
      }

      if (phaseRef.current === 'heat') {
        const mw = Math.min(420, w * 0.7);
        const mh = 18;
        const mx = cx - mw / 2;
        const my = h * 0.69;

        ctx.fillStyle = 'rgba(10, 9, 14, 0.88)';
        ctx.beginPath();
        ctx.roundRect(mx - 4, my - 4, mw + 8, mh + 8, 10);
        ctx.fill();

        const barGrad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
        barGrad.addColorStop(0, '#475569');
        barGrad.addColorStop(0.45, '#dc2626');
        barGrad.addColorStop(0.75, '#f59e0b');
        barGrad.addColorStop(1, '#fef08a');
        ctx.fillStyle = barGrad;
        ctx.beginPath();
        ctx.roundRect(mx, my, (mw * heatRef.current) / 100, mh, 7);
        ctx.fill();

        const gStart = mx + (mw * goldenMinRef.current) / 100;
        const gWidth = (mw * (goldenMaxRef.current - goldenMinRef.current)) / 100;
        ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.fillRect(gStart, my - 2, gWidth, mh + 4);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.strokeRect(gStart, my - 2, gWidth, mh + 4);

        const nx = mx + (mw * heatRef.current) / 100;
        ctx.fillStyle = '#fff';
        ctx.fillRect(nx - 2, my - 5, 4, mh + 10);
      }

      const nextParticles: Particle[] = [];
      for (const p of particlesRef.current) {
        p.life += dt;
        if (p.life >= p.maxLife) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'spark') p.vy += 320 * dt;
        else if (p.kind === 'steam') {
          p.vx += (Math.random() - 0.5) * 35 * dt;
          p.size += dt * 22;
        }
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = p.kind === 'steam' ? alpha * 0.42 : alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        nextParticles.push(p);
      }
      ctx.globalAlpha = 1;
      particlesRef.current = nextParticles;

      const nextTexts: FloatingText[] = [];
      ctx.textAlign = 'center';
      ctx.font = 'bold 17px Georgia, serif';
      for (const ft of textsRef.current) {
        ft.life += dt;
        if (ft.life >= ft.maxLife) continue;
        ft.y -= dt * 44;
        ctx.globalAlpha = 1 - ft.life / ft.maxLife;
        ctx.fillStyle = '#000';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        nextTexts.push(ft);
      }
      ctx.globalAlpha = 1;
      textsRef.current = nextTexts;

      ctx.restore();

      // Keep RAF running ONLY while actively forging or transient particles/effects remain
      return (
        isActiveForge ||
        particlesRef.current.length > 0 ||
        textsRef.current.length > 0 ||
        shakeRef.current > 0.1 ||
        anvilBounceRef.current > 0.1
      );
    };

    const loop = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      if (lastDraw > 0 && now - lastDraw < MIN_FRAME_MS - 1.2) {
        raf = requestAnimationFrame(loop);
        return;
      }
      lastDraw = now;
      const keepRunning = drawFrame(now);
      if (keepRunning) {
        raf = requestAnimationFrame(loop);
      }
    };

    const wake = () => {
      if (document.hidden) return;
      syncSize();
      lastStep = performance.now();
      lastDraw = 0;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    wakeCanvasRef.current = wake;

    const canvas = canvasRef.current;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => wake()) : null;
    if (canvas && ro) ro.observe(canvas);

    const onVis = () => {
      if (!document.hidden) wake();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    document.addEventListener('visibilitychange', onVis);

    wake();
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      ro?.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    wakeCanvasRef.current();
  }, [phase]);

  const spawnSparks = (xNorm: number, count: number, color: string) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const w = rect?.width || 800;
    const h = rect?.height || 360;
    const barW = Math.min(380, w * 0.64);
    const sx = w * 0.5 - barW / 2 + barW * xNorm;
    const sy = h * 0.5;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI + Math.random() * Math.PI * 2;
      const spd = 85 + Math.random() * 260;
      particlesRef.current.push({
        x: sx,
        y: sy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.38,
        size: 1.8 + Math.random() * 2.6,
        color: i % 3 === 0 ? '#fef08a' : color,
        kind: 'spark',
      });
    }
  };

  const spawnSteam = () => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const w = rect?.width || 800;
    const h = rect?.height || 360;
    for (let i = 0; i < 42; i++) {
      particlesRef.current.push({
        x: w * 0.5 + (Math.random() - 0.5) * 240,
        y: h * 0.52 + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 45,
        vy: -40 - Math.random() * 95,
        life: 0,
        maxLife: 0.9 + Math.random() * 0.8,
        size: 12 + Math.random() * 16,
        color: '#e2e8f0',
        kind: 'steam',
      });
    }
  };

  const beginForge = useCallback(() => {
    audioEngine.unlock();
    if (phaseRef.current === 'heat' || phaseRef.current === 'hammer' || phaseRef.current === 'quench') {
      onToastRef.current('Proses tempa masih berlangsung!', 'amber');
      return;
    }
    const bp = bpRef.current;
    if (!tierStatus.unlocked) {
      onToastRef.current(tierStatus.reason, 'crimson');
      return;
    }
    // Cleanly stop Auto-Forge if user starts manual forge / clicks "Tempa Lagi"
    if (autoForgeRef.current) {
      setAutoForgeRef.current(false);
    }
    if (!canAffordMaterials(materialsRef.current, bp.materials)) {
      onToastRef.current('Material tidak cukup untuk menempa resep ini!', 'crimson');
      return;
    }
    if (!onStartForgeRef.current(bp)) {
      onToastRef.current('Gagal memulai tempa, coba lagi.', 'amber');
      return;
    }
    vibrate(15);
    setRevealedItem(null);
    heatRef.current = 12;
    lastHeatIntRef.current = 12;
    if (heatLabelRef.current) heatLabelRef.current.textContent = '12';
    heatingHeldRef.current = false;
    hammerHitsRef.current = 0;
    hammerQualitySumRef.current = 0;
    setHammerHits(0);
    hotspotsRef.current = [
      { xNorm: 0.24, yOffset: -2, hit: false },
      { xNorm: 0.52, yOffset: 3, hit: false },
      { xNorm: 0.78, yOffset: -1, hit: false },
    ];
    setPhase('heat');
    phaseRef.current = 'heat';
    wakeCanvasRef.current();
  }, [tierStatus.reason, tierStatus.unlocked]);

  const lockHeat = useCallback(() => {
    if (phaseRef.current !== 'heat') return;
    heatingHeldRef.current = false;
    vibrate(18);
    const v = heatRef.current;
    const gMin = goldenMinRef.current;
    const gMax = goldenMaxRef.current;
    let q = 48;
    let label = 'SUHU CUKUP';
    let color = '#cbd5e1';
    if (v >= gMin && v <= gMax) {
      q = 100;
      label = 'SUHU SEMPURNA!';
      color = '#fbbf24';
      audioEngine.playAnvilClang(2);
    } else if (v >= gMin - 12 && v <= gMax + 10) {
      q = 78;
      label = 'SUHU BAGUS';
      color = '#38bdf8';
      audioEngine.playAnvilClang(1);
    } else {
      audioEngine.playAnvilClang(0);
    }
    heatQualityRef.current = q;
    const rect = canvasRef.current?.getBoundingClientRect();
    textsRef.current.push({
      x: (rect?.width || 800) * 0.5,
      y: (rect?.height || 360) * 0.36,
      text: label,
      color,
      life: 0,
      maxLife: 1.0,
    });
    pulseRef.current = 0;
    setPhase('hammer');
    phaseRef.current = 'hammer';
  }, []);

  const performHammerHit = useCallback((clientX?: number, clientY?: number) => {
    if (phaseRef.current !== 'hammer') return;
    const idx = hammerHitsRef.current;
    const hs = hotspotsRef.current[idx];
    if (!hs) return;

    const osc = 0.5 + 0.5 * Math.sin(pulseRef.current);
    const ringR = 14 + osc * 28;
    const dist = Math.abs(ringR - 22);
    let score = 55;
    let quality: 0 | 1 | 2 = 0;
    let label = 'GOOD';
    let color = '#94a3b8';

    // Direct touch accuracy bonus when tapping right on the glowing hotspot
    let directTapBonus = 0;
    if (clientX !== undefined && clientY !== undefined && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const barW = Math.min(380, rect.width * 0.64);
      const hx = rect.left + rect.width * 0.5 - barW / 2 + barW * hs.xNorm;
      const hy = rect.top + rect.height * 0.5 + hs.yOffset;
      if (Math.hypot(clientX - hx, clientY - hy) < 42) {
        directTapBonus = 10;
      }
    }

    if (dist < 6 || directTapBonus > 0 && dist < 11) {
      score = 100;
      quality = 2;
      label = 'PERFECT!';
      color = '#fbbf24';
    } else if (dist < 14) {
      score = Math.min(95, 80 + directTapBonus);
      quality = 1;
      label = 'GREAT';
      color = '#38bdf8';
    }

    hs.hit = true;
    hammerQualitySumRef.current += score;
    hammerHitsRef.current = idx + 1;
    setHammerHits(idx + 1);
    shakeRef.current = quality === 2 ? 9 : 5;
    anvilBounceRef.current = 7;
    vibrate(quality === 2 ? 26 : 16);

    audioEngine.playAnvilClang(quality);
    spawnSparks(hs.xNorm, quality === 2 ? 32 : 18, quality === 2 ? '#fbbf24' : '#f97316');

    const rect = canvasRef.current?.getBoundingClientRect();
    const w = rect?.width || 800;
    const h = rect?.height || 360;
    const barW = Math.min(380, w * 0.64);
    textsRef.current.push({
      x: w * 0.5 - barW / 2 + barW * hs.xNorm,
      y: h * 0.36,
      text: label,
      color,
      life: 0,
      maxLife: 0.9,
    });

    if (idx + 1 >= 3) {
      window.setTimeout(() => {
        setPhase('quench');
        phaseRef.current = 'quench';
      }, 240);
    }
  }, []);

  const performQuench = useCallback(() => {
    if (phaseRef.current !== 'quench') return;
    audioEngine.playQuench();
    vibrate(30);
    spawnSteam();
    const avgHammer = hammerQualitySumRef.current / 3;
    const finalQuality = Math.min(
      100,
      heatQualityRef.current * 0.35 + avgHammer * 0.65 + (state.upgrades.anvil - 1) * 3,
    );
    const item = onCompleteForge(selectedBp, finalQuality);
    setRevealedItem(item);
    setPhase('reveal');
    phaseRef.current = 'reveal';
    audioEngine.playReveal(item.rarity);
  }, [onCompleteForge, selectedBp, state.upgrades.anvil]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (phaseRef.current === 'heat') {
        e.preventDefault();
        heatingHeldRef.current = true;
      } else if (phaseRef.current === 'hammer') {
        e.preventDefault();
        performHammerHit();
      } else if (phaseRef.current === 'quench') {
        e.preventDefault();
        performQuench();
      } else if (phaseRef.current === 'idle' && canCraft) {
        e.preventDefault();
        beginForge();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (phaseRef.current === 'heat' && heatingHeldRef.current) {
        e.preventDefault();
        lockHeat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [beginForge, canCraft, lockHeat, performHammerHit, performQuench]);

  useEffect(() => {
    if (!autoForge) {
      if (autoBarRef.current) autoBarRef.current.style.width = '0%';
      return;
    }
    if (!isMastered) {
      setAutoForgeRef.current(false);
      if (autoBarRef.current) autoBarRef.current.style.width = '0%';
      return;
    }
    if (!canAffordMaterials(materialsRef.current, bpRef.current.materials)) {
      setAutoForgeRef.current(false);
      if (autoBarRef.current) autoBarRef.current.style.width = '0%';
      onToastRef.current('Auto-Forge berhenti: material habis.', 'amber');
      return;
    }
    const tickMs = 150;
    let elapsed = 0;
    const timer = window.setInterval(() => {
      // Never collide with an active manual forge session
      if (phaseRef.current === 'heat' || phaseRef.current === 'hammer' || phaseRef.current === 'quench') {
        return;
      }
      const vipBonus = services.billing.getVipInfo(vipPointsRef.current).forgeSpeedBonusPct;
      const baseMs = Math.max(1600, 3800 - (upgradesRef.current.apprentice - 1) * 480);
      const intervalMs = Math.max(1100, Math.round(baseMs * (1 - vipBonus / 100)));
      elapsed += tickMs;
      // Direct DOM progress width — ZERO React re-renders during Auto-Forge countdown!
      if (autoBarRef.current) {
        autoBarRef.current.style.width = `${Math.min(100, (elapsed / intervalMs) * 100)}%`;
      }
      if (elapsed >= intervalMs) {
        elapsed = 0;
        const bp = bpRef.current;
        if (!canAffordMaterials(materialsRef.current, bp.materials) || !onStartForgeRef.current(bp)) {
          setAutoForgeRef.current(false);
          onToastRef.current('Auto-Forge berhenti: material habis.', 'amber');
          return;
        }
        const autoQ = Math.min(
          96,
          68 + upgradesRef.current.apprentice * 4 + upgradesRef.current.anvil * 2 + Math.random() * 12,
        );
        const item = onCompleteForgeRef.current(bp, autoQ);
        setRevealedItem(item);
        audioEngine.playAnvilClang(1);
        onToastRef.current(
          `Auto-Forge: ${item.name} (${RARITY_META[item.rarity].label})`,
          item.rarity === 'mythic' || item.rarity === 'legendary' ? 'amber' : 'jade',
        );
      }
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [autoForge, isMastered]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase === 'heat') {
      heatingHeldRef.current = true;
    } else if (phase === 'hammer') {
      performHammerHit(e.clientX, e.clientY);
    } else if (phase === 'quench') {
      quenchStartYRef.current = e.clientY;
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase === 'heat' && heatingHeldRef.current) {
      lockHeat();
    } else if (phase === 'quench') {
      const startY = quenchStartYRef.current;
      quenchStartYRef.current = null;
      if (startY === null || e.clientY - startY >= -10) {
        performQuench();
      }
    }
  };

  return (
    <div className="grid h-full grid-cols-1 gap-2.5 md:grid-cols-[235px_1fr] lg:grid-cols-[305px_1fr] min-h-0">
      {/* Left: Blueprint Selector */}
      <aside className="obsidian-glass flex flex-col rounded-2xl border border-amber-500/20 p-2.5 min-h-0 overflow-hidden">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="font-display text-xs lg:text-sm font-bold tracking-wide text-amber-300">Cetak Biru</h2>
          <span className="text-[9px] text-zinc-400">3× → Auto</span>
        </div>

        <div className="mb-2 grid grid-cols-3 gap-1">
          {SETS.map((s) => {
            const st = isTierUnlocked(state, s.tier);
            const shortName: Record<SetId, string> = {
              ironwolf: 'Iron',
              jadesovereign: 'Jade',
              crimsonasura: 'Asura',
              celestialdragon: 'Dragon',
              voidphantom: 'Phantom',
              primordial: 'Sovereign',
            };
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSelectedSet(s.id);
                  const first = BLUEPRINTS.find((b) => b.setId === s.id);
                  if (first) setSelectedBpId(first.id);
                  setAutoForge(false);
                }}
                className={`relative rounded-lg border px-1 py-1 text-[9px] font-semibold transition-all ${
                  selectedSet === s.id
                    ? 'border-amber-400/85 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700/60 bg-zinc-900/50 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <div className="truncate flex items-center justify-center gap-0.5">
                  {!st.unlocked && <Lock className="h-2.5 w-2.5 text-rose-400 shrink-0" />}
                  <span className="truncate">{shortName[s.id]}</span>
                </div>
                <div className="text-[8px] opacity-75">T{s.tier}</div>
              </button>
            );
          })}
        </div>

        {!tierStatus.unlocked && (
          <div className="mb-1.5 rounded-lg border border-rose-500/40 bg-rose-950/35 px-2 py-1 text-[10px] text-rose-200">
            <Lock className="inline h-3 w-3 mr-1" />
            {tierStatus.reason}
          </div>
        )}

        {/* Compact 6-Weapon Class & Gear Sub-Filter */}
        <div className="mb-1.5 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setBpFilter('all')}
            className={`rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold transition-colors ${
              bpFilter === 'all'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Semua
          </button>
          <button
            type="button"
            onClick={() => setBpFilter('armor')}
            className={`rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold transition-colors ${
              bpFilter === 'armor'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Zirah/Aks
          </button>
          {WEAPON_CLASS_ORDER.map((wc) => {
            const meta = WEAPON_CLASS_META[wc];
            const active = bpFilter === wc;
            return (
              <button
                key={wc}
                type="button"
                title={`${meta.name} (${meta.roleLabel} · ${meta.primaryStatsLabel})`}
                onClick={() => {
                  setBpFilter(wc);
                  const match = BLUEPRINTS.find(
                    (b) => b.setId === selectedSet && b.slot === 'weapon' && getWeaponClassForBlueprint(b) === wc,
                  );
                  if (match) setSelectedBpId(match.id);
                }}
                className={`rounded-md border px-1.5 py-0.5 text-[8.5px] font-bold transition-colors ${
                  active
                    ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                    : 'border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200'
                }`}
                style={active ? { borderColor: meta.color, color: meta.color } : undefined}
              >
                {meta.shortName}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto pr-1 min-h-0">
          {filteredBps.map((bp) => {
            const m = state.mastery[bp.id] ?? 0;
            const mastered = m >= bp.masteryRequired;
            const afford = canAffordMaterials(state.materials, bp.materials);
            const active = bp.id === selectedBp.id;
            const wc = bp.slot === 'weapon' ? getWeaponClassForBlueprint(bp) : undefined;
            const wcMeta = wc ? WEAPON_CLASS_META[wc] : null;
            return (
              <button
                key={bp.id}
                type="button"
                disabled={phase !== 'idle' && phase !== 'reveal'}
                onClick={() => {
                  setSelectedBpId(bp.id);
                  setAutoForge(false);
                }}
                className={`flex w-full items-center gap-2 rounded-xl border p-1.5 text-left transition-all ${
                  active
                    ? 'border-amber-400/80 bg-amber-950/35'
                    : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-600'
                } ${!afford || !tierStatus.unlocked ? 'opacity-65' : ''}`}
              >
                <div className="relative h-9 w-9 lg:h-10 lg:w-10 shrink-0 rounded-lg bg-black/50 p-0.5 border border-zinc-800">
                  <ItemIcon icon={bp.icon} tint={bp.tint} alt={bp.name} className="h-full w-full" />
                  {bp.tint === 'jade' && (
                    <span className="absolute -bottom-0.5 -right-0.5 rounded bg-emerald-950 px-1 text-[7px] font-bold text-emerald-300 border border-emerald-400/50">
                      II
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[11px] font-semibold text-[#f2ece1]">{bp.name}</span>
                    {mastered ? (
                      <span className="shrink-0 rounded bg-emerald-900/70 px-1 py-0.2 text-[8px] font-bold text-emerald-300">
                        <CheckCircle2 className="inline h-2.5 w-2.5" />
                      </span>
                    ) : (
                      <span className="shrink-0 text-[9px] text-amber-300/80">{m}/{bp.masteryRequired}</span>
                    )}
                  </div>
                  {wcMeta && (
                    <div className="mt-0.5 flex items-center gap-1">
                      <span
                        className="rounded border px-1 py-0.2 text-[8px] font-bold"
                        style={{ borderColor: `${wcMeta.color}66`, color: wcMeta.color, backgroundColor: `${wcMeta.color}18` }}
                      >
                        {wcMeta.roleLabel}
                      </span>
                      <span className="truncate text-[8px] text-zinc-400">{wcMeta.primaryStatsLabel}</span>
                    </div>
                  )}
                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                    {(Object.entries(bp.materials) as [MaterialId, number][]).map(([mid, qty]) => {
                      const mat = MATERIAL_MAP[mid];
                      const have = state.materials[mid] ?? 0;
                      const ok = have >= qty;
                      return (
                        <span
                          key={mid}
                          className={`inline-flex items-center gap-0.5 rounded bg-black/55 px-1 py-0.2 text-[9px] font-bold border ${
                            ok
                              ? 'border-emerald-500/35 text-emerald-300'
                              : 'border-rose-500/50 text-rose-400'
                          }`}
                        >
                          <img src={mat.icon} alt={mat.shortName} className="h-3 w-3 object-contain" />
                          {have}/{qty}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Tempa Massal Instan (hingga 1.000x) + Auto-Forge */}
        <div className="mt-1.5 space-y-1.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2">
          <div className="flex items-center justify-between gap-1 text-[9px] font-bold text-amber-200">
            <span>Tempa Massal Instan</span>
            <span className="text-zinc-400">
              {isMastered ? `Maks: ${maxBatch.toLocaleString('id-ID')}×` : `Mastery ${currentMastery}/3`}
            </span>
          </div>
          {isMastered && tierStatus.unlocked ? (
            <QuantityActionControl
              compact
              presetMode="fixed"
              maxQty={maxBatch}
              maxCap={MAX_BATCH_FORGE}
              disabled={phase !== 'idle' && phase !== 'reveal'}
              ariaLabelPrefix="Jumlah Tempa Massal"
              variant="gold"
              onExecute={(qty) => {
                const summary = onBatchForge(selectedBp, qty);
                if (!summary) return false;
                setBatchSummary(summary);
                return true;
              }}
              formatActionLabel={(qty, isOver) =>
                isOver
                  ? `Bahan Kurang (Maks ${maxBatch.toLocaleString('id-ID')})`
                  : `Tempa Massal ×${qty.toLocaleString('id-ID')}`
              }
            />
          ) : (
            <div className="rounded-lg border border-zinc-800 bg-black/40 px-2 py-1.5 text-center text-[9px] text-zinc-400">
              {!tierStatus.unlocked
                ? 'Buka Tier resep ini untuk Tempa Massal.'
                : `Tempa ${Math.max(1, selectedBp.masteryRequired - currentMastery)}× lagi untuk buka Tempa Massal (hingga 1.000×).`}
            </div>
          )}
          <div className="flex items-center justify-between gap-1.5 pt-0.5 border-t border-emerald-500/15">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
              <Bot className="h-3.5 w-3.5" />
              Auto-Forge
            </div>
            <button
              type="button"
              disabled={!isMastered || (!canCraft && !autoForge) || (phase !== 'idle' && phase !== 'reveal')}
              onClick={() => setAutoForge((v) => !v)}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[10px] font-bold transition-all ${
                autoForge
                  ? 'bg-rose-600 text-white'
                  : isMastered && canCraft
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-800 text-zinc-500'
              }`}
            >
              {autoForge ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {autoForge ? 'Stop' : isMastered ? 'Aktif' : `${currentMastery}/3`}
            </button>
          </div>
          {autoForge && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/50">
              <div
                ref={autoBarRef}
                className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-[width] duration-150"
                style={{ width: '0%' }}
              />
            </div>
          )}
        </div>
      </aside>

      {/* Right: Interactive 2D Canvas Stage */}
      <section className="relative flex flex-col overflow-hidden rounded-2xl border border-amber-500/30 bg-[#0c0b10] min-h-[220px]">
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={() => {
            if (phase === 'heat' && heatingHeldRef.current) lockHeat();
          }}
          className={`h-full w-full flex-1 ${phase === 'hammer' || phase === 'quench' ? 'cursor-crosshair' : 'cursor-pointer'}`}
        />

        {/* Top floating blueprint badge with milik/butuh & Beli/Cari Bahan */}
        <div className="absolute left-2.5 top-2.5 flex flex-col gap-1.5 rounded-xl border border-amber-400/30 bg-[#0d0b12]/90 px-2.5 py-1.5 max-w-[92%] sm:max-w-[65%]">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 lg:h-10 lg:w-10 shrink-0">
              <ItemIcon icon={selectedBp.icon} tint={selectedBp.tint} alt={selectedBp.name} className="h-full w-full" />
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-xs lg:text-sm font-bold text-amber-200 leading-tight">{selectedBp.name}</div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-300">
                <span style={{ color: SET_MAP[selectedBp.setId].color }}>{SET_MAP[selectedBp.setId].name}</span>
                <span>·</span>
                <span>{SLOT_LABELS[selectedBp.slot]}</span>
                {selectedBp.slot === 'weapon' && (() => {
                  const wc = getWeaponClassForBlueprint(selectedBp);
                  const wm = wc ? WEAPON_CLASS_META[wc] : null;
                  return wm ? (
                    <span
                      className="rounded border px-1 py-0.2 text-[8.5px] font-bold"
                      style={{ borderColor: `${wm.color}66`, color: wm.color, backgroundColor: `${wm.color}18` }}
                    >
                      {wm.roleLabel}
                    </span>
                  ) : null;
                })()}
                <span>·</span>
                <span className="text-amber-300">{Math.min(currentMastery, 3)}/3</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.entries(selectedBp.materials) as [MaterialId, number][]).map(([mid, qty]) => {
              const mat = MATERIAL_MAP[mid];
              const have = state.materials[mid] ?? 0;
              const ok = have >= qty;
              return (
                <span
                  key={mid}
                  title={`${mat.name}: punya ${have}, butuh ${qty}`}
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                    ok
                      ? 'border-emerald-500/40 bg-emerald-950/45 text-emerald-300'
                      : 'border-rose-500/60 bg-rose-950/55 text-rose-300'
                  }`}
                >
                  <img src={mat.icon} alt={mat.shortName} className="h-3.5 w-3.5 object-contain" />
                  <span>{have}/{qty}</span>
                </span>
              );
            })}
            {missingInfo && (
              <button
                type="button"
                onClick={() => onFindMaterials(missingInfo.src.targetTab, missingInfo.mat.name)}
                className="inline-flex min-h-[24px] items-center gap-1 rounded-md border border-amber-400/70 bg-amber-950/70 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-800/80"
              >
                <ShoppingBag className="h-3 w-3" />
                Beli / Cari Bahan
              </button>
            )}
          </div>
        </div>

        {/* Phase indicator */}
        <div className="pointer-events-none absolute right-2.5 top-2.5 hidden items-center gap-1 rounded-xl border border-zinc-700/70 bg-[#0d0b12]/88 px-2.5 py-1 text-[10px] sm:flex">
          <span className={phase === 'heat' ? 'font-bold text-amber-300' : 'text-zinc-500'}>1. Heat</span>
          <span className="text-zinc-600">→</span>
          <span className={phase === 'hammer' ? 'font-bold text-orange-300' : 'text-zinc-500'}>
            2. Hammer ({hammerHits}/3)
          </span>
          <span className="text-zinc-600">→</span>
          <span className={phase === 'quench' ? 'font-bold text-sky-300' : 'text-zinc-500'}>3. Quench</span>
        </div>

        {/* Reveal Overlay */}
        {phase === 'reveal' && revealedItem && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-3">
            <div
              className={`obsidian-glass w-full max-w-xs lg:max-w-sm rounded-2xl border-2 p-4 text-center shadow-2xl ${RARITY_META[revealedItem.rarity].border}`}
              style={{ boxShadow: `0 0 42px ${RARITY_META[revealedItem.rarity].color}40` }}
            >
              <div
                className="mx-auto inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[11px] font-bold uppercase tracking-widest"
                style={{
                  color: RARITY_META[revealedItem.rarity].color,
                  backgroundColor: 'rgba(0,0,0,0.6)',
                  border: `1px solid ${RARITY_META[revealedItem.rarity].color}80`,
                }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {RARITY_META[revealedItem.rarity].label}
              </div>

              <div className="relative mx-auto my-2 h-20 w-20 lg:h-24 lg:w-24">
                <ItemIcon
                  icon={revealedItem.icon}
                  tint={revealedItem.tint}
                  alt={revealedItem.name}
                  className="h-full w-full drop-shadow-[0_0_20px_rgba(251,191,36,0.35)]"
                />
              </div>

              <h3 className="font-display text-base font-bold text-[#f2ece1]">{revealedItem.name}</h3>
              <p className="text-[11px] text-zinc-400">
                Kualitas: <span className="font-bold text-amber-300">{revealedItem.qualityScore}%</span> ·{' '}
                <span className="font-bold text-amber-300">{revealedItem.baseValue}g</span>
              </p>

              <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-black/45 p-2 text-[11px]">
                {Object.entries(revealedItem.baseStats).map(([k, v]) => (
                  <div key={k} className="flex justify-between px-1">
                    <span className="uppercase text-zinc-400">{k}</span>
                    <span className="font-bold text-zinc-100">+{v}</span>
                  </div>
                ))}
                {revealedItem.subStats.map((s) => (
                  <div key={s.key} className="flex justify-between px-1 text-emerald-300">
                    <span>{s.label}</span>
                    <span className="font-bold">+{s.value}{s.suffix}</span>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPhase('idle');
                    phaseRef.current = 'idle';
                    setRevealedItem(null);
                  }}
                  className="min-h-[44px] flex-1 rounded-xl border border-zinc-600 bg-zinc-800/80 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={!canCraft}
                  onClick={beginForge}
                  className={`min-h-[44px] flex-1 rounded-xl text-xs font-bold ${
                    canCraft
                      ? 'bg-gradient-to-r from-amber-600 to-orange-500 text-black hover:brightness-110'
                      : 'bg-zinc-800 text-zinc-500'
                  }`}
                >
                  Tempa Lagi
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Primary Touch-First Action Control (min 44px height) */}
        <div className="absolute bottom-3 left-1/2 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 justify-center">
          {phase === 'idle' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canCraft || autoForge}
                onClick={beginForge}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl px-6 font-display text-xs lg:text-sm font-bold shadow-xl transition-all ${
                  canCraft && !autoForge
                    ? 'bg-gradient-to-r from-amber-600 via-orange-500 to-amber-500 text-black hover:brightness-110 ring-2 ring-amber-300/60'
                    : 'bg-zinc-800/90 text-zinc-400 border border-zinc-700'
                }`}
              >
                <Flame className="h-4 w-4" />
                {autoForge
                  ? 'Auto-Forge Aktif...'
                  : !tierStatus.unlocked
                    ? 'Resep Terkunci'
                    : canCraft
                      ? 'Mulai Tempa'
                      : 'Material Kurang'}
              </button>
              {!canCraft && tierStatus.unlocked && missingInfo && (
                <button
                  type="button"
                  onClick={() => onFindMaterials(missingInfo.src.targetTab, missingInfo.mat.name)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-amber-400/70 bg-amber-950/85 px-4 text-xs font-bold text-amber-200 hover:bg-amber-900"
                >
                  <ShoppingBag className="h-4 w-4" />
                  Beli / Cari
                </button>
              )}
            </div>
          )}

          {phase === 'heat' && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                heatingHeldRef.current = true;
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                lockHeat();
              }}
              onPointerCancel={lockHeat}
              onPointerLeave={() => {
                if (heatingHeldRef.current) lockHeat();
              }}
              className="inline-flex min-h-[46px] select-none items-center justify-center gap-2 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-red-700 via-orange-600 to-amber-500 px-5 font-display text-xs lg:text-sm font-bold text-white shadow-[0_0_25px_rgba(245,158,11,0.5)] active:scale-95"
            >
              <Flame className="h-4 w-4 shrink-0" />
              <span>
                Tahan (<span ref={heatLabelRef}>{Math.round(heatRef.current)}</span>%) → Zona Emas {goldenMin}–{goldenMax}%
              </span>
            </button>
          )}

          {phase === 'hammer' && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                performHammerHit();
              }}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border-2 border-orange-300 bg-gradient-to-r from-amber-600 to-orange-500 px-6 font-display text-xs lg:text-sm font-bold text-black shadow-[0_0_25px_rgba(249,115,22,0.5)] active:scale-95"
            >
              <Hammer className="h-4 w-4 shrink-0" />
              Pukul Bilah ({hammerHits}/3) · Ketuk Titik Pijar
            </button>
          )}

          {phase === 'quench' && (
            <button
              type="button"
              onClick={performQuench}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border-2 border-sky-300 bg-gradient-to-r from-sky-600 to-cyan-500 px-6 font-display text-xs lg:text-sm font-bold text-black shadow-[0_0_25px_rgba(56,189,248,0.55)] active:scale-95"
            >
              <Droplets className="h-4 w-4 shrink-0" />
              Celup ke Air (Quench!)
            </button>
          )}
        </div>
      </section>

      {/* Modal Ringkasan Tempa Massal */}
      {batchSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4">
          <div className="obsidian-glass murim-ornate w-full max-w-lg rounded-2xl border border-amber-400/60 p-4 shadow-2xl space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-amber-200">
                  Ringkasan Tempa Massal ({batchSummary.count.toLocaleString('id-ID')}×)
                </h3>
                <p className="text-[11px] text-zinc-400">
                  {batchSummary.blueprintName} ·{' '}
                  <span className="font-semibold text-emerald-300">
                    Masuk Tas: {(batchSummary.keptCount ?? (batchSummary.count - batchSummary.salvagedCount)).toLocaleString('id-ID')} item
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchSummary(null)}
                className="btn-murim-obsidian flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5 text-center">
              {(['mythic', 'legendary', 'epic', 'rare', 'common'] as const).map((r) => (
                <div key={r} className={`rounded-xl border p-2 ${RARITY_META[r].bg} ${RARITY_META[r].border}`}>
                  <div className="text-[8px] font-bold uppercase" style={{ color: RARITY_META[r].color }}>
                    {RARITY_META[r].label}
                  </div>
                  <div className="font-display text-lg font-black text-[#f2ece1]">{batchSummary.byRarity[r]}</div>
                </div>
              ))}
            </div>

            {batchSummary.salvagedCount > 0 && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/25 px-3 py-2 text-[11px] text-rose-100">
                <strong>Auto-Salvage (≤ {(batchSummary.salvageMaxRarity ?? 'rare').toUpperCase()}):</strong>{' '}
                {batchSummary.salvagedCount.toLocaleString('id-ID')} item langsung dilebur menjadi{' '}
                {(Object.entries(batchSummary.salvagedMats) as [MaterialId, number][])
                  .map(([k, v]) => `+${v.toLocaleString('id-ID')} ${MATERIAL_MAP[k].shortName}`)
                  .join(' · ')}
              </div>
            )}

            {batchSummary.highlights.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-amber-300">
                  Hasil Mythic / Legendary ({batchSummary.highlights.length})
                </div>
                <div className="grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
                  {batchSummary.highlights.map((it) => (
                    <div
                      key={it.id}
                      className={`flex items-center gap-2 rounded-xl border p-1.5 ${RARITY_META[it.rarity].bg} ${RARITY_META[it.rarity].border}`}
                    >
                      <ItemIcon icon={it.icon} tint={it.tint} alt={it.name} className="h-8 w-8 shrink-0" />
                      <div className="min-w-0 leading-tight">
                        <div className="text-[9px] font-bold uppercase" style={{ color: RARITY_META[it.rarity].color }}>
                          {RARITY_META[it.rarity].label}
                        </div>
                        <div className="truncate text-[10px] text-zinc-100">Q{it.qualityScore}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setBatchSummary(null)}
              className="btn-murim-gold min-h-[40px] w-full rounded-xl text-xs font-bold"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
