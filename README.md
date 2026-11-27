GOJEK INSTANT PARKING VALIDATOR - TERMINAL LEUWIPANJANG
Final Android / QR langsung - param no=005 (25 Nov 2026)
===========================================================

RINGKASAN
- Pertahankan Google Sheet yang sekarang: Kartu, Transaksi, Rekap_Shift, Scan_Ditolak.
- Pertahankan 100 token yang sudah ada di kolom B tab Kartu.
- Jangan jalankan setupSystem lagi; versi ini tidak membutuhkan pembuatan token baru.
- QR BARU akan membuka: WEB_APP_URL?no=005&k=TOKEN_MILIK_KARTU
- Ground staff hanya menyerahkan kartu. Yang melakukan konfirmasi adalah petugas parkir.

PASANG VERSI INI
1. Backup dahulu Code.gs & Index.html yang sedang dipakai.
2. Buka Google Sheets lama > Extensions > Apps Script (project YANG SAMA).
3. Tempel SEMUA isi Code.gs dari paket ini menggantikan isi file Code.gs lama.
4. Tempel SEMUA isi Index.html dari paket ini menggantikan isi file Index.html lama.
   Nama HTML harus Index, bukan index ataupun Index.html.html.
5. Project Settings > Script Properties harus memiliki:
   STAFF_PIN = PIN petugas (jangan dibagikan)
   ADMIN_PIN = PIN admin yang BERBEDA
   WEB_APP_URL = URL Web App deployment /exec AKTIF persis seperti di browser,
                 tanpa ?mode=print atau parameter lainnya.
6. Klik Save.
7. Deploy > Manage deployments > klik pensil di deployment LAMA > Version: New version > Deploy.
   Pertahankan deployment yang sama, jangan membuat deployment baru jika tidak perlu.
8. Buka: WEB_APP_URL?mode=print. Isi ADMIN_PIN dan klik Muat 100 QR kartu.
9. Uji QR 001 & 005 BARU dari halaman ini sebelum produksi seluruh kartu.
10. Scan dari Android Camera / Google Lens -> klik URL -> muncul nomor kartu ->
    masukkan STAFF_PIN -> Konfirmasi keluar. Periksa tab Transaksi.

CARA MEMAKAI DI HP ANDROID
A) PALING ANDAL - LANGSUNG QR FISIK
   Buka Android Camera/Google Lens > arahkan ke kartu fisik > tap link QR.
   Web app langsung membuka validasi dengan nomor besar (tidak input URL/nomor).
   PIN petugas dan tombol konfirmasi tetap diperlukan agar scan oleh orang lain
   tidak otomatis tercatat sebagai gratis parkir.

B) MODE POS PARKIR / PIN SEKALI SELAMA HALAMAN DIBUKA
   Buka URL /exec tanpa parameter. Isi STAFF_PIN, tap Buka Kamera Android.
   Android biasanya membuka kamera native untuk memotret QR; aplikasi mencoba
   membaca QR dari foto secara lokal, lalu memvalidasinya otomatis. Ulangi.
   Fitur ini tergantung dukungan browser/Google Workspace. Jika foto gagal atau
   kamera tidak terbuka, pakai cara A (Camera/Google Lens di luar Web App).
   Ini bukan kamera LIVE berkelanjutan: Apps Script HTMLService membatasi getUserMedia.

TES AMAN
- /exec : harus tampil halaman pos parkir.
- /exec?no=005 : harus tampil halaman kartu 005, tetapi tanpa token validasi harus DITOLAK.
- QR baru : harus memakai ?no=005&k=<UUID> dan membuka kartu 005.
- Setelah satu klik sukses, tab Transaksi bertambah 1. Scan ulang <90 detik DITOLAK.
- Mode print tidak menambah Transaksi.
- Backup Sheet sebelum pengujian; uji transaksi nyata menambah rekap.

CATATAN KEAMANAN
- Token QR sulit ditebak tapi QR asli masih dapat difoto/disalin. Pastikan kartu
  fisik punya hologram anti-tamper dan petugas benar-benar menariknya kembali.
- Jangan bagikan screenshot QR, daftar token, file print, atau PIN ke publik.
- Jika QR tertentu bocor, gunakan rotateCardToken dari Apps Script sebagai admin,
  lalu cetak ulang label QR kartu itu; QR lama akan invalid.
- Jangan memberikan akses edit Google Sheets ke petugas bila tidak perlu.
- Kontrol akses deployment harus sesuai kebijakan IT/Google Workspace Gojek.
- Jika petugas parkir tidak memiliki akun Gojek, akses domain-only mungkin tidak cukup.

CATATAN RANCANGAN
- Scan valid dihitung sebagai 1 penggunaan kartu, bukan bukti independen bahwa
  transaksi Gojek Instant terjadi. Ground staff tetap harus membagikan kartu
  hanya setelah pairing berhasil. Proses kartu fisik dan rekap akhir shift
  tetap perlu kontrol terhadap kartu hilang/dipakai tidak semestinya.
- Pastikan label 001-100 dalam hasil print menampilkan nomor berurutan jika dilihat
  sesuai urutan grid; lebar layar dan layout 4 kolom bisa mengubah posisi visual.

VALIDASI TEKNIS
Sintaks server/client dan fungsi format URL / QR parsing telah diuji lokal.
Koneksi ke akun Gojek, kamera Android, izin browser, dan Google Sheets asli
hanya bisa diverifikasi dengan test perangkat di lokasi.
