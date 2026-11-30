# DOKUMENTASI SISTEM VALIDASI PARKIR GOJEK INSTANT
**Lokasi Implementasi:** Terminal Leuwipanjang  
**Versi Sistem:** 2.0 (High-Performance Live QR Scanner & Google Sheets REST API)  
**Status:** Produksi / Berjalan Lancar  

---

## 1. RINGKASAN EKSEKUTIF & ALUR BISNIS

Sistem ini dirancang khusus untuk memvalidasi fasilitas **Gratis Parkir** bagi mitra driver Gojek yang menjemput penumpang di dalam area terminal (Gojek Instant) secara cepat, aman, dan tanpa biaya operasional server (Rp 0).

```
[ Driver Masuk Terminal ]
          │
          ▼
[ Lobi Terminal: Jemput Penumpang ]
          │ Ground staff menyerahkan kartu antrean parkir fisik
          ▼
[ Driver Menuju Pos Keluar Parkir ]
          │ Driver menunjukkan kartu fisik ke petugas parkir
          ▼
[ Pos Parkir: Pemindaian QR ]
          │ Petugas mengarahkan kamera HP ke QR (Live Scanner 60 FPS)
          │ Sistem membaca token kartu & memvalidasi ke server
          ▼
[ Validasi Otomatis (Timestamp & Cooldown) ]
     ┌────┴─────────────────────────────┐
     ▼                                  ▼
[ VALID — HIJAU ]              [ DITOLAK — MERAH ]
• Gratis parkir disetujui      • Alasan: Duplikat <90 detik / QR Palsu
• Transaksi & shift tercatat   • Kartu wajib diperiksa fisik
• Petugas ambil kartu fisik
     │
     ▼
[ Driver Keluar Menuju Tujuan ]
```

### Karakteristik Utama Kartu & QR:
1. **Kartu Fisik Reusable (001–100):** 100 kartu fisik unik yang dapat dipakai berulang-ulang tanpa perlu mencetak QR baru setiap kali mobil keluar.
2. **Keamanan Berbasis Token UUID:** URL di dalam QR bukan sekadar nomor kartu, melainkan token rahasia 36-karakter: `https://.../exec?no=024&k=c8a6f4e1-....` yang tidak bisa ditebak.
3. **Validasi Berdasarkan Waktu (*Timestamp*):** Setiap scan langsung mencatat waktu persis (WIB). Dilengkapi pengaman *Duplicate Window* (90 detik) untuk mencegah kecurangan *double-scan*.
4. **Otentikasi PIN Petugas:** Petugas jaga wajib login PIN sekali di awal shift.

---

## 2. ARSITEKTUR TEKNOLOGI (TECH STACK)

Sistem menggunakan arsitektur **Decoupled Client-Serverless** (Frontend mandiri yang berkomunikasi via REST API ke Google Apps Script):

```
┌────────────────────────────────────────────────────────┐
│                   FRONTEND CLIENT                      │
│            (Di-host di GitHub Pages / Web)             │
│                                                        │
│  • Framework: Tailwind CSS (Mobile-First Dashboard)    │
│  • Scanner Engine: html5-qrcode (Live Video 60 FPS)   │
│  • Audio/Haptic: Web Audio API (Chime) & Vibrate API   │
│  • State: LocalStorage (API Config) & Session (PIN)   │
└───────────────────────────┬────────────────────────────┘
                            │ HTTPS GET / POST (CORS-Safe)
                            ▼
┌────────────────────────────────────────────────────────┐
│                   BACKEND & DATABASE                   │
│           (Google Cloud / Google Workspace)            │
│                                                        │
│  • Backend Engine: Google Apps Script (V8 Engine)      │
│  • API Endpoints: doGet() & doPost()                   │
│  • Concurrency: LockService (Anti Race-Condition)      │
│  • Database Engine: Google Sheets (Spreadsheet)        │
│    - Tab Kartu (Master Data 100 Token)                 │
│    - Tab Transaksi (Event Log Real-time)               │
│    - Tab Rekap_Shift (Agregasi Otomatis)               │
│    - Tab Scan_Ditolak (Audit Log Keamanan)             │
└────────────────────────────────────────────────────────┘
```

### Rincian Teknologi:
| Komponen | Teknologi | Alasan Pemilihan |
| :--- | :--- | :--- |
| **Hosting Frontend** | GitHub Pages (HTTPS) | Bebas pembatasan *iframe*, izin kamera Android bekerja 100% mulus, gratis selamanya. |
| **Styling UI/UX** | Tailwind CSS CDN | Desain modern ala Laravel/SaaS, responsif untuk layar HP, kontras tinggi di pos luar ruangan. |
| **Engine Kamera** | `html5-qrcode` v2.3.8 | Pemindaian video berkelanjutan (*continuous streaming*), auto-focus cepat (< 100 ms), tanpa jepret manual. |
| **Feedback Petugas** | Web Audio API & Navigator Vibrate | Menghasilkan nada *chime* sukses dan getar HP tanpa perlu memuat file MP3 eksternal. |
| **Backend API** | Google Apps Script (GAS) | Berjalan di infrastruktur Google, tanpa biaya server, terhubung langsung ke Google Sheets. |
| **Database** | Google Sheets | Transparan, mudah diaudit oleh tim operasional Gojek, mudah diekspor ke Excel/PDF. |

---

## 3. STRUKTUR DATABASE (GOOGLE SHEETS)

Spreadsheet terdiri dari 4 lembar kerja (*sheet*) otomatis:

### 1. Tab `Kartu` (Master Kartu Fisik)
Menyimpan status dan token keamanan untuk 100 kartu.
- **Kolom A (`Nomor Kartu`):** Format teks `001` s/d `100`.
- **Kolom B (`Token QR (RAHASIA)`):** UUID unik 36-karakter per kartu.
- **Kolom C (`Terakhir Keluar`):** Timestamp validasi terakhir (format `dd mmm yyyy HH:mm:ss`).
- **Kolom D (`Jumlah Dipakai`):** Total frekuensi kartu ini telah digunakan sejak awal.

### 2. Tab `Transaksi` (Log Validasi Real-Time)
Mencatat setiap mobil yang sukses mendapatkan gratis parkir (1 baris per mobil).
- **Kolom A (`Waktu Validasi`):** Waktu transaksi tercatat di server.
- **Kolom B (`Tanggal Shift`):** Tanggal shift kerja (`YYYY-MM-DD`).
- **Kolom C (`Shift`):** Pembagian otomatis: `Pagi (06-14)`, `Siang (14-22)`, `Malam (22-06)`.
- **Kolom D (`Nomor Kartu`):** Nomor kartu yang divalidasi.
- **Kolom E (`Sumber`):** Identitas pemindai (`Live Scanner (GitHub Pages)`).

### 3. Tab `Rekap_Shift` (Agregasi Data Operasional)
Digunakan supervisor untuk melihat total penggunaan per shift tanpa perlu menghitung manual.
- **Kolom A (`Tanggal Shift`):** Tanggal shift.
- **Kolom B (`Shift`):** Nama shift.
- **Kolom C (`Total Gratis Parkir`):** Total akumulasi mobil yang tervalidasi pada shift tersebut.
- **Kolom D (`Update Terakhir`):** Waktu terakhir data diperbarui.

### 4. Tab `Scan_Ditolak` (Audit Keamanan)
Mencatat seluruh anomali atau percobaan manipulasi:
- **Kolom A (`Waktu`):** Waktu penolakan.
- **Kolom B (`Nomor Kartu`):** Nomor kartu terkait (atau `-`).
- **Kolom C (`Alasan`):** `SCAN ULANG < 90 DETIK`, `TOKEN TIDAK SESUAI`, `PIN SALAH`, atau `FORMAT QR TIDAK DIKENAL`.
- **Kolom D (`Sumber`):** Sumber pemindaian.

---

## 4. PENJELASAN KODE SUMBER (SOURCE CODE)

### A. Backend (`Code.gs`)
File backend bertanggung jawab atas seluruh logika bisnis dan API data:
- **`setupSystem()`**: Fungsi instalasi satu kali. Membangun struktur 4 sheet, memformat kolom teks, dan meng-generate 100 token UUID unik jika belum ada.
- **`verifyStaffPin(pin)`**: Memverifikasi kecocokan PIN petugas terhadap `STAFF_PIN` di Script Properties.
- **`validateExit(rawQr, staffPin, source)`**: 
  - Memeriksa otentikasi PIN.
  - Mem-parsing URL parameter `no` dan `k` dari QR.
  - Memasang `LockService` (mengunci thread selama 10 detik agar dua scan bersamaan tidak bentrok).
  - Mengecek apakah token cocok dengan sheet `Kartu`.
  - Mengecek selisih waktu (`DUPLICATE_WINDOW_SECONDS = 90`). Jika di-scan ulang dalam < 90 detik, otomatis ditolak.
  - Menulis log ke sheet `Transaksi`, meng-update `Kartu`, dan meng-update agregat di `Rekap_Shift`.
- **`doGet(e)` & `doPost(e)`**:
  - Menerima request HTTP dari frontend GitHub Pages.
  - Mengembalikan format JSON yang aman dari CORS (`redirect: follow`).
- **`getPrintData(adminPin)`**: Menyiapkan data 100 kartu dan link QR untuk dirender pada mode cetak.

### B. Frontend (`index.html`)
File aplikasi antarmuka petugas di pos:
- **Inisialisasi Kamera `html5-qrcode`**:
  ```javascript
  html5QrCode = new Html5Qrcode("reader");
  await html5QrCode.start(
    { facingMode: "environment" },
    { fps: 15, qrbox: { width: 220, height: 220 } },
    onScanSuccess, onScanFailure
  );
  ```
- **Login Sesi Shift**: Petugas hanya menginputkan PIN satu kali saat mulai tugas. Sesi disimpan di memori variabel JS sehingga tidak mengganggu kecepatan scan mobil antre.
- **Auto-Cooldown & Audio/Haptic Feedback**:
  - Begitu QR masuk ke kotak hijau, langsung memicu suara nada tinggi (880Hz -> 1320Hz) dan getar 120ms.
  - Kamera otomatis memberi jeda 2.2 detik agar kartu yang sama tidak ter-scan dua kali oleh petugas saat menarik kartu fisik.

---

## 5. PANDUAN LENGKAP SETUP DARI NOL (HOW-TO SETUP)

### Langkah 1: Persiapan Google Sheet & Apps Script
1. Buat Spreadsheet baru di Google Drive (atau buka Sheet eksisting Anda).
2. Klik menu **Extensions (Ekstensi)** > **Apps Script**.
3. Hapus seluruh isi `Code.gs` bawaan, lalu tempel isi dari file **`Code.gs`** project ini.
4. Masuk ke **Project Settings (ikon gerigi ⚙️)** > **Script properties**, tambahkan:
   - `STAFF_PIN` = `123456` *(PIN petugas jaga pos)*
   - `ADMIN_PIN` = `987654` *(PIN administrator/supervisor)*
5. Kembali ke editor koding, pilih fungsi **`setupSystem`** di bar atas > klik **Run**.
   - Berikan izin otorisasi Google (*Review permissions* > *Advanced* > *Allow*).
   - Tunggu hingga selesai. 4 sheet otomatis terbuat lengkap dengan 100 kartu unik.
6. Deploy sebagai Web App API:
   - Klik tombol **Deploy** di pojok kanan atas > **New deployment**.
   - Klik gerigi *Select type* > pilih **Web app**.
   - Description: `API Scanner v2`
   - Execute as: **`Me (email Anda)`**
   - Who has access: **`Anyone`** *(Wajib 'Anyone' agar frontend GitHub bisa menghubungi API)*.
   - Klik **Deploy** dan salin **Web app URL** yang berakhiran `/exec`.
7. Tambahkan property ke-3 di Script Properties:
   - `WEB_APP_URL` = *(Tempel Web app URL tadi)*.

### Langkah 2: Setup Frontend di GitHub Pages
1. Buat repository baru di [GitHub.com](https://github.com) (misal: `parking-scanner`), set ke **Public**.
2. Upload file **`index.html`** dari project ini langsung di root repository.
3. Masuk ke **Settings** repository > menu **Pages** di sebelah kiri.
4. Pada bagian *Build and deployment*, pilih Branch **`main`** (folder `/root`) > klik **Save**.
5. Tunggu 1–2 menit hingga muncul link: `https://<username>.github.io/<repo-name>/`.

---

## 6. PANDUAN OPERASIONAL LAPANGAN (SOP)

### SOP 1: Mencetak & Ekspor 100 Kartu QR (Administrator — PDF & PNG)
1. **Akses Panel Admin:**
   - Melalui link Web App Google Apps Script: `https://script.google.com/.../exec?mode=print`
   - Atau buka aplikasi GitHub Pages lalu klik tombol **`Admin QR`** di pojok kanan atas.
2. Masukkan **`ADMIN_PIN`** Anda > Klik **Buka Panel Cetak QR**.
3. Layar akan menampilkan 100 kartu berurutan (001 s/d 100) lengkap dengan QR Code berkualitas tinggi.
4. **Pilihan Cetak & Ekspor (PDF & PNG):**
   - **Simpan / Cetak PDF (Semua):** Klik tombol **`Cetak / Simpan PDF`** (atau `Ctrl + P`). Otomatis terformat 4 kolom per lembar A4, dilengkapi garis potong (*cut lines*) untuk cetak stiker kartu atau simpan sebagai file PDF.
   - **Unduh PNG Satuan per Kartu:**
     - Klik **`Unduh PNG Label`** pada kartu yang diinginkan: Menghasilkan gambar PNG label kartu lengkap siap cetak/laminasi (Header Gojek, nomor kartu besar, QR code, dan bingkai).
     - Klik **`Unduh PNG QR Saja`**: Menghasilkan gambar PNG QR Code murni beresolusi tinggi dengan *quiet zone* putih, siap dimasukkan ke template desain Adobe Illustrator (`.ai`) atau Photoshop (`.psd`).
   - **Unduh Semua PNG Sekaligus (.ZIP):** Klik tombol **`Unduh Semua PNG (.ZIP)`**. Sistem akan mengompres ke-100 QR Code kartu ke dalam 1 file ZIP dalam hitungan detik.
   - **Pengaturan Resolusi Gambar PNG:** Anda dapat memilih resolusi gambar:
     - `HD — 600 px`: Rekomendasi stiker & kartu PVC.
     - `Ultra HD — 1000 px`: Kebutuhan percetakan presisi tinggi / mockup desain.
     - `Standar — 300 px`: File ringan untuk pengiriman cepat via chat.

### SOP 2: Petugas Jaga Pos Keluar Terminal
1. Buka link GitHub Pages di HP pos parkir: `https://<username>.github.io/<repo-name>/`.
2. Jika baru pertama kali dibuka di HP tersebut, masukkan URL Web App Apps Script sekali saja di menu pengaturan (ikon gerigi).
3. **Mulai Shift:** Masukkan PIN Petugas (misal: `123456`) > Klik **Buka Scanner Live**.
4. Kamera video live akan langsung aktif dengan kotak bidik hijau.
5. **Saat Mobil Driver Keluar:**
   - Minta kartu fisik antrean parkir dari driver.
   - Arahkan kartu ke kamera HP.
   - **BEEP!** Muncul kartu hijau: `KARTU #005 VALID — GRATIS PARKIR`.
   - Simpan kartu fisik ke kotak kartu pos parkir.
   - Persilakan driver melanjutkan perjalanan.
6. **Selesai Shift:** Klik tombol merah **`✕ Akhiri Shift`** di bagian bawah.

---

## 7. TROUBLESHOOTING KENDALA LAPANGAN

| Kendala | Penyebab | Solusi |
| :--- | :--- | :--- |
| **Pesan Android: "Situs ini tidak dapat meminta izin Anda. Tutup balon atau overlay..."** | Ada aplikasi perekam layar (*screen recorder*), *chat head* Messenger, atau widget melayang di layar HP. Fitur keamanan Android memblokir dialog izin. | Geser/tarik balon mengambang tersebut ke bawah (ke tanda silang ✕) untuk menutupnya, lalu klik tombol **Coba lagi**. |
| **Muncul pesan: "Failed to fetch" saat login PIN** | Pengaturan hak akses deployment Web App masih *"Only myself"* sehingga diblokir CORS oleh Google. | Buka Apps Script > *Manage deployments* > edit > ubah **Who has access** menjadi **`Anyone`** > pilih *New version* > *Deploy*. |
| **Muncul status merah: "SUDAH DISCAN BARU SAJA"** | Kartu yang sama di-scan dua kali dalam selang waktu kurang dari 90 detik. | Sistem sengaja menolak agar tidak terjadi duplikasi gratis parkir. Pastikan driver tidak menggunakan kartu yang sama secara berulang tanpa proses lobi. |
| **Kamera terasa lambat fokus pada malam hari** | Kurang pencahayaan di area pos keluar. | Pastikan lampu pos keluar menyala terang, atau dekatkan kartu sekitar 15–20 cm tegak lurus di depan kamera. |
| **Ada kartu fisik yang hilang / rusak** | Kartu hilang di tangan driver atau rusak fisik. | Buka Apps Script, jalankan fungsi `rotateCardToken("024", ADMIN_PIN)` untuk mematikan token lama kartu tersebut dan membuat token baru, lalu cetak ulang kartu nomor 024 saja. |
