# ETERNAL SLAYER — PROJECT_STATE.md

- **Versi Proyek:** Phase 1 — Batch 2 (Offline Earnings — Implementasi Kandidat, menunggu review PM & uji PO)
- **Tanggal Pembaruan:** 2026-12-24 (WIB)
- **Paket Aktif:** `eternal-slayer-phase1-batch1-v2.zip` (12 file produksi; `37.682 bytes` terkompresi / `131.255 bytes` tidak terkompresi; SHA-256 `530a657ab282b357c23acddeae2e1ee0406b56489eeaa0d12c0a8b804bba83e9`; CRC `PASS`)
- **Skema Save (`SCHEMA_VERSION`):** `1` (IndexedDB `eternal_slayer_db`, store `save_state`, key `primary_save`)
- **Status Gate:** Batch 1 V2 lulus uji fungsional normal PO (7/7); jalur recovery/error Batch 1 masih belum diuji. Batch 2 sudah diimplementasikan pada branch `feature/batch-2-offline-earnings`, tetapi **BELUM DISETUJUI PM** dan **BELUM DIUJI PO di browser**.
- **Target Biaya Operasional:** Rp0 (HTML/CSS/Native ES Modules tanpa bundler; siap Cloudflare Pages Free).
- **Status Pengujian:**
  - **Batch 1 PO Functional Test:** `LULUS` (7/7 poin)
  - **Batch 1 recovery IndexedDB, corruption, timeout, & blocked database:** `BELUM DIUJI`
  - **Batch 2 unit tests:** `LULUS` (10/10 dengan Node.js 22 pada workspace isolasi yang memuat implementasi offline/combat/progression dan fixture konfigurasi)
  - **Batch 2 integrasi penuh di browser:** `BELUM DIUJI`
  - **Batch 2 PM review Gemini 2:** `MENUNGGU`
  - **Batch 2 PO acceptance:** `MENUNGGU`
- **Catatan Sinkronisasi Dokumen:** Pembaruan `PROJECT_STATE.md` ini dibuat **tanpa mengubah kode** dan **belum dikemas ulang** ke dalam ZIP baru. Salinan `PROJECT_STATE.md` di dalam `eternal-slayer-phase1-batch1-v2.zip` masih snapshot pengemasan sebelumnya (`8.179 bytes`, CRC `fb395b2f`).


## Phase 1 — Batch 2 Offline Earnings (Kandidat Implementasi)

- **Branch kerja:** `feature/batch-2-offline-earnings` (dibuat dari `main`; `main` tidak diubah).
- **Status:** Implementasi kandidat selesai pada branch; belum ada merge/PR ke `main`.
- **File diubah:** `src/core/offline.js`, `src/core/combat.js`, `src/main.js`, `src/core/progression.js`.
- **File uji/CI:** `test/offline.test.mjs`, `.github/workflows/batch2-offline-tests.yml`.
- **Perilaku yang diterapkan:**
  1. Cap waktu offline 12 jam dan efisiensi 80%.
  2. Simulasi event serangan normal menggunakan urutan aktif: serangan pemain diproses lebih dulu, offset awal pemain 0,2 detik dan monster 0,5 detik, serta respawn 0,65 detik.
  3. HP aktual dari save mentah divalidasi sebelum sanitasi; nilai hilang/null/string/boolean/object/non-finite/negatif ditolak sebagai `INVALID_PLAYER_HP`; HP 0 ditolak sebagai `SURVIVABILITY_TOO_LOW`.
  4. Simulasi menghitung damage monster, jumlah hit, heal `killHealRatio`, serta menghentikan reward jika HP habis sebelum durasi efektif selesai.
  5. Reward menyimpan `endingHp`; saat diklaim HP akhir simulasi diterapkan (kecuali level-up yang memulihkan HP penuh).
  6. Pending reward dari versi lama yang belum memiliki `endingHp` dihitung ulang agar tidak melewati aturan survivability baru.
  7. Offset awal combat aktif tidak diubah.
- **Hasil unit test:** 10/10 lulus pada Node.js 22 di workspace uji lokal terisolasi. Pengujian ini belum menggantikan uji integrasi browser terhadap seluruh ZIP produksi.
- **Asumsi konservatif:** Simulasi memakai level, senjata, dan stage saat logout sepanjang interval; simulasi belum memodelkan level-up atau weapon drop yang mungkin terjadi selama offline. Ini harus ditinjau Gemini 2 sebelum approval.
- **Belum dilakukan:** uji browser PO, review independen Gemini 2, verifikasi seluruh alur startup/claim lintas sesi, dan pengemasan ZIP produksi.

## Struktur File (12 File Produksi)

```text
eternal-slayer/
├── PROJECT_STATE.md           (diperbarui di luar ZIP v2 — catat hasil PO functional test Batch 1 V2)
├── index.html                 (tidak diubah)
├── styles.css                 (tidak diubah)
└── src/
    ├── main.js                (diubah di Batch 1 — tidak diubah pada update state ini)
    ├── data/
    │   └── gameData.js        (tidak diubah — maxStage/maxLevel dijadwalkan di Batch 3)
    ├── core/
    │   ├── combat.js          (tidak diubah)
    │   ├── equipment.js       (tidak diubah)
    │   ├── offline.js         (tidak diubah — dijadwalkan di Batch 2)
    │   └── progression.js     (diubah di Batch 1 — tidak diubah pada update state ini)
    ├── storage/
    │   └── db.js              (diubah di Batch 1 V2 — perbaikan TDZ openPromise, 21.024 bytes, CRC a79ba385)
    ├── render/
    │   └── canvasRenderer.js  (tidak diubah)
    └── ui/
        └── uiController.js    (tidak diubah — perbaikan tampilan desimal skor senjata di Batch 3)
```

*(Skrip uji mandiri `test-db-open.mjs` / `test-db-open-batch1-v2.mjs`, `15.817 bytes`, SHA-256 `2b2f2f60c2a3c3a5bec2c4dd875fdc0f8af9c9297387bfced4cf094994227ab2`, berada terpisah di luar ZIP produksi 12 file.)*

## Keputusan Arsitektur PM (Full Static Audit V2)

1. **Batas sementara Phase 1 (implementasi di Batch 3):**
   - `maxStage`: `120`
   - `maxLevel`: `150`
   - Sistem angka: JavaScript `Number` (BigNumber ditunda ke Phase 2).
   - Target jangka panjang tetap `100.000` stage prosedural.
2. **Offline Earnings (implementasi di Batch 2):**
   - Kebijakan survivability check.
   - Reward ditolak dengan `SURVIVABILITY_TOO_LOW` jika karakter tidak mampu bertahan.
   - Perhitungan wajib mempertimbangkan HP, damage monster, jumlah serangan selama satu siklus kill, dan `killHealRatio`.
   - Tidak memberikan reward penuh 12 jam jika karakter diproyeksikan mati selama periode tersebut.
3. **Urutan Batch:**
   - **Batch 1:** Data integrity dan IndexedDB (**Batch 1 V2 LULUS PO functional test** untuk alur normal; skenario recovery/corruption/timeout/blocked & `test-db-open.mjs` masih **`BELUM DIUJI`**; menunggu keputusan PM untuk penutupan penuh atau pembukaan Batch 2).
   - **Batch 2:** Offline Earnings (**implementasi kandidat pada branch; menunggu review PM & uji PO**).
   - **Batch 3:** Scaling (`maxStage: 120`, `maxLevel: 150`) dan UI cleanup (**belum dimulai**).
   - **Batch 4:** Verifikasi dan unit test (**belum dimulai**).

## Hasil Pengujian PO — Batch 1 V2 (2026-12-24)

**Objek Uji:** `eternal-slayer-phase1-batch1-v2.zip` (pengujian fungsional normal di browser; jenis browser/perangkat spesifik tidak dirinci dalam laporan PO).

### A. Pengujian Fungsional Normal (PO Functional Test)

| No | Skenario Uji | Status | Catatan |
| --- | --- | --- | --- |
| 1 | Game berhasil dibuka | `LULUS` | Aplikasi memuat normal di browser tanpa tertahan pada startup error. |
| 2 | Save lama berhasil dimuat | `LULUS` | Save lama kompatibel (`SCHEMA_VERSION: 1`) terbaca normal. |
| 3 | Idle reward 12 jam muncul dan berhasil diklaim | `LULUS` | Alur klaim bawaan berjalan normal. *(Catatan: kebijakan survivability check `SURVIVABILITY_TOO_LOW` Batch 2 belum diimplementasikan.)* |
| 4 | Auto-combat berjalan | `LULUS` | Siklus pertarungan otomatis aktif normal. |
| 5 | Gold, EXP, stage, dan equipment berjalan normal | `LULUS` | Progresi inti dan perlengkapan berfungsi normal. |
| 6 | Browser ditutup dan dibuka kembali | `LULUS` | Siklus tutup-buka ulang browser berjalan normal. |
| 7 | Progres terakhir berhasil dipertahankan | `LULUS` | Persistensi save normal lintas sesi browser terkonfirmasi. |

**Kesimpulan PO Functional Test:** Seluruh pengujian fungsional normal (7/7 poin) di atas berstatus **`LULUS`**.

### B. Pengujian Jalur Error, Recovery, dan Unit Test (Tidak Tercakup PO Functional Test)

| No | Skenario Uji | Status | Catatan |
| --- | --- | --- | --- |
| 1 | Recovery IndexedDB (`InvalidStateError`/`UnknownError` retry, `onclose`, `onversionchange`) | `BELUM DIUJI` | Belum dijalankan di browser maupun skrip uji otomatis. |
| 2 | Deteksi & perlindungan data save korup (`corrupt`, non-finite, hilang field inti) dan `schemaVersion` lebih baru (`future_schema`) | `BELUM DIUJI` | Belum disimulasikan atau diuji terhadap overwrite Level 1. |
| 3 | Timeout pembukaan IndexedDB (`IDB_TIMEOUT` 5.000 ms + penutupan koneksi terlambat) | `BELUM DIUJI` | Belum dijalankan. |
| 4 | Blocked database (`IDB_BLOCKED` / `onblocked` + cleanup timer) | `BELUM DIUJI` | Belum dijalankan. |
| 5 | IndexedDB tidak tersedia (`IDB_UNSUPPORTED` + `memoryOnlyMode`) & throw sinkron `indexedDB.open()` | `BELUM DIUJI` | Belum dijalankan. |
| 6 | Eksekusi `test-db-open.mjs` (6 skenario mock API publik `db.js`) | `BELUM DIUJI` | Sandbox tidak memiliki runtime JS; belum ada output eksekusi lokal dari PO. |
| 7 | Pengujian lintasan perangkat spesifik (Android & iPhone Safari) | `BELUM DIUJI` | Perangkat/browser spesifik belum dirinci pada laporan PO ini. |

## Status Fitur & Ruang Lingkup Batch 1

| Ruang Lingkup | File | Status Kode | Status Pengujian |
| --- | --- | --- | --- |
| Perbaikan TDZ `openPromise` di `openDatabase()`, guard `window.indexedDB === undefined`, error sinkron `indexedDB.open()` & guard `request` valid | `src/storage/db.js` | Selesai | Jalur normal: `LULUS` (PO); jalur `IDB_UNSUPPORTED`/sync throw: `BELUM DIUJI` |
| Reset `dbPromise`, timeout (5.000 ms), `onerror`/`onblocked`/`onclose`/`onversionchange`, retry koneksi sementara | `src/storage/db.js` | Selesai | `BELUM DIUJI` (timeout, blocked, & recovery belum diuji) |
| Error transaksi `readonly`/`readwrite`/`delete` & pemisahan `exists` vs `null` | `src/storage/db.js` | Selesai | Alur baca/tulis normal: `LULUS` (PO); jalur error & `null`/korup: `BELUM DIUJI` |
| Validasi non-finite & clone/serialisasi dalam `try/catch` sebelum simpan | `src/storage/db.js`, `src/core/progression.js`, `src/main.js` | Selesai | Penyimpanan normal: `LULUS` (PO); payload tidak valid/non-finite: `BELUM DIUJI` |
| Bedakan pemain baru vs data korup vs `schemaVersion` lebih baru | `src/core/progression.js`, `src/main.js` | Selesai | Load save lama valid: `LULUS` (PO); pemain baru, korup, & `future_schema`: `BELUM DIUJI` |
| Perlindungan save lama (korup, skema lebih baru, gagal load tidak ditimpa Level 1) | `src/main.js` | Selesai | `BELUM DIUJI` (jalur gagal load/korup/`future_schema` belum disimulasikan) |
| Antrean `persistNow()` loop + pertahankan `updateTimestamp` + `activeSavePromise` | `src/main.js` | Selesai | Persistensi lintas tutup-buka browser: `LULUS` (PO); skenario race/konkurensi: `BELUM DIUJI` |
| Hindari double save saat Boss mati sekaligus menjatuhkan senjata (1 snapshot konsisten) | `src/main.js` | Selesai | `BELUM DIUJI` secara spesifik (tidak dirinci terpisah dalam laporan PO) |
| Guard epoch reset (`saveEpoch` / `minAcceptedSaveEpoch`) & cek hasil `clearGameState()` | `src/storage/db.js`, `src/main.js` | Selesai | `BELUM DIUJI` (alur reset & race reset belum diuji dalam laporan PO) |
| Blokir event UI & lifecycle save sebelum initial load selesai; jangan mulai autosave sebelum status awal diketahui | `src/main.js` | Selesai | `BELUM DIUJI` secara spesifik (skenario startup lambat/diblokir belum diuji) |

## Kompatibilitas Save Lama

- `SCHEMA_VERSION` tetap `1` (tidak dinaikkan).
- Save lama yang valid (`schemaVersion: 1` dengan field `createdAt`, `lastActiveAt`, `player`, `progress`, `equipment`, `stats`, `pendingOffline`) **terkonfirmasi berhasil dimuat pada PO functional test Batch 1 V2** tanpa migrasi ulang.
- Save dengan `schemaVersion` lebih besar dari `1` dirancang terdeteksi sebagai `future_schema` dan diblokir dari penulisan/reset otomatis (**kode selesai, pengujian `BELUM DIUJI`**).
- Save yang rusak/non-finite/hilang field inti dirancang terdeteksi sebagai `corrupt` dan tidak diganti otomatis dengan Level 1 (**kode selesai, pengujian `BELUM DIUJI`**).
- Saat IndexedDB benar-benar tidak tersedia (`IDB_UNSUPPORTED`), `main.js` dirancang mengaktifkan fallback memori sementara (`memoryOnlyMode`) tanpa tertahan di `blocked_load_error` akibat `ReferenceError` (**kode selesai, pengujian `BELUM DIUJI`**).

## Temuan Belum Terselesaikan & Risiko Terbuka (Di Luar Ruang Lingkup Update Ini)

1. **Pengujian jalur kegagalan & `test-db-open.mjs` masih `BELUM DIUJI`:** Recovery IndexedDB, data korup/`future_schema`, timeout 5.000 ms, `onblocked`, `IDB_UNSUPPORTED`/sync throw, serta 6 skenario `test-db-open.mjs` belum memiliki hasil uji runtime.
2. **Offline Earnings (`src/core/offline.js` & offset `playerAttackTimer` di `spawnEnemy()`):** Menunggu **Batch 2** (kebijakan survivability check `SURVIVABILITY_TOO_LOW`, HP, damage monster, jumlah serangan per siklus kill, `killHealRatio`, dan penyelarasan offset serangan awal). Klaim idle reward 12 jam pada PO functional test saat ini masih menggunakan logika lama sebelum Batch 2.
3. **Batas sementara Phase 1 (`maxStage: 120`, `maxLevel: 150`) & runtime clamp (`src/data/gameData.js`, `src/main.js`):** Menunggu **Batch 3**. Saat ini `gameData.js` masih menyimpan `maxStage: 10000`, `maxLevel: 10000`, dan `handleEnemyDefeated()` belum meng-clamp `stage` / `gold` secara runtime.
4. **Skor senjata kehilangan desimal di UI (`src/ui/uiController.js`):** `formatNumber(weapon.powerScore)` membulatkan ke bawah. Menunggu **Batch 3** (UI cleanup).
5. **`sanitizePendingOffline()` tidak menyimpan `cycleSeconds` & `isValidTimestamp()` belum punya batas atas (`src/core/progression.js`):** Sengaja tidak diubah agar tidak menyentuh perilaku offline di Batch 1. Dijadwalkan dievaluasi pada **Batch 2**.
6. **Optimasi kecil render signature `JSON.stringify` tiap frame & CSS minor (`.brand-group`, `.arena-panel`, `.log-info`):** Menunggu **Batch 3**.
7. **Unit test otomatis menyeluruh & uji matriks browser/perangkat (PC/Android/iPhone Safari):** Menunggu **Batch 4** dan pengujian terarah PO.
8. **Overflow Float64 jangka panjang & `BigNumber`:** Ditunda ke Phase 2 sesuai keputusan PM.
9. **Sinkronisasi minor dokumen di dalam ZIP:** `PROJECT_STATE.md` di dalam `eternal-slayer-phase1-batch1-v2.zip` belum menyertakan hasil PO functional test ini (hanya diperbarui di dokumen terpisah; tidak ada pengemasan ulang ZIP).

## Riwayat Perubahan (Changelog)

- **2026-12-24 — Phase 1 Batch 2 (implementasi kandidat):** Menambahkan simulasi survivability offline, validasi HP mentah, penyelarasan offset combat, persistensi ending HP, revalidasi pending reward lama, 10 unit test, dan workflow CI pada branch `feature/batch-2-offline-earnings`. `main` tidak diubah. Unit test lokal terisolasi 10/10 lulus; review Gemini 2 dan uji PO browser masih menunggu.
- **2026-12-24 — Update `PROJECT_STATE.md` (Batch 1 V2 LULUS PO Functional Test):** Mencatat hasil pengujian browser PO pada `eternal-slayer-phase1-batch1-v2.zip` — seluruh 7 poin fungsional normal (buka game, load save lama, idle reward 12 jam muncul & diklaim, auto-combat, gold/EXP/stage/equipment, tutup-buka browser, persistensi progres terakhir) berstatus `LULUS`. Menegaskan pengujian recovery IndexedDB, corruption, `future_schema`, timeout, blocked database, dan `test-db-open.mjs` masih `BELUM DIUJI`. Memperbarui status pengemasan ZIP v2 (12 file, CRC `PASS`, `db.js` `21.024 bytes`). Tidak ada kode yang diubah dan Batch 2 belum dimulai.
- **2026-12-24 — Phase 1 Batch 1 V2 Packaging:** Mengemas ulang `eternal-slayer-phase1-batch1-v2.zip` (12 file, `37.682 bytes` terkompresi / `131.255 bytes` tidak terkompresi, CRC `PASS`) dari baseline Batch 1 dengan mengganti `src/storage/db.js` (`21.024 bytes`) dan `PROJECT_STATE.md` (`8.179 bytes`), serta menyediakan `test-db-open-batch1-v2.mjs` (`15.817 bytes`) di luar ZIP. 10 file baseline lain terverifikasi identik byte-for-byte.
- **2026-12-24 — Phase 1 Batch 1 Review Finding Fix (Kode selesai, `BELUM DIUJI` runtime):** Memperbaiki TDZ `openPromise` pada `openDatabase()` di `src/storage/db.js`, menambah cek `window.indexedDB !== undefined`, guard pesan error sinkron & request valid, serta memindahkan penjadwalan `setTimeout` ke setelah pemasangan listener. Menyediakan skrip uji mandiri `test-db-open.mjs` (terpisah dari 12 file). Update `PROJECT_STATE.md`. Tidak ada file lain yang diubah. Batch 2 belum dimulai.
- **2026-12-24 — Phase 1 Batch 1 (Kode selesai, `BELUM DIUJI` runtime):** Perbaikan IndexedDB recovery (`src/storage/db.js`), deteksi integritas save (`src/core/progression.js`), serta startup guard & anti-race penyimpanan/reset (`src/main.js`). Update `PROJECT_STATE.md`. Tidak ada perubahan pada offline, scaling, BigNumber, UI, maupun HTML/CSS.
- **2026-12-24 — Phase 1 Tahap 1 Revisi v2:** Hardening clamp HP auto-equip, guard finite HP saat load, dokumentasi batas sementara `maxStage: 10000` vs target `100.000`, audit statis offline earnings.