# Murim Forge — Agent Development Rules

## Wajib Untuk Setiap AI Agent di Masa Depan
1. **SELALU baca `ARCHITECTURE.md` terlebih dahulu sebelum mencari file.**
2. **Untuk tugas update/bugfix pada 1 fitur, HANYA baca dan edit file di dalam folder `src/features/<fitur>/` terkait + file tipe/store yang benar-benar diperlukan. DILARANG memindai atau membaca seluruh codebase.**
3. **Setiap kali menambah file/folder baru, perbarui 1 baris di `ARCHITECTURE.md`.**

## Aturan Proyek & Isolasi
- Bekerja HANYA di dalam `F:\MyProject\murim-forge`.
- PERTAHANKAN seluruh aset media di `public/assets/` (`bg/`, `portraits/`, `icons/`, `audio/bgm_forge.mp3`).
- Jangan merusak kompatibilitas save pemain (`src/core/saveMigration.ts`, `schemaVersion: 3`). Setiap penambahan field baru di `GameState` wajib diberi default aman lewat deep-merge di `migrateSaveData()`.
- Selalu jalankan `npm run build` (`tsc --noEmit && vite build`) setelah selesai mengedit untuk memastikan 0 error TypeScript dan bundling.
- Pertahankan dukungan landscape touch-first (`100dvh`, `env(safe-area-inset-*)`, tombol aksi utama `≥44px`, tanpa overflow di `844×390`).
