---
description: Pedoman arsitektur, relasi lintas-proyek (App 2 OBS <-> App 1 Portal PostgreSQL), standar LAN Multi-PC, keamanan, UI OBS, dan verifikasi untuk MSA Control Live (overlay-obs).
---

# AGENTS.md — Pedoman Ekosistem MSA (`overlay-obs` / `msa-control-live` — App 2)

> **WAJIB DIBACA & DIPATUHI DI SETIAP SESI KERJA.**
> Proyek ini merupakan bagian dari ekosistem terintegrasi 2 aplikasi yang **saling berelasi erat**. Setiap pembaruan fitur, perubahan struktur `teams` / `roster` / `matches`, atau perbaikan di repositori ini **WAJIB** mempertimbangkan dampaknya terhadap aplikasi pasangan (**App 1: `msa-tournament-portal`**).

---

## 1. Peta Ekosistem & Relasi Proyek

| Komponen | App 2 — OBS Live Control (Repo Ini) | App 1 — Portal Turnamen (Repo Pasangan) |
| :--- | :--- | :--- |
| **Lokasi Lokal** | `d:\App\overlay-obs` | `d:\App\msa-tournament-portal` |
| **Repo GitHub** | `https://github.com/idath7/msa-control-live.git` | `https://github.com/idath7/msa-tournament-portal.git` |
| **Peran Utama** | **Studio Siaran Langsung OBS LAN Multi-PC**: scoreboard live, 6 overlay 1920×1080 realtime SSE (In-Game, Waiting, Roster 5v5, Winner, Lower Third, Master), template custom PNG/SVG/PSD/AI | **Single Source of Truth**: DB PostgreSQL resmi turnamen, sekolah/tim multi-skuad, roster resmi 5v5 + cadangan, 3 format bagan (Single/Double/Grup), klasemen, podium 1–4, halaman publik realtime, backup & Google Drive |
| **Stack & Port** | Zero-dependency Node.js + Vanilla HTML/CSS/JS + Atomic JSON (`PORT=3456`) | Node.js + Express + React/Vite + PostgreSQL (`PORT=4000`) |
| **Deployment** | Multi-PC Jaringan Lokal (LAN/WiFi Studio) | Self-hosted Server (PM2 / Docker) + Cloudflare Tunnel / IP Publik |

### Aturan Wajib Relasi Lintas Proyek
1. Sebelum mengubah struktur `teams` (termasuk `externalId`, `name`, `shortName`, `logoUrl`, `roster[0..4]`), `matches` (termasuk `externalId`, `scoreA`, `scoreB`, `bestOf`, `stage`, `day`, `status`), atau endpoint `/api/portal/*`, **selalu periksa dampaknya** pada `d:\App\msa-tournament-portal` (`server/src/routes/obs.routes.js`, `server/src/services/matchService.js`, dan `server/tests/integration.test.js`).
2. Jika perubahan menyentuh kontrak sinkronisasi, **sesuaikan dan verifikasi kedua repositori secara bersamaan** agar Pull & Push antara Portal dan OBS selalu kompatibel 100%.

---

## 2. Kontrak Integrasi 2 Arah (App 2 OBS ↔ App 1 Portal)

Endpoint internal App 2 (`server.js`): `PATCH /api/portal/config`, `POST /api/portal/pull`, `POST /api/portal/push`.

1. **Pull dari App 1 (`GET <baseUrl>/api/obs/tournaments/<slug>/export`)**:
   - Wajib menyertakan header `X-OBS-API-Key`.
   - Mencocokkan tim melalui `externalId` (atau normalisasi `name`), menyinkronkan `logoUrl` absolut, serta **tepat 5 slot starter `roster`** (`name`, `role`, `photoUrl`) agar langsung tampil di `/overlay/roster` — tetap mempertahankan foto lokal jika slot Portal kosong.
   - Mencocokkan pertandingan melalui `externalId` dan menjaga sinkronisasi live scoreboard bila match aktif terhubung.
2. **Push ke App 1 (`POST <baseUrl>/api/obs/matches/<externalId>/result`)**:
   - Mengirim `{ scoreA, scoreB, status ('live'|'finished'|'walkover'), winnerExternalId, mvpName, mvpHero }` dengan header `X-OBS-API-Key`.
3. **Prinsip Ketangguhan Fail-Safe (Anti Gangguan Siaran)**:
   - Siaran langsung OBS di LAN adalah prioritas #1. Jika internet / Cloudflare Tunnel / server App 1 sedang down, kegagalan auto-push (`maybeAutoPushToPortal`) **TIDAK BOLEH** memblokir, melempar error ke UI scoreboard, atau melambatkan pembaruan overlay lokal! Cukup catat pesan error ke `portalSync.lastError` dan biarkan kontrol OBS lokal tetap berjalan instan.

---

## 3. Standar Arsitektur, Keamanan & Persistensi App 2

1. **Zero External Dependencies**:
   - Pertahankan server & overlay App 2 menggunakan **Node.js built-in modules saja** (`http`, `fs`, `path`, `os`, `crypto`, `zlib`, native `fetch`) tanpa `node_modules` berat agar komputer OBS di jaringan lokal cukup `git pull` dan langsung jalan via `START-ADMIN-OBS.bat`.
2. **Atomic State & Backwards Compatibility (`src/store.js` & `src/defaultData.js`)**:
   - Penulisan `data/store.json` wajib atomik (tulis `.tmp` → `renameSync`).
   - Setiap field state baru wajib ditambahkan ke `createDefaultState()` di `src/defaultData.js` agar `deepMergeDefaults()` otomatis menormalkan `store.json` lama tanpa merusak data user. Waspadai bug JavaScript `typeof null === 'object'` pada merge utilitas.
   - `data/store.json` dan `data/uploads/` wajib tetap di-ignore Git (jangan pernah di-commit).
3. **Keamanan**:
   - Cegah *path traversal* pada `/uploads/...` dan file statis `public/...`.
   - Sanitasi tag `<script>` & event handler berbahaya saat upload template SVG.
   - Input `portalApiKey` ditampilkan sebagai `type="password"` di UI Admin dan tidak pernah diekspos ke overlay publik secara tidak perlu.

---

## 4. Standar Multi-PC LAN & Preferensi UI OBS (Jangan Diubah Tanpa Permintaan)

1. **Multi-PC LAN First**:
   - Seluruh URL Browser Source OBS, QR Code, dan banner startup server wajib memprioritaskan **IP LAN IPv4 / Hostname** — bukan `localhost` semata — karena operasional memakai banyak PC (PC Server, PC OBS, PC/HP Admin) dalam jaringan lokal.
2. **Desain & Perilaku Overlay yang Sudah Disepakati**:
   - **Font Tim Hemat Ruang**: Nama sekolah/tim panjang tetap menggunakan font *condensed* (`Big Shoulders Display`) dengan auto-fit agar tidak terpotong.
   - **Bar Pips Skor In-Game**: Tetap **flat/solid tanpa efek glow/blur** agar kontras dan jelas di siaran.
   - **Animasi IN/OUT & Kontrol Visibilitas**: Semua overlay wajib mendukung transisi masuk/keluar serta kontrol Show/Hide terpadu (`/api/visibility`).
   - **Overlay 5v5 Roster VS (`/overlay/roster`)**: Tetap **frameless** (tanpa bingkai tepi luar display), mempertahankan opsi **BG Transparan** dan pilihan **animasi background gaming**.
   - **Live Preview Tanpa SSE Stall**: Iframe preview di Admin wajib memakai `?preview=1` + `postMessage` (`OBS_STATE`) dan `ResizeObserver` untuk skala `1920×1080` agar tidak pernah mentok limit 6 koneksi SSE HTTP/1.1 di browser.
   - **Dokumentasi `README.md`**: Tetap fokus pada cara install, jalankan, dan `git pull`/update di PC LAN; **jangan menambahkan** bagian cara "Push perubahan lokal ke GitHub".

---

## 5. Checklist Verifikasi Wajib Sebelum Selesai / Push

Sebelum menyelesaikan perubahan atau melakukan commit/push:
1. `node --check server.js` dan `node --check` pada seluruh file JS yang diubah.
2. `npm test` (`scripts/verify.js`) — wajib lulus 100% menggunakan `OBS_DATA_DIR` temporer (tidak menyentuh `data/store.json` live), termasuk:
   - Semua route HTML/CSS/JS (200 OK) & pengecekan seluruh referensi `getElementById` / `setInputSafe`.
   - SSE broadcast, PSD→PNG & SVG sanitization, HTTP 206 video streaming, Bulk VS import, 5v5 Roster, dan **Portal Sync 2 arah (Pull + Push)**.
3. Jika perubahan menyentuh kontrak Portal Sync, jalankan juga verifikasi di **App 1 (`d:\App\msa-tournament-portal`)** (`npm test` & `npm run test:integration`).
