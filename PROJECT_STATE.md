# ETERNAL SLAYER — PROJECT_STATE.md

- **Versi Proyek:** Phase 1 — Tahap 1 (Prototype Vertikal Lokal, Revisi Review PM v2)
- **Tanggal Pembaruan:** 2026-12-24 (WIB)
- **Skema Save (`SCHEMA_VERSION`):** `1` (IndexedDB `eternal_slayer_db`, store `save_state`, key `primary_save`)
- **Status Gate:** Review & Koreksi Phase 1 Tahap 1 selesai di level kode/statis; menunggu review PM & pengujian PO di browser sebelum fitur baru dibuka.
- **Target Biaya Operasional:** Rp0 (HTML/CSS/Native ES Modules tanpa bundler; siap Cloudflare Pages Free).
- **Status Pengujian Runtime Browser:** `BELUM DIUJI` (sandbox tidak memiliki browser maupun Node.js).

## Struktur File (12 File)

```text
eternal-slayer/
├── PROJECT_STATE.md             (baru — dokumentasi status proyek)
├── index.html                   (tidak diubah — layout, modal offline, peringatan file://)
├── styles.css                   (tidak diubah — gaya responsif portrait/desktop)
└── src/
    ├── main.js                  (diubah — penguatan clamp HP auto-equip & guard finite HP)
    ├── data/
    │   └── gameData.js          (diubah — catatan batas sementara 10.000 vs target 100.000)
    ├── core/
    │   ├── combat.js            (tidak diubah — rumus damage, spawn, siklus kill normal)
    │   ├── equipment.js         (tidak diubah — generator senjata, skor, auto-equip, sanitasi)
    │   ├── offline.js           (tidak diubah — kalkulator offline maks 12 jam, efisiensi 80%)
    │   └── progression.js       (tidak diubah — scaling monster/EXP/Gold, sanitasi save)
    ├── storage/
    │   └── db.js                (tidak diubah — adapter IndexedDB + fallback memori sementara)
    ├── render/
    │   └── canvasRenderer.js    (tidak diubah — renderer Canvas 2D prosedural)
    └── ui/
        └── uiController.js      (tidak diubah — render DOM aman via textContent)
```

## Keputusan PM & Batasan yang Berlaku

1. **Batas Stage:** `VALIDATION_LIMITS.maxStage = 10000` di `gameData.js` adalah **batas sementara khusus Phase 1**. **Target jangka panjang proyek tetap 100.000 stage prosedural.**
2. **Offline Earnings:** Maksimum 12 jam (`43.200` detik), efisiensi `80%`, minimum `30` detik. Tidak ada fitur baru ditambahkan pada revisi ini.
3. **Tanpa Refactor Besar / Tanpa Fitur Baru:** Hanya perbaikan terfokus sesuai review PM dan audit seluruh 11 file asli.
4. **Pembagian Peran:** PO (Riv, non-developer) -> keputusan produk & tes sederhana; PM (ChatGPT) -> keputusan arsitektur & review; Gemini -> implementasi sesuai arahan PM.
5. **Kompatibilitas Save:** Skema save (`SCHEMA_VERSION = 1`) **tidak berubah**; save lokal lama tetap kompatibel.

## Status Fitur (Phase 1 Tahap 1)

| Fitur | Implementasi Kode | Status Pengujian Runtime |
| --- | --- | --- |
| 1 karakter (HP, ATK, DEF, EXP, Level, Gold) | Selesai | `BELUM DIUJI` |
| Area Padang Abu, monster normal & Boss Raja Batu | Selesai | `BELUM DIUJI` |
| Auto-combat (30 FPS mobile / 60 FPS desktop) | Selesai | `BELUM DIUJI` |
| Boss fallback & toggle Auto-Retry Boss | Selesai | `BELUM DIUJI` |
| Drop senjata (1 kategori) & auto-equip berbasis skor | Selesai (clamp HP diperkuat) | `BELUM DIUJI` |
| Offline earnings (maks 12 jam, 80%, anti-klaim-ganda) | Selesai (audit selesai, lihat catatan) | `BELUM DIUJI` |
| Penyimpanan lokal IndexedDB + fallback memori | Selesai | `BELUM DIUJI` |
| Integrasi Backend (GAS / Google Sheets) | Belum masuk lingkup Tahap 1 | `BELUM DIUJI` |

## Hasil Audit & Bug / Risiko yang Ditemukan

### A. Perbaikan yang Sudah Dilakukan pada Revisi v2
1. **Hardening Auto-Equip HP (`src/main.js`):** Kode awal sudah memakai `Math.min(updatedStats.maxHp, ...)` sehingga pada kasus bilangan bulat normal `currentHp` tidak melebihi `maxHp` baru saat `hpBonus` turun. Namun perhitungan selisih lama memakai nilai mentah `candidate.hpBonus - prevHpBonus` tanpa guard `Number.isFinite` / `Math.floor`. Diperbaiki agar menghitung selisih dari `updatedStats.maxHp - prevStats.maxHp` (sumber tunggal `getEffectivePlayerStats`) dan menjaga `safeCurrentHp` tetap finite, integer non-negatif, dan `<= updatedStats.maxHp`.
2. **Guard Finite HP saat Load (`src/main.js`):** Menambahkan pengecekan `!Number.isFinite(Number(this.state.player.currentHp))` di `loadInitialData`.
3. **Dokumentasi Batas Stage (`src/data/gameData.js`):** Menambahkan catatan bahwa `maxStage: 10000` hanya batas sementara Phase 1, target jangka panjang tetap `100.000` stage prosedural.

### B. Audit Offline Earnings (Tidak Diubah — Menunggu Keputusan PM)
- **Simulasi offline BUKAN salinan identik farming aktif**, melainkan aproksimasi laju tetap farming normal:
  1. **Offset serangan awal:** `spawnEnemy()` mengisi `playerAttackTimer = 0.2`, sehingga serangan pertama aktif terjadi di `0.8` dtk, bukan `1.0` dtk. Rumus `estimateNormalCycleSeconds()` memakai `1.0` dtk penuh, sehingga offline ~`0.2` dtk/kill lebih lambat bahkan sebelum efisiensi `80%` (contoh: Level 1 Stage 1 aktif `4.45` dtk vs offline `4.65` dtk → rasio 1 jam aktual ~`76.6%`; pada kill 1-hit `1.45` dtk vs `1.65` dtk → ~`70.3%`).
  2. **Kematian karakter diabaikan offline:** `calculateOfflineEarnings()` tidak memperhitungkan ATK musuh, DEF/HP pemain, `killHealRatio`, atau siklus kematian. Jika pemain undergeared (contoh Level 1 Stage 20 mati 1-hit di `~1.1` dtk → 0 kill/jam aktif), offline tetap memberi `11` kill/jam.
  3. **Drop equipment offline = TIDAK dihitung:** `offline.js` tidak memanggil `generateWeaponDrop()` (0% vs 25% per normal kill aktif).
  4. **Boss & kenaikan level mid-offline tidak disimulasikan:** Offline memakai level, senjata, dan stage beku saat logout (tanpa wave Boss, tanpa kenaikan stage, tanpa percepatan kill setelah naik level).
- **Rekomendasi sederhana & konsisten untuk batch berikut:**
  1. Setel `playerAttackTimer = 0` di `spawnEnemy()` (atau selaraskan di `estimateNormalCycleSeconds`) dan perjelas teks modal offline ("farming normal tanpa Boss & tanpa drop senjata").
  2. Tentukan kebijakan kematian offline: cek survivability sederhana (bandingkan perkiraan damage musuh per siklus vs heal per kill) untuk menurunkan/menahan kill bila pemain langsung mati — jauh lebih ringan daripada simulasi tick 12 jam.
  3. Pertahankan drop equipment offline tetap OFF di Phase 1.

### C. Bug & Risiko Tersisa (Belum Diperbaiki agar Tidak Refactor di Luar Lingkup)
1. **Overflow Float64 menuju Stage 10.000 / 100.000 (Kritis jangka menengah):** `Monster HP (1.24^n)` mencapai `Infinity` di ~stage `3.281`; `Player EXP Req` di ~level `3.282`; `Monster EXP/Gold/ATK` di ~stage `3.878–3.882`; `Weapon Growth` di ~stage `4.073`. Selain itu batas `maxCurrency = 1e30` dan `maxWeaponStat = 1e20` tercapai di ~stage `196–390`. Wajib migrasi ke `BigNumber` (mantissa + exponent) atau kurva bertahap sebelum menaikkan batas stage ke `100.000`.
2. **`dbPromise` tersimpan saat gagal (`src/storage/db.js`):** Jika `openDatabase()` menolak sekali (mis. `onblocked`), `dbPromise` tidak direset ke `null`, sehingga penyimpanan tetap gagal hingga halaman di-refresh.
3. **Skor senjata kehilangan desimal (`src/ui/uiController.js`):** `formatNumber(weapon.powerScore)` membulatkan ke bawah (contoh `13.4` tampil `13`), berbeda dari riwayat drop & banner yang menampilkan `13.4`.
4. **Stage & Gold runtime belum di-clamp di `handleEnemyDefeated()` (`src/main.js`):** `progress.stage += 1` bisa melewati `maxStage` sementara sebelum reload; `player.gold += ...` belum di-clamp `maxCurrency` saat runtime.
5. **Timestamp masa depan & `cycleSeconds` hilang (`src/core/progression.js`):** `isValidTimestamp` tidak memiliki batas atas (jam perangkat lompat ke masa depan mengunci hadiah offline), dan `sanitizePendingOffline` tidak menyimpan ulang field `cycleSeconds`.
6. **Beban kecil render & CSS minor:** `JSON.stringify` signature log/drop dipanggil tiap frame; kelas `.brand-group`, `.arena-panel`, dan `.log-info` tidak punya aturan CSS khusus (tidak merusak tampilan).
7. **Klaim runtime belum ada:** Browser/IndexedDB/Canvas/FPS mobile-desktop belum diverifikasi langsung.

## Pekerjaan Berikutnya (Menunggu Keputusan PM)

1. PO menjalankan tes lokal sederhana dari paket ZIP v2 dan melaporkan hasilnya (`LULUS` / `GAGAL`).
2. PM memutuskan:
   - Penyelarasan `playerAttackTimer` & label modal offline.
   - Kebijakan kematian karakter pada offline earnings (abaikan untuk kasual vs penalti survivability sederhana).
   - Apakah bug tersisa #2 (`dbPromise`), #3 (desimal skor senjata), #4 (clamp stage/gold runtime), dan #5 (batas atas timestamp) diperbaiki di batch koreksi berikutnya.
   - Rencana modul `BigNumber` sebelum target `100.000` stage prosedural (Phase 1 akhir / Phase 2).
