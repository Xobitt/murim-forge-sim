# Murim Forge — Agent Development Rules

## Wajib Untuk Setiap AI Agent di Masa Depan
1. **SELALU baca `ARCHITECTURE.md` terlebih dahulu sebelum mencari file.**
2. **Untuk tugas update/bugfix pada 1 fitur, HANYA baca dan edit file di dalam folder `src/features/<fitur>/` terkait + modul domain `src/core/engine/<domain>.ts` / `src/core/actions/<hook>.ts` yang benar-benar diperlukan. DILARANG memindai atau membaca seluruh codebase.**
3. **Setiap kali menambah file/folder baru, perbarui 1 baris di `ARCHITECTURE.md`.**
4. **Kemurnian Engine & Thin Actions:** `src/core/engine/*` WAJIB 100% murni tanpa import React/DOM/browser/`services/local`. `src/core/actions/*` WAJIB menjadi lapisan penghubung tipis (*thin glue*): rumus gameplay/biaya/tabel hadiah masuk ke `src/core/engine/*`, dan akses service WAJIB lewat `services.*` (terjaga oleh `tests/enginePurity.test.ts`).

## Aturan Proyek & Isolasi
- Bekerja HANYA di dalam `F:\MyProject\murim-forge`.
- PERTAHANKAN seluruh aset media di `public/assets/` (`bg/`, `portraits/`, `icons/`, `audio/bgm_forge.mp3` — format `.webp` untuk gambar).
- Jangan merusak kompatibilitas save pemain (`src/core/saveMigration.ts`, `schemaVersion: 17`). Setiap penambahan field baru di `GameState` wajib diberi default aman lewat deep-merge di `migrateSaveData()`. Pertahankan arsitektur Fixed-vs-Adaptive v3.5.12a: 18+ Hero data-driven di `heroes.json` (`damageType`, `faction`, `specialtyTag`, `targetStyle`, `passiveAwk`, `modelKey`, `defaultSkinId`), 1 Regu Utama × 6 Slot Bebas + 3 Preset (`squads.ts` w/ Sinergi Role & 3 Faksi Murim, `SquadSnapshotV1`), 6 Kelas Senjata adaptif jalur Fisik/Qi, 5 slot non-senjata sebagai **Equipment Universal** + Reforge universal `ATK%/DEF%` (dilarang menambah sub-stat `pAtkPct/mAtkPct/pDefPct/mDefPct`), 6 Batu Roh bebas atribut induk mati (`strPct/agiPct/intPct/vitPct/spiPct`), & gunakan `grantRewardsPure()` (`economy.ts`) untuk seluruh hadiah fitur baru.
- **Menambah Hero Baru (Plug-and-Play):** Cukup tambahkan entri di `src/data/heroes.json` (`damageType`, `faction`, `passiveAwk`, `specialtyTag`, `targetStyle`, `portrait`), entri 4 jurus S1–S4 di `src/data/skills.json`, dan file `.webp` di `public/assets/heroes/` — tanpa hardcode di `combat.ts`.
- **WAJIB jalankan `npm test` (Vitest), `npx tsc --noEmit`, dan `npm run build` setelah setiap perubahan fitur/refactor** untuk memastikan seluruh regression test lulus, 0 error TypeScript, dan bundle JS awal tetap ringan (< 300 kB).
- Pertahankan dukungan landscape touch-first (`100dvh`, `env(safe-area-inset-*)`, tombol aksi utama `≥44px`, tanpa overflow di `844×390`).
