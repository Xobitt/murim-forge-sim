import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  RotateCcw,
  Save,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { getLowPowerMode, setLowPowerMode } from '../../core/platformHooks';
import { services } from '../../services';
import type { GameState, SaveImportPreview } from '../../core/types';

interface Props {
  state: GameState;
  lastSavedAt: number;
  onManualSave: () => void;
  onImportState: (next: GameState) => void;
  onResetState: () => void;
  onAudioChange: (patch: Partial<GameState['audio']>) => void;
  onToast: (msg: string, tone?: 'amber' | 'jade' | 'crimson') => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<Props> = ({
  state,
  lastSavedAt,
  onManualSave,
  onImportState,
  onResetState,
  onAudioChange,
  onToast,
  onClose,
}) => {
  const [importText, setImportText] = useState('');
  const [preview, setPreview] = useState<{ state: GameState; info: SaveImportPreview } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [resetStep, setResetStep] = useState<0 | 1>(0);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleExportJson = () => {
    const json = services.save.exportJson(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'murim-forge-save.json';
    a.click();
    URL.revokeObjectURL(url);
    onToast('File murim-forge-save.json berhasil diunduh!', 'jade');
  };

  const handleCopyCode = async () => {
    const code = services.save.exportCode(state);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      onToast('Kode Save (MF2) disalin ke clipboard!', 'jade');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setImportText(code);
      onToast('Kode Save ditampilkan di kotak teks (salin manual).', 'amber');
    }
  };

  const handleValidate = (raw: string) => {
    setImportError(null);
    const res = services.save.parseImport(raw);
    if (!res.ok) {
      setPreview(null);
      setImportError(res.error);
      return;
    }
    setPreview({ state: res.state, info: res.preview });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setImportText(content);
      handleValidate(content);
    };
    reader.readAsText(file);
  };

  const [lowPower, setLowPower] = useState<boolean>(() => getLowPowerMode());
  const timeStr = new Date(lastSavedAt).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="obsidian-glass flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-amber-500/40 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-amber-500/25 px-4 py-3">
          <div>
            <h2 className="font-display text-base font-bold text-amber-200">Pengaturan & Save Anti-Reset</h2>
            <p className="text-[10px] text-emerald-300 inline-flex items-center gap-1">
              <ShieldCheck className="h-3 w-3" />
              Schema v{state.schemaVersion} · Mode: {services.mode.toUpperCase()} · Tersimpan: {timeStr}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 min-h-0">
          {/* Audio section */}
          <div className="rounded-xl border border-zinc-800 bg-black/45 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-200">Audio (BGM & SFX Logam)</span>
              <button
                type="button"
                onClick={() => onAudioChange({ muted: !state.audio.muted })}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-200"
              >
                {state.audio.muted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-400" />}
                {state.audio.muted ? 'Muted' : 'Aktif'}
              </button>
            </div>
            <label className="flex items-center gap-3 text-xs text-zinc-300">
              <span className="w-12">BGM</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.audio.bgmVolume}
                onChange={(e) => onAudioChange({ bgmVolume: parseFloat(e.target.value) })}
                className="flex-1 accent-amber-400"
              />
              <span className="w-8 text-right">{Math.round(state.audio.bgmVolume * 100)}%</span>
            </label>
            <label className="flex items-center gap-3 text-xs text-zinc-300">
              <span className="w-12">SFX</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.audio.sfxVolume}
                onChange={(e) => onAudioChange({ sfxVolume: parseFloat(e.target.value) })}
                className="flex-1 accent-amber-400"
              />
              <span className="w-8 text-right">{Math.round(state.audio.sfxVolume * 100)}%</span>
            </label>
          </div>

          {/* Power-Saver / Reduced Effects Mode (localStorage only, schemaVersion untouched) */}
          <div className="rounded-xl border border-emerald-500/30 bg-black/45 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-200">
                  <Zap className="h-3.5 w-3.5 text-emerald-400" />
                  Mode Hemat Daya / Kurangi Efek
                </div>
                <p className="mt-0.5 text-[10px] text-zinc-400">
                  Matikan partikel latar, rotasi rune, dan animasi pita dunia untuk suhu GPU lebih dingin &amp; baterai lebih awet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !lowPower;
                  setLowPower(next);
                  setLowPowerMode(next);
                  onToast(next ? 'Mode Hemat Daya aktif.' : 'Mode Visual Standar aktif.', 'jade');
                }}
                className={`inline-flex min-h-[34px] shrink-0 items-center rounded-lg border px-3 text-xs font-bold transition-colors ${
                  lowPower
                    ? 'border-emerald-400 bg-emerald-600 text-black'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500'
                }`}
              >
                {lowPower ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
          </div>

          {/* Save & Export buttons */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onManualSave}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-black hover:bg-emerald-500"
            >
              <Save className="h-3.5 w-3.5" />
              Simpan
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-950/40 text-xs font-bold text-amber-200 hover:bg-amber-900/50"
            >
              <Download className="h-3.5 w-3.5" />
              Export .json
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-sky-500/50 bg-sky-950/40 text-xs font-bold text-sky-200 hover:bg-sky-900/50"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Disalin!' : 'Salin Kode'}
            </button>
          </div>

          {/* Import Save */}
          <div className="rounded-xl border border-zinc-800 bg-black/45 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-200">Import Save (File .json / Kode MF2)</span>
              <input ref={fileRef} type="file" accept=".json,application/json,text/plain" onChange={handleFileUpload} className="hidden" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800"
              >
                <Upload className="h-3 w-3" />
                Pilih File
              </button>
            </div>
            <textarea
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setPreview(null);
                setImportError(null);
              }}
              placeholder="Tempel Kode Save (MF2:...) atau isi JSON di sini..."
              rows={3}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-[11px] text-zinc-200 font-mono outline-none focus:border-amber-400"
            />
            {importError && <div className="text-[11px] text-rose-400 font-semibold">{importError}</div>}
            <button
              type="button"
              disabled={!importText.trim()}
              onClick={() => handleValidate(importText)}
              className="w-full min-h-[38px] rounded-lg border border-amber-500/40 bg-amber-950/35 text-xs font-bold text-amber-200 hover:bg-amber-900/50 disabled:opacity-50"
            >
              Validasi & Pratinjau Save
            </button>

            {preview && (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/25 p-3 space-y-2">
                <div className="text-xs font-bold text-emerald-300">
                  Pratinjau Save ({preview.info.checksumValid ? 'Checksum Valid ✓' : 'Peringatan Checksum!'})
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px] text-zinc-200">
                  <span>Bengkel: <strong>{preview.info.workshopName}</strong></span>
                  <span>Schema: <strong>v{preview.info.schemaVersion}</strong></span>
                  <span>Hari: <strong>{preview.info.day}</strong></span>
                  <span>Gold: <strong className="text-amber-300">{preview.info.gold.toLocaleString('id-ID')}g</strong></span>
                  <span>Item: <strong>{preview.info.itemCount}</strong></span>
                  <span>Menara Abyss: <strong>Lt.{preview.info.highestFloor}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onImportState(preview.state);
                    setPreview(null);
                    setImportText('');
                    onClose();
                  }}
                  className="w-full min-h-[40px] rounded-lg bg-emerald-500 text-xs font-bold text-black hover:bg-emerald-400"
                >
                  Terapkan & Pulihkan Save Ini
                </button>
              </div>
            )}
          </div>

          {/* 2-Step Reset */}
          <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] text-rose-200">
                {resetStep === 0 ? 'Reset seluruh progres lokal ke awal.' : 'Yakin hapus semua progres? Tindakan ini permanen!'}
              </div>
              {resetStep === 0 ? (
                <button
                  type="button"
                  onClick={() => setResetStep(1)}
                  className="min-h-[36px] shrink-0 rounded-lg border border-rose-500/50 bg-rose-950/60 px-3 text-[11px] font-bold text-rose-200 hover:bg-rose-900"
                >
                  Reset Data
                </button>
              ) : (
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setResetStep(0)}
                    className="min-h-[36px] rounded-lg bg-zinc-800 px-2.5 text-[11px] text-zinc-200"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetState();
                      setResetStep(0);
                      onClose();
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-rose-600 px-3 text-[11px] font-bold text-white hover:bg-rose-500"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Konfirmasi Reset
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
