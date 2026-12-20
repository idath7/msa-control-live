# OBS Live Broadcast Admin & Overlay System

Sistem manajemen admin live OBS berbasis web **realtime** (tanpa perlu install dependensi eksternal / langsung jalan dengan Node.js) untuk siaran turnamen esports **MLBB Semarak Aliyah** maupun turnamen lainnya.

## Fitur Utama

- **In-Game Scoreboard Overlay (`/overlay/ingame`)**: Desain HTML/CSS/SVG tajam di `1920×1080` mengikuti struktur header tim kiri/kanan, logo wing lengkung berbingkai emas, indikator skor BO1/BO3/BO5 (`// \\` atau angka), panel Hari/Babak/Season kanan atas, bar Caster, dan opsi frame kamera sudut bawah.
- **Waiting / Break Screen (`/overlay/waiting`)**: Hitung mundur (countdown) tersinkronisasi realtime, kartu match berikutnya, antrian jadwal otomatis, **6 opsi animasi background** (`Aurora`, `Cyber Grid`, `Partikel`, `Pulse Rings`, `Ken Burns`, `Statis`), serta **layout Frame Video 16:9** (`Split` & `Fokus Video Besar`) dengan pilihan lubang transparan untuk source OBS, Chroma Green, atau upload putar video MP4/WebM langsung.
- **Match Result / Winner Screen (`/overlay/winner`)**: Tampilan pemenang otomatis dari skor (atau override manual), rekap skor akhir, kartu MVP, dan teaser match berikutnya.
- **Lower Third, Running Ticker & Sponsor (`/overlay/lower-third`)**: Banner pengumuman dengan preset 1-klik + auto-hide, teks berjalan otomatis menyisipkan skor live, dan rotator logo sponsor.
- **Master Switcher (`/overlay/master`)**: 1 Browser Source untuk berpindah antara In-Game, Waiting, dan Winner langsung dari Dashboard Admin.
- **Template Custom Fleksibel (`PNG / SVG / PSD / AI`) + Drag-and-Drop Editor**: Unggah desain template buatan sendiri (file `.psd` Adobe Photoshop dikonversi otomatis ke PNG transparan di server!), lalu geser & atur ukuran slot Logo, Nama Tim, Skor, Hari, Babak, dan Caster langsung di kanvas `1920×1080` dengan tombol cermin Kiri → Kanan.
- **Database Tim & Bulk Import + Antrian Match**: Simpan logo tim, import banyak tim sekaligus, antrian jadwal dengan tombol **Load Live** & **Selesai & Match Berikutnya**, serta export CSV hasil pertandingan.
- **Multi-Device via WiFi Lokal + QR Code**: Operator lain dapat memindai QR Code dari HP/laptop di WiFi yang sama untuk mengontrol skor, caster, countdown, atau pengumuman secara realtime.
- **Profil Event / Turnamen**: Ganti judul event, logo tengah, logo default tim, dan seluruh palet warna secara realtime, serta backup/restore JSON.

## Cara Menjalankan

1. **Cara Tercepat (Windows)**: Klik ganda file `START-ADMIN-OBS.bat`.
2. **Via Terminal**:
   ```bash
   npm start
   ```
3. Buka Admin Dashboard di browser: `http://localhost:3456`

## Cara Pasang di OBS Studio

1. Pada Scene OBS Anda, klik **+ (Add Source) → Browser**.
2. Isi **URL** sesuai overlay yang diinginkan:
   - In-Game: `http://localhost:3456/overlay/ingame`
   - Waiting / Break: `http://localhost:3456/overlay/waiting`
   - Winner / Result: `http://localhost:3456/overlay/winner`
   - Lower Third & Ticker: `http://localhost:3456/overlay/lower-third`
   - Master All-in-One: `http://localhost:3456/overlay/master`
3. Atur **Width: `1920`** dan **Height: `1080`**.
4. Klik **OK** — perubahan dari Admin Dashboard (PC maupun HP) akan langsung muncul di OBS secara realtime.

## Shortcut Keyboard di Admin (PC)

- `Alt + 1` : Tambah skor Tim Kiri (+1)
- `Alt + 2` : Tambah skor Tim Kanan (+1)
- `Alt + S` : Swap sisi tim + skor
- `Alt + H` : Tampilkan / sembunyikan Scoreboard
- `Alt + C` : Tampilkan / sembunyikan Bar Caster
- `Alt + L` : Tampilkan / sembunyikan Lower Third
- `Alt + T` : Tampilkan / sembunyikan Running Ticker
- `Alt + X` : Sembunyikan semua overlay sekaligus (Clean Feed)

## Cara Clone, Pull & Update (Git)

### 1. Pertama Kali Ambil Proyek di PC Lain (`clone`)
```bash
git clone https://github.com/idath7/msa-control-live.git
cd msa-control-live
```
Setelah selesai, langsung jalankan **`START-ADMIN-OBS.bat`** (atau `npm start`). Tidak perlu `npm install`.

### 2. Pull / Update Versi Terbaru dari GitHub
Masuk ke folder proyek, lalu jalankan:
```bash
git pull origin main
```

Jika muncul error bentrok karena ada perubahan lokal:
```bash
git stash
git pull origin main
git stash pop
```

### 3. Push Perubahan Lokal ke GitHub
```bash
git status
git add .
git commit -m "Deskripsi perubahan"
git push origin main
```

### 4. Setelah `git pull` Selesai
1. Tutup jendela CMD server lama, lalu jalankan ulang **`START-ADMIN-OBS.bat`** (atau `npm start`).
2. Refresh halaman Admin di browser (`Ctrl + F5`).
3. Di OBS Studio: klik dua kali Browser Source → klik **Refresh cache of current page**.

> **Data Turnamen Tetap Aman**: File `data/store.json` dan folder `data/uploads/` (logo, template PNG/SVG/PSD, video) tidak akan tertimpa saat `git pull` karena dikecualikan di `.gitignore`. Untuk memindahkan data antar PC, gunakan tombol **Download Backup JSON** dan **Restore dari JSON** di tab **Profil Event & OBS URL**.
