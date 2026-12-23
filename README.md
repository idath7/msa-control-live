# OBS Live Broadcast Admin & Overlay System

Sistem manajemen admin live OBS berbasis web **realtime** untuk **multi-komputer dalam jaringan lokal (LAN/WiFi)** — langsung berjalan dengan Node.js tanpa perlu install dependensi eksternal (`npm install`).

## Fitur Utama

- **Multi-PC Jaringan Lokal (LAN/WiFi)**: 1 komputer berperan sebagai Server, sementara komputer OBS, laptop operator/caster, dan HP dapat mengakses serta mengontrol overlay secara bersamaan dan realtime melalui IP LAN atau Hostname.
- **In-Game Scoreboard Overlay (`/overlay/ingame`)**: Desain HTML/CSS/SVG tajam di `1920×1080` dengan logo wing lengkung, bar nama tim hemat ruang (auto-fit), indikator skor BO1/BO3/BO5 flat tanpa glow, panel Hari/Babak/Season, bar Caster, dan opsi kotak sudut bawah.
- **Waiting / Break Screen (`/overlay/waiting`)**: Countdown tersinkronisasi realtime, kartu match berikutnya, antrian jadwal otomatis, **6 opsi animasi background** (`Aurora`, `Cyber Grid`, `Partikel`, `Pulse Rings`, `Ken Burns`, `Statis`), serta **layout Frame Video 16:9** (`Split`, `Fokus Video Besar`, dan `Fullscreen Dock Bawah`) dengan **Alpha Channel transparan** tanpa green screen, Chroma Green, atau upload video MP4/WebM langsung.
- **Draft Pick / Banning Phase (`/overlay/draft`)**: Display broadcast 5 Pick potret + 5 Ban (mode Turnamen 10 Ban atau Ranked 6 Ban) untuk Blue Side & Red Side dengan timer giliran otomatis, bar sponsor horizontal bawah, area atas **Alpha Channel transparan** untuk kamera pemain, serta **daftar hero otomatis dari API Eksternal MLBB** (dilengkapi cache lokal `data/heroes-cache.json` agar tahan offline LAN).
- **5v5 Roster / Line-Up VS (`/overlay/roster`)**: Tampilan 5 strip foto pemain Tim Kiri vs Tim Kanan (mendukung upload 5 foto sekaligus per tim, cutout PNG transparan maupun JPG potret), tema kartu Kuning Emas / Tema / Identitas Tim / Biru-Merah, nama tim auto-fit, dan angka skor live otomatis.
- **Match Result / Winner Screen (`/overlay/winner`)**: Pemenang otomatis dari skor (atau override manual), rekap skor akhir, kartu MVP, dan teaser match berikutnya.
- **Lower Third, Running Ticker & Sponsor (`/overlay/lower-third`)**: Banner pengumuman dengan preset 1-klik + auto-hide, teks berjalan otomatis menyisipkan skor live, dan rotator logo sponsor.
- **Master Switcher (`/overlay/master`)**: 1 Browser Source untuk berpindah antara In-Game, Waiting, Winner, atau Kosong dengan animasi masuk/keluar halus.
- **Template Custom Fleksibel (`PNG / SVG / PSD / AI`) + Drag-and-Drop Editor**: Unggah desain template buatan sendiri (file `.psd` dikonversi otomatis ke PNG transparan), lalu atur posisi slot Logo, Nama Tim, Skor, Hari, Babak, dan Caster langsung di kanvas `1920×1080`.
- **Database Tim & Bulk Import + Antrian Match**: Simpan logo tim, import banyak tim sekaligus, antrian jadwal dengan tombol **Load Live** & **Selesai & Match Berikutnya**, serta export CSV hasil pertandingan.
- **Profil Event / Turnamen**: Ganti judul event, logo tengah, logo default tim, dan seluruh palet warna secara realtime, serta backup/restore JSON.

## Arsitektur & Cara Setup Multi-Komputer (LAN/WiFi)

Pastikan seluruh perangkat terhubung ke **router / switch / WiFi yang sama**:

1. **PC Server** *(cukup jalankan di 1 komputer)*:
   - Klik ganda `START-ADMIN-OBS.bat` (atau jalankan `npm start`).
   - Catat **IP LAN Server** yang muncul di layar terminal (contoh: `http://192.168.1.10:3456` atau **Hostname** `http://NAMA-PC-SERVER:3456`).
2. **PC / HP Admin Lain** *(operator skor, caster, pengumuman)*:
   - Buka browser ke **`http://<IP-LAN-SERVER>:3456`** (atau scan QR Code dari tombol **Hubungkan HP (QR)**).
   - Semua perubahan langsung sinkron realtime ke seluruh perangkat dan OBS.
3. **PC OBS Studio** *(boleh berbeda komputer dari PC Server & Admin)*:
   - Klik **+ (Add Source) → Browser**, atur **Width: `1920`**, **Height: `1080`**.
   - Masukkan URL menggunakan **IP LAN Server** (bukan `localhost` jika OBS berada di komputer berbeda!):
     - In-Game: `http://<IP-LAN-SERVER>:3456/overlay/ingame`
     - Waiting / Break: `http://<IP-LAN-SERVER>:3456/overlay/waiting`
     - Draft Pick / Banning: `http://<IP-LAN-SERVER>:3456/overlay/draft`
     - 5v5 Roster / Line-Up VS: `http://<IP-LAN-SERVER>:3456/overlay/roster`
     - Winner / Result: `http://<IP-LAN-SERVER>:3456/overlay/winner`
     - Lower Third & Ticker: `http://<IP-LAN-SERVER>:3456/overlay/lower-third`
     - Master All-in-One: `http://<IP-LAN-SERVER>:3456/overlay/master`
   - Anda bisa langsung menyalin URL LAN (atau memilih IP Ethernet / WiFi / Hostname) dari tab **⚙️ Profil Event & OBS URL**.
   - *(Gunakan `http://localhost:3456/...` hanya jika OBS dijalankan di komputer Server yang sama.)*

### Jika Komputer Lain Belum Bisa Terhubung (Windows Firewall)
Di **PC Server**, buka **Command Prompt / PowerShell (Run as Administrator)** lalu jalankan:
```powershell
netsh advfirewall firewall add rule name="OBS Live Admin (TCP 3456)" dir=in action=allow protocol=TCP localport=3456
```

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

### 3. Setelah `git pull` Selesai
1. Tutup jendela CMD server lama di PC Server, lalu jalankan ulang **`START-ADMIN-OBS.bat`** (atau `npm start`).
2. Refresh halaman Admin di semua PC/HP (`Ctrl + F5`).
3. Di PC OBS Studio: klik dua kali Browser Source → klik **Refresh cache of current page**.

> **Data Turnamen Tetap Aman**: File `data/store.json` dan folder `data/uploads/` (logo, template PNG/SVG/PSD, video) tidak akan tertimpa saat `git pull` karena dikecualikan di `.gitignore`. Untuk memindahkan data antar PC, gunakan tombol **Download Backup JSON** dan **Restore dari JSON** di tab **Profil Event & OBS URL**.
