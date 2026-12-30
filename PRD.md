---
judul: PRD Aplikasi Keuangan Yayasan Al-Ikhlas Taman Sari Bogor
versi: 1.2
tanggal: 2026-12-30
pembaca: AI coding agent dan developer
bahasa_antarmuka: Indonesia
bahasa_kode: nama tabel, kolom, fungsi basis data, dan rute memakai Bahasa Indonesia
stack: Next.js (App Router, JavaScript) di Vercel; Supabase (PostgreSQL, Auth, Storage, Edge Functions, Cron); Resend; Web Push
lingkup_sekarang: Tahap 1 saja (bagian 7 dan 12)
---

# PRD Aplikasi Keuangan Yayasan Al-Ikhlas

## 0. Instruksi untuk AI

Baca seluruh dokumen ini sebelum menulis kode.

1. Kerjakan tugas di bagian 12 satu per satu dan berurutan. Selesaikan "Selesai bila" sebelum lanjut.
2. Kerjakan **Tahap 1 saja**. Bagian 13 (Tahap 2) hanya konteks agar rancangan data tidak menutup jalan.
3. Kata **WAJIB** dan **DILARANG** adalah aturan mutlak. Kata **sebaiknya** boleh diganti dengan alasan tertulis.
4. Jika dua bagian bertentangan, urutan prioritasnya: bagian 3 (hak akses), 6 (aturan uang), 5 (data), 7 (kebutuhan), 8 (tampilan). Laporkan pertentangan itu kepada pengguna.
5. Jika ada yang tidak tertulis, periksa bagian 14 (asumsi) dan 15 (pertanyaan terbuka). Jika tetap tidak ada, tanyakan. DILARANG mengarang aturan keuangan.
6. DILARANG menambah fitur, tabel, atau layanan berbayar di luar dokumen ini.
7. Sebut kode kebutuhan (misalnya `FR-4.4`) di pesan commit dan nama pengujian.
8. Gunakan versi stabil terbaru setiap pustaka saat proyek dibuat, dan baca dokumentasi resminya. Jangan mengandalkan ingatan untuk API Next.js dan Supabase.

Larangan yang paling sering dilanggar:

- DILARANG mematikan RLS atau membuat aturan `using (true)` pada tabel transaksi agar kode "jalan".
- DILARANG menaruh kunci rahasia Supabase, Resend, atau VAPID di Vercel, di kode frontend, atau di variabel berawalan `NEXT_PUBLIC_`.
- DILARANG mengubah saldo secara langsung. Saldo selalu hasil penjumlahan mutasi.
- DILARANG menghapus transaksi yang sudah diverifikasi atau dicairkan.
- DILARANG memakai menu hamburger atau drawer.

## 1. Ringkasan produk

Aplikasi web internal pengurus yayasan untuk mencatat uang masuk, mengajukan dan menyetujui uang keluar, memantau rekening, dan membuat laporan. Setiap divisi hanya melihat datanya sendiri. Pengurus inti melihat semuanya. Dipakai terutama dari HP dan dapat dipasang sebagai PWA.

**Ukuran keberhasilan**

- 100% pengeluaran memiliki bukti dan jejak persetujuan.
- Laporan bulanan per divisi siap paling lambat 5 hari kerja setelah bulan berakhir.
- Tidak ada kebocoran data antar divisi lewat jalur apa pun.

**Di luar lingkup**

- Memindahkan uang di bank. Aplikasi hanya mencatat.
- Pembayaran online, penggajian, dan tagihan SPP per siswa.
- Aplikasi di Play Store atau App Store.
- Inventaris aset lengkap.

## 2. Istilah

| Istilah | Arti |
| --- | --- |
| Divisi | Bidang dalam struktur yayasan. Setiap transaksi memiliki tepat satu divisi |
| Unit | Bagian di bawah divisi, misalnya TK dan SD di bawah Pendidikan |
| Pembukuan terpisah | Penanda pada unit yang memiliki rekening dan laporan sendiri: TK, SD, Pesantren, SMP |
| Pemilik dana | `(id_divisi, id_unit)` bila unitnya berpembukuan terpisah, selain itu `(id_divisi, null)` |
| Pengurus inti | Bendahara, Ketua, Dewan Pengawas. Melihat semua transaksi |
| Jenis dana | Asal dan sifat uang: tidak terikat, terikat, atau titipan |
| Dana terikat | Hanya boleh dipakai untuk tujuan yang ditentukan pemberi |
| Titipan | Uang milik orang lain yang dikelola yayasan. Bukan pendapatan |
| GEBU | Nama infaq rutin yayasan. Diperlakukan seperti infaq biasa, tanpa data komitmen peserta |
| Pengajuan | Permintaan mengeluarkan uang |
| Uang muka | Uang diberikan sebelum kegiatan dan dipertanggungjawabkan lewat LPJ |
| LPJ | Laporan pertanggungjawaban uang muka |
| Batas Ketua | Nilai pengajuan yang bila terlampaui memerlukan persetujuan Ketua. Awalnya Rp2.000.000 |
| ZIS | Zakat, infaq, sedekah |

## 3. Hak akses

### 3.1 Divisi dan unit awal

| kode | Divisi | Unit |
| --- | --- | --- |
| `DKM` | Keagamaan (DKM) | Ibadah; Dakwah & Taklim; Tarbiyah |
| `PDK` | Pendidikan | TK*; SD*; Pesantren*; SMP* (dibuat nonaktif) |
| `SOS` | Sosial Masyarakat (Sosmas) | Kemanusiaan; Ukhuwah; ZIS; Kesehatan |
| `SAR` | Sarana & Prasarana (Sarpras) | Kebersihan; Perawatan; Aset |
| `EKO` | Ekonomi | Satu unit per usaha binaan, ditambah admin |
| `UMU` | Sekretariat & Umum | Tanpa unit |

Tanda * berarti `pembukuan_terpisah = true`.

### 3.2 Peran

Peran diberikan lewat tabel `penugasan`. Satu orang boleh memiliki beberapa penugasan. Penugasan hanya berlaku di antara `mulai` dan `berakhir`.

| `peran` | Cakupan data | Boleh | DILARANG |
| --- | --- | --- | --- |
| `staf` | Divisi, atau satu unit bila `id_unit` terisi | Input penerimaan, pengajuan, LPJ | Menyetujui |
| `panitia` | Satu program (`id_program`) selama program belum ditutup | Input penerimaan, pengajuan, LPJ program itu | Menyetujui, melihat program lain |
| `kepala` | Semua unit di divisinya | Semua tugas staf, menyetujui pengajuan divisinya | Mencairkan |
| `sekretaris` | Divisi `UMU` | Sama seperti `kepala` untuk `UMU` | Mencairkan |
| `bendahara` | Semua | Verifikasi penerimaan, memeriksa dan mencairkan pengajuan, memeriksa LPJ, data master, kas dan bank | Menyetujui pengajuannya sendiri, mengubah Batas Ketua |
| `ketua` | Semua | Menyetujui pengajuan di atas batas, alokasi dana, mengubah Batas Ketua | Input atau mengubah transaksi |
| `pengawas` | Semua, termasuk jejak audit | Membaca | Mengubah apa pun |
| `pembina` | Hanya angka gabungan, tanpa baris transaksi | Membaca laporan gabungan | Membuka transaksi, mengubah apa pun |
| `admin` | Pengguna, divisi, unit, penugasan. Tidak melihat transaksi | Mengelola pengguna dan struktur | Input atau menyetujui transaksi, mengubah penugasannya sendiri |

### 3.3 Aturan akses

- **AK-1** WAJIB: semua tabel di skema `public` memiliki RLS aktif. Tabel tanpa aturan berarti tertutup.
- **AK-2** WAJIB: data di luar cakupan tidak terkirim sama sekali. Membuka alamat milik divisi lain menampilkan "Data tidak ditemukan", bukan "Akses ditolak".
- **AK-3** Aturan yang sama berlaku untuk daftar, pencarian, dashboard, ekspor, lampiran, dan notifikasi.
- **AK-4** WAJIB: setiap aturan RLS dan setiap fungsi memanggil `sesi_sah()`. Fungsi ini memeriksa `pengguna.aktif = true` dan, untuk pemilik peran `bendahara`, `ketua`, atau `admin`, bahwa sesi sudah lolos OTP. Alasannya: token login Supabase tetap berlaku sampai habis masanya walaupun akun sudah dinonaktifkan.
- **AK-5** Staf TK tidak boleh mengetahui nama, saldo, atau mutasi rekening SD dan Pesantren. Hal yang sama berlaku untuk semua unit berpembukuan terpisah.
- **AK-6** Tidak ada yang boleh menyetujui pengajuannya sendiri, apa pun kombinasi perannya.
- **AK-7** Nomor rekening penerima pembayaran hanya tampil penuh untuk `bendahara`. Pengguna lain melihat empat digit terakhir.
- **AK-8** Identitas dan nomor HP donatur hanya terlihat oleh `bendahara`, `ketua`, `pengawas`, dan divisi penerima donasinya.
- **AK-9** Pendelegasian dilakukan dengan penugasan sementara bertanggal, bukan dengan berbagi akun.
- **AK-10** Frontend boleh menyembunyikan tombol, tetapi keamanan tidak boleh bergantung padanya.

### 3.4 Fungsi bantu RLS

Fungsi berikut `stable security definer` dengan `search_path` terkunci. Panggil di aturan RLS dalam bentuk `(select fungsi())` agar dihitung sekali per kueri, bukan per baris.

| Fungsi | Hasil |
| --- | --- |
| `sesi_sah()` | `boolean`, lihat AK-4 |
| `punya_peran(peran[])` | `boolean`, penugasan aktif hari ini |
| `lihat_semua()` | `true` untuk `bendahara`, `ketua`, `pengawas` |
| `divisi_penuh()` | `uuid[]` divisi dari `kepala`, `sekretaris`, dan `staf` tanpa unit |
| `unit_terbatas()` | `uuid[]` unit dari `staf` yang memiliki `id_unit` |
| `program_panitia()` | `uuid[]` program dari `panitia` yang belum ditutup |

Pola aturan baca untuk tabel transaksi:

```sql
(select sesi_sah()) and (
  (select lihat_semua())
  or id_divisi  = any ((select divisi_penuh())::uuid[])
  or id_unit    = any ((select unit_terbatas())::uuid[])
  or id_program = any ((select program_panitia())::uuid[])
)
```

Untuk tabel yang tidak memiliki salah satu kolom itu (misalnya `mutasi_kas` tanpa `id_program`), hapus baris yang bersangkutan. Panitia karena itu tidak melihat `mutasi_kas`.

### 3.5 Akses baca tabel lain

| Tabel | Yang boleh membaca |
| --- | --- |
| `divisi`, `unit`, `jenis_dana`, `kategori`, `akun`, `pengaturan` | Semua pengguna dengan `sesi_sah()` |
| `program` | Pola 3.4, dengan `id` program untuk panitia |
| `rekening`, `hitung_kas`, `mutasi_bank_impor`, `rekonsiliasi` | Pola 3.4 berdasarkan pemilik rekening, tanpa panitia |
| `rincian_pengajuan`, `persetujuan`, `lpj`, `rincian_lpj`, `hitung_kotak_infaq` | Mengikuti baris induknya |
| `alokasi_dana`, `pemindahan_kas` | Pengurus inti. Divisi melihat sisinya lewat `mutasi_kas` |
| `penerima_pembayaran` | Semua yang boleh input, tanpa kolom `nomor_rekening`. Kolom itu dibaca bendahara lewat `nomor_rekening_penuh(id)` |
| `pengguna`, `penugasan` | Admin, dan setiap orang untuk barisnya sendiri |
| `nama_pengguna` (view berisi `id` dan `nama`) | Semua pengguna dengan `sesi_sah()`, untuk linimasa dan pilihan panitia. View ini pengecualian AR-2 |
| `notifikasi`, `langganan_notifikasi` | Pemiliknya saja |
| `jejak_audit` | Ketua dan pengawas |
| `kode_otp`, `perangkat_terverifikasi`, `sesi_lolos_otp`, `email_terkirim`, `nomor_urut` | Tidak ada. Hanya fungsi dan Edge Functions |

## 4. Arsitektur

```
HP / laptop (PWA)
  |-- file tampilan ----------> Vercel (Next.js, tanpa data keuangan, tanpa kunci rahasia)
  |-- data, login, foto ------> Supabase (Auth, PostgreSQL + RLS, Storage)
                                   |-- Edge Functions --> Resend (OTP, email)
                                   |                 \--> Web Push (notifikasi HP)
                                   \-- Cron (pengingat harian)
GitHub Actions (tiap malam) --> salinan terenkripsi --> Google Drive yayasan
```

- **AR-1** WAJIB: data keuangan dan foto mengalir langsung antara browser dan Supabase. DILARANG mengambil data keuangan di Server Component, Server Action, Route Handler, middleware, atau saat build. Halaman data memakai Client Component dengan `@supabase/supabase-js`.
- **AR-2** Baca data boleh langsung lewat tabel atau view dengan RLS. View WAJIB dibuat dengan `security_invoker = true`.
- **AR-3** WAJIB: semua perubahan status, pencairan, penomoran, dan mutasi hanya lewat fungsi basis data di bagian 6.4, dipanggil dengan `supabase.rpc()`. Satu fungsi adalah satu transaksi basis data.
- **AR-4** Peran `authenticated` tidak memiliki izin `insert`, `update`, atau `delete` langsung pada tabel mutasi, persetujuan, nomor urut, dan jejak audit.
- **AR-5** Kunci rahasia Supabase melewati RLS, jadi hanya dipakai di Edge Functions dan cadangan malam di GitHub Actions.
- **AR-6** Redis dan server backend terpisah tidak dipakai.

### 4.1 Diagram komponen

Setiap permintaan data melewati tiga pemeriksaan: (1) `apikey` di API Gateway, (2) signature dan `exp` JWT di PostgREST, (3) RLS di PostgreSQL. Fungsi RPC melewati RLS, jadi WAJIB memeriksa `sesi_sah()` dan hak pemanggil sendiri.

```mermaid
flowchart TB
  subgraph CLIENT["Client"]
    PWA["Next.js PWA: supabase-js"]
    LOKAL["Local storage: JWT, draft di IndexedDB"]
    SW["Service Worker: cache app shell"]
  end
  VERCEL["Vercel CDN: static assets only"] --> PWA
  subgraph SB["Supabase"]
    GW["1. API Gateway: validasi apikey"]
    AUTH["Supabase Auth: password grant, JWT 10m + refresh"]
    REST["2. PostgREST: verifikasi JWT (signature, exp)"]
    STORAGE["Storage: private bucket + RLS, signed URL 60s"]
    EDGE["Edge Functions: OTP, Auth email hook, push sender, Auth Admin API. Pegang secret key"]
    CRON["pg_cron: per menit + harian"]
    subgraph PG["PostgreSQL"]
      RLS["3. RLS: sesi_sah, divisi, unit, program"]
      RPC["RPC: SECURITY DEFINER, advisory lock"]
      LEDGER["Ledger append-only: mutasi_kas, mutasi_dana"]
      TABEL["Tabel transaksi dan master"]
      AUDIT["Audit log: trigger, read-only"]
    end
  end
  PWA <-->|HTTPS: apikey + Bearer JWT| GW
  GW --> AUTH
  GW --> REST
  GW --> STORAGE
  GW --> EDGE
  REST -->|select| RLS
  RLS --> TABEL
  RLS --> LEDGER
  REST -->|rpc| RPC
  RPC --> TABEL
  RPC --> LEDGER
  TABEL -->|trigger| AUDIT
  STORAGE --> RLS
  EDGE -->|secret key| TABEL
  CRON --> EDGE
  EDGE --> RESEND["Resend: REST API"]
  EDGE --> PUSH["Web Push: VAPID"]
  PG --> GH["GitHub Actions: pg_dump + encrypt"]
  STORAGE -->|secret key| GH
  GH --> GD["Google Drive: backup 01.00 WIB"]
```

### 4.2 Alur login dan token

```mermaid
sequenceDiagram
  participant HP as HP pengurus
  participant AU as Supabase Auth
  participant EF as Edge Functions
  participant RS as Resend
  participant DB as PostgREST dan PostgreSQL
  HP->>AU: email, kata sandi
  AU-->>HP: token akses (10 menit), token penyegar
  opt Peran bendahara, ketua, atau admin
    alt Token perangkat masih berlaku
      HP->>EF: verifikasi-otp dengan token perangkat
    else Perangkat baru
      HP->>EF: kirim-otp
      EF->>DB: simpan hash OTP (5 menit)
      EF->>RS: kirim kode
      RS-->>HP: email enam angka
      HP->>EF: verifikasi-otp dengan kode
      EF-->>HP: token perangkat (7 hari)
    end
    EF->>DB: isi sesi_lolos_otp untuk session_id
  end
  HP->>DB: minta data dengan token akses
  DB->>DB: sesi_sah() lalu pola cakupan RLS
  DB-->>HP: hanya baris dalam cakupan
  loop Selama aplikasi dipakai
    HP->>AU: token penyegar
    AU-->>HP: token akses baru, session_id tetap
  end
```

| Token | Umur | Lokasi | Kegunaan |
| --- | --- | --- | --- |
| Token akses (JWT) | 10 menit | Penyimpanan browser | Identitas di setiap permintaan |
| Token penyegar | Sampai keluar | Penyimpanan browser | Meminta token akses baru |
| Kode OTP | 5 menit, sekali pakai | `kode_otp` sebagai hash | Login perangkat baru |
| Token perangkat | 7 hari | Browser, hash di `perangkat_terverifikasi` | Melewati OTP di perangkat yang sama |
| Tautan foto | 60 detik | Tidak disimpan | Membuka lampiran |

### 4.3 Variabel lingkungan

| Variabel | Lokasi |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Vercel |
| `RESEND_API_KEY`, `EMAIL_PENGIRIM` | Supabase Edge Functions |
| `VAPID_PRIVATE_KEY`, `APP_URL`, `RAHASIA_CADANGAN` | Supabase Edge Functions |
| `DATABASE_URL`, `KUNCI_CADANGAN`, `RAHASIA_CADANGAN`, kredensial Google Drive, kunci rahasia Supabase untuk menyalin Storage | GitHub Actions |

### 4.4 Batas paket gratis (dicek 30 Desember 2026)

| Layanan | Batas | Konsekuensi rancangan |
| --- | --- | --- |
| Resend | 100 email per hari, 3.000 per bulan | Notifikasi utama lewat Web Push. Lihat FR-7.6 |
| Supabase basis data | 500 MB | DILARANG menyimpan file di tabel |
| Supabase Storage | 1 GB | Foto diperkecil di HP menjadi sekitar 300 KB sebelum dikirim |
| Supabase cadangan | Tidak ada | Cadangan sendiri, lihat NF-5 |
| Supabase jeda | Berhenti setelah seminggu tanpa aktivitas | Admin diberi tahu bila cadangan malam gagal |
| Supabase sesi | Batas waktu tidak aktif hanya di paket berbayar | Dijalankan aplikasi, lihat FR-1.7 |
| Vercel Hobby | Hanya nonkomersial | Lihat Q-2 |

### 4.5 Susunan folder

```
src/app/(masuk)/...            halaman masuk dan OTP
src/app/(aplikasi)/...         halaman setelah masuk
src/components/                komponen tampilan
src/lib/supabase.js            satu klien Supabase untuk browser
src/lib/format.js              formatRupiah, formatTanggal
src/lib/draf-offline.js        draf di IndexedDB
public/sw.js                   service worker
supabase/migrations/           struktur tabel, RLS, fungsi
supabase/functions/            Edge Functions
supabase/seed.sql              data awal
tests/db/                      pengujian RLS dan fungsi
tests/e2e/                     pengujian layar
.github/workflows/cadangan.yml cadangan malam
```

## 5. Model data

Konvensi: kunci utama `id uuid default gen_random_uuid()`. Nilai uang `numeric(15,2)` dan WAJIB lebih dari nol kecuali disebut lain. Tanggal transaksi `date`, waktu `timestamptz`, ditampilkan dalam `Asia/Jakarta`. Semua tabel memiliki `dibuat_oleh uuid` dan `dibuat_pada timestamptz`. Tanda `?` berarti boleh kosong.

### 5.1 Akses

- **`pengguna`**: `id` (sama dengan `auth.users.id`), `nama`, `email`, `no_hp?`, `aktif boolean`
- **`divisi`**: `kode` unik, `nama`, `aktif`
- **`unit`**: `id_divisi`, `nama`, `pembukuan_terpisah boolean`, `aktif`
- **`penugasan`**: `id_pengguna`, `peran`, `id_divisi?`, `id_unit?`, `id_program?`, `mulai date`, `berakhir date?`
  - `staf`, `kepala` WAJIB memiliki `id_divisi`. `panitia` WAJIB memiliki `id_program`. Peran lain tanpa cakupan.
- **`kode_otp`**: `id_pengguna`, `hash_kode`, `kedaluwarsa`, `percobaan int`, `dipakai_pada?`
- **`perangkat_terverifikasi`**: `id_pengguna`, `hash_token`, `berlaku_sampai`
- **`sesi_lolos_otp`**: `id_sesi` (klaim `session_id` pada token), `id_pengguna`

### 5.2 Master

- **`jenis_dana`**: `nama`, `sifat` (`tidak_terikat` | `terikat` | `titipan`), `wajib_program boolean`, `aktif`
- **`akun`**: `kode` unik, `nama`, `kelompok` (`aset` | `liabilitas` | `aset_neto` | `penghasilan` | `beban`), `aktif`
- **`kategori`**: `nama`, `arah` (`masuk` | `keluar`), `id_akun`, `aktif`
- **`rekening`**: `nama`, `jenis` (`bank` | `kas_tunai` | `kas_kecil`), `nama_bank?`, `nomor?`, `id_divisi`, `id_unit?`, `pagu?` (khusus kas kecil), `penanggung_jawab?`, `aktif`
- **`penerima_pembayaran`**: `nama`, `jenis` (`vendor` | `perorangan`), `nama_bank?`, `nomor_rekening?`, `empat_digit_akhir?`, `aktif`
- **`program`**: `nama`, `id_divisi`, `id_unit?`, `target?`, `mulai`, `selesai`, `penanggung_jawab?`, `status` (`berjalan` | `ditutup`)
- **`pengaturan`**: `kunci` unik, `nilai jsonb`. Isi awal: `batas_ketua = 2000000`, `tenggat_lpj_hari = 14`

### 5.3 Transaksi

- **`penerimaan`**: `id_klien uuid` unik, `jenis` (`uang` | `kotak_infaq` | `barang` | `belum_teridentifikasi` | `saldo_awal`), `tanggal`, `id_divisi`, `id_unit?`, `id_program?`, `id_jenis_dana?`, `id_kategori?`, `id_rekening?`, `nilai`, `cara_bayar?` (`tunai` | `transfer` | `qris`), `nama_donatur?`, `no_hp_donatur?`, `keterangan?`, `status`, `nomor_kwitansi?` unik, `diverifikasi_oleh?`, `diverifikasi_pada?`, `alasan_batal?`
  - Paling banyak satu `saldo_awal` yang tidak batal per rekening.
  - `id_rekening` kosong hanya untuk `barang`. `id_jenis_dana` dan `id_kategori` kosong hanya untuk `belum_teridentifikasi`.
- **`hitung_kotak_infaq`**: `id_penerimaan` unik, `pecahan jsonb` (contoh `{"100000": 3, "50000": 10}`), `saksi_1`, `saksi_2`
- **`pengajuan`**: `id_klien uuid` unik, `jenis` (`langsung` | `uang_muka` | `penggantian`), `keperluan`, `tanggal_dibutuhkan`, `tanggal_selesai_kegiatan?` (WAJIB untuk `uang_muka`), `id_divisi`, `id_unit?`, `id_program?`, `id_jenis_dana`, `id_penerima?`, `nama_penerima?`, `nilai` (jumlah rincian), `status`, `perlu_ketua boolean`, `id_pemohon`, `id_lpj_asal?`, `id_rekening_asal?`, `dicairkan_pada?`, `nomor_bukti?` unik, `alasan?`
- **`rincian_pengajuan`**: `id_pengajuan`, `uraian`, `id_kategori`, `jumlah`, `harga_satuan`, `nilai`
- **`persetujuan`**: `id_pengajuan`, `tahap` (`kepala` | `bendahara` | `ketua`), `hasil` (`setuju` | `kembalikan` | `tolak`), `catatan?`, `id_pengguna`, `pada`
- **`lpj`**: `id_pengajuan` unik, `total_nota`, `sisa_dikembalikan` (boleh nol), `id_rekening_kembali?`, `status` (`draf` | `diajukan` | `dikembalikan` | `diterima`), `catatan?`
- **`rincian_lpj`**: `id_lpj`, `tanggal`, `uraian`, `id_kategori`, `nilai`
- **`pemindahan_kas`**: `tanggal`, `id_rekening_asal`, `id_rekening_tujuan`, `nilai`, `keterangan`
- **`alokasi_dana`**: `id_rekening_asal`, `id_rekening_tujuan`, `id_jenis_dana`, `id_program_asal?`, `id_program_tujuan?`, `nilai`, `alasan`, `status` (`menunggu_ketua` | `disetujui` | `ditolak`)
- **`hitung_kas`**: `id_rekening`, `tanggal`, `saldo_catatan`, `saldo_fisik`, `selisih` (boleh negatif atau nol), `id_jenis_dana?`, `penjelasan?`
- **`mutasi_bank_impor`**: `id_rekening`, `tanggal`, `keterangan`, `nilai` (negatif bila keluar), `id_mutasi_kas?`, `status` (`belum` | `cocok` | `diabaikan`)
- **`rekonsiliasi`**: `id_rekening`, `bulan date`, `saldo_bank`, `saldo_catatan`, `status` (`draf` | `disahkan`)

### 5.4 Buku mutasi (hanya ditulis fungsi basis data)

- **`mutasi_kas`**: `tanggal`, `id_rekening`, `id_divisi`, `id_unit?`, `nilai` (positif masuk, negatif keluar), `sumber`, `id_sumber`, `keterangan`
- **`mutasi_dana`**: `tanggal`, `id_divisi`, `id_unit?`, `id_program?`, `id_jenis_dana`, `id_kategori?`, `nilai` (positif masuk, negatif keluar), `sumber`, `id_sumber`
- **`nomor_urut`**: `jenis` (`KW` | `BKK`), `tahun int`, `terakhir int`. Kunci utama gabungan `jenis, tahun`

### 5.5 Pendukung

- **`lampiran`**: `sumber`, `id_sumber`, `jalur_file`, `nama_file`, `tipe`, `ukuran`, `id_divisi`, `id_unit?`, `id_program?`
- **`notifikasi`**: `id_pengguna`, `judul`, `isi`, `tautan`, `perlu_email boolean`, `dibaca_pada?`, `push_pada?`, `email_pada?`
- **`langganan_notifikasi`**: `id_pengguna`, `endpoint` unik, `kunci jsonb`
- **`email_terkirim`**: `tujuan`, `jenis` (`otp` | `notifikasi`), `pada`
- **`jejak_audit`**: `pada`, `id_pengguna?`, `tindakan`, `tabel?`, `id_baris?`, `nilai_lama jsonb?`, `nilai_baru jsonb?`

### 5.6 Data awal

Jenis dana:

| nama | sifat | wajib_program | aktif |
| --- | --- | --- | --- |
| Infaq rutin (GEBU) | tidak_terikat | tidak | ya |
| Infaq langsung operasional | tidak_terikat | tidak | ya |
| Infaq per event | terikat | ya | ya |
| Infaq khusus muhsinin | terikat | tidak | ya |
| Hasil usaha tim Ekonomi | tidak_terikat | tidak | ya |
| Penerimaan sekolah dan pesantren | tidak_terikat | tidak | ya |
| Zakat maal | terikat | tidak | ya |
| Zakat fitrah | terikat | tidak | ya |
| Dana peserta kurban | titipan | ya | ya |
| Wakaf uang | terikat | tidak | tidak |
| Hibah | terikat | tidak | tidak |

Akun dan kategori awal (usulan, dapat diubah Bendahara):

| kode akun | nama akun | kelompok | kategori yang memakainya |
| --- | --- | --- | --- |
| 1101 | Kas tunai | aset | |
| 1102 | Bank | aset | |
| 1201 | Uang muka kegiatan | aset | |
| 2101 | Penerimaan belum teridentifikasi | liabilitas | |
| 2102 | Titipan peserta kurban | liabilitas | masuk: Setoran kurban; keluar: Pembelian hewan kurban, Operasional kurban |
| 3101 | Aset neto tanpa pembatasan | aset_neto | |
| 3102 | Aset neto dengan pembatasan | aset_neto | |
| 4101 | Infaq dan sedekah | penghasilan | masuk: Kotak infaq, Infaq transfer, Infaq kegiatan |
| 4102 | Zakat | penghasilan | masuk: Zakat maal, Zakat fitrah |
| 4103 | Penerimaan pendidikan | penghasilan | masuk: SPP, Uang pangkal |
| 4104 | Hasil usaha | penghasilan | masuk: Setoran usaha binaan |
| 4199 | Penghasilan lain | penghasilan | masuk: Lain-lain |
| 5101 | Operasional | beban | keluar: Listrik dan air, Alat tulis, Kebersihan, Transportasi, Konsumsi |
| 5102 | Honor | beban | keluar: Honor ustadz, Honor petugas |
| 5103 | Penyaluran sosial dan zakat | beban | keluar: Santunan, Sembako, Penyaluran zakat |
| 5104 | Pemeliharaan dan peralatan | beban | keluar: Perbaikan, Pembelian peralatan |
| 5105 | Pengembangan usaha | beban | keluar: Modal usaha binaan |
| 5199 | Beban lain | beban | keluar: Lain-lain |

Semua saldo mulai dari Rp0.

## 6. Aturan uang

### 6.1 Rumus

- `saldo_rekening(rekening)` = jumlah `mutasi_kas.nilai` rekening itu.
- `saldo_dana(pemilik, jenis_dana, program)` = jumlah `mutasi_dana.nilai` dengan kunci itu.
- `uang_muka_berjalan(kunci)` = jumlah pengajuan `uang_muka` berstatus `dicairkan` atau `lpj_diajukan`.
- `dana_dipesan(kunci)` = jumlah pengajuan berstatus `disetujui` atau `menunggu_ketua`.
- `dana_tersedia` = `saldo_dana` - `uang_muka_berjalan` - `dana_dipesan`. Saat memeriksa sebuah pengajuan, pengajuan itu sendiri tidak ikut dihitung di `dana_dipesan`.

### 6.2 Aturan

- **UG-1** WAJIB selalu benar untuk setiap pemilik dana: `total saldo_dana = total saldo_rekening + uang_muka_berjalan - penerimaan belum teridentifikasi`.
- **UG-2** Rekening transaksi WAJIB milik pemilik dana yang sama. Unit berpembukuan terpisah memakai rekening unitnya. Unit lain memakai rekening divisinya (`rekening.id_unit is null`).
- **UG-3** Pengeluaran dari dana `terikat` atau `titipan` DITOLAK bila melebihi `dana_tersedia`. Untuk `tidak_terikat`, tampilkan peringatan kepada Bendahara tetapi tetap boleh.
- **UG-4** Pencairan DITOLAK bila saldo rekening asal tidak cukup, untuk semua jenis dana.
- **UG-5** Pemeriksaan UG-3 dan UG-4 WAJIB memakai penguncian (`pg_advisory_xact_lock` per kunci dana dan per rekening) agar dua permintaan bersamaan tidak lolos keduanya.
- **UG-6** Nomor kwitansi `KW/2026/00001` dan bukti kas keluar `BKK/2026/00001` urut per tahun, diambil dari `nomor_urut` dengan penguncian baris. DILARANG memakai `sequence`, karena dapat melompat saat transaksi batal. Nomor yang dibatalkan tidak dipakai ulang.
- **UG-7** Koreksi dilakukan dengan pembatalan, yaitu menulis mutasi berlawanan, lalu input baru. Baris mutasi lama tidak berubah.
- **UG-8** Pembatalan DITOLAK bila membuat saldo rekening atau dana terikat menjadi negatif.
- **UG-9** Tanggal transaksi tidak boleh di masa depan. Transaksi pada bulan yang rekonsiliasinya sudah `disahkan` untuk rekening itu DITOLAK.
- **UG-10** `id_klien` dibuat di HP. Panggilan ulang dengan `id_klien` yang sama mengembalikan data yang sudah ada, bukan membuat baris baru.

### 6.3 Mutasi per kejadian

N = nilai, U = uang muka, T = total nota.

| Kejadian | `mutasi_kas` | `mutasi_dana` |
| --- | --- | --- |
| Penerimaan `uang`, `kotak_infaq`, `saldo_awal` diverifikasi | +N | +N |
| Penerimaan `barang` diverifikasi | tidak ada | tidak ada |
| Penerimaan `belum_teridentifikasi` diverifikasi | +N | tidak ada |
| Penerimaan tadi ditetapkan jenis dananya | tidak ada | +N |
| Pencairan `langsung` atau `penggantian` | -N | -N, satu baris per rincian |
| Pencairan `uang_muka` | -U | tidak ada |
| LPJ diterima, T kurang dari atau sama dengan U | +(U - T) bila ada sisa | -T, satu baris per rincian |
| LPJ diterima, T lebih dari U | tidak ada | -U, rincian dipotong sampai U |
| Pemindahan kas | -N asal, +N tujuan | tidak ada |
| Alokasi dana disetujui | -N asal, +N tujuan | -N asal, +N tujuan |
| Selisih hitung kas | selisih | selisih, pada jenis dana pilihan Bendahara |
| Pembatalan | kebalikan baris asal | kebalikan baris asal |

Bila T lebih dari U, sistem membuat pengajuan `penggantian` berstatus `draf` senilai T - U dengan `id_lpj_asal`, berisi sisa rincian.

### 6.4 Status dan fungsi

**Penerimaan**

```
draf -> menunggu_verifikasi -> terverifikasi -> dibatalkan
             \-> draf (dikembalikan Bendahara dengan alasan)
```

**Pengajuan**

```
draf -> menunggu_kepala -> menunggu_bendahara -> disetujui -> selesai               (langsung, penggantian)
                                  |                 ^    \-> dicairkan -> lpj_diajukan -> selesai   (uang_muka)
                                  \-> menunggu_ketua -/                       \-> dicairkan (LPJ dikembalikan)
menunggu_* -> dikembalikan -> menunggu_kepala (diajukan ulang)
menunggu_* -> ditolak (akhir)
draf | dikembalikan -> dibatalkan (akhir)
```

Penentuan alur saat diajukan:

- `perlu_ketua = true` bila `nilai > batas_ketua`, atau pemohon memiliki peran `kepala`/`sekretaris` untuk divisi itu, atau pemohon memiliki peran `bendahara`.
- Pemohon `kepala` atau `sekretaris`: lewati `menunggu_kepala`.
- Pemohon `bendahara`: lewati `menunggu_bendahara` untuk persetujuan. Pencairannya tetap dicatat Bendahara setelah Ketua setuju.
- `batas_ketua` dibaca saat tahap Bendahara, lalu hasilnya disimpan di `perlu_ketua`.
- Pengajuan ulang selalu mengulang alur dari awal.

Fungsi basis data. Semua `security definer` dengan `search_path` terkunci, memeriksa `sesi_sah()` dan hak pemanggil, dan menambahkan baris `notifikasi` bila perlu. Izin `execute` dicabut dari `public` dan `anon`, kecuali `catat_gagal_masuk`. Kegagalan memakai `raise exception` dengan pesan Bahasa Indonesia yang bisa langsung ditampilkan.

| Fungsi | Pemanggil | Syarat dan akibat |
| --- | --- | --- |
| `simpan_penerimaan(data)` | staf, panitia, kepala, sekretaris, bendahara | Membuat atau mengubah draf. Mengembalikan `dugaan_ganda` bila tanggal, nilai, dan rekening sama |
| `ajukan_penerimaan(id)` | pembuat | `draf` ke `menunggu_verifikasi`. Bukti wajib untuk `transfer` dan `qris`; dua saksi wajib untuk `kotak_infaq` |
| `verifikasi_penerimaan(id)` | bendahara | Menulis mutasi dan memberi nomor kwitansi |
| `kembalikan_penerimaan(id, alasan)` | bendahara | Kembali ke `draf` |
| `tetapkan_penerimaan(id, jenis_dana, kategori, program)` | bendahara | Khusus `belum_teridentifikasi` |
| `batalkan_penerimaan(id, alasan)` | bendahara | UG-7, UG-8 |
| `simpan_pengajuan(data, rincian)` | staf, panitia, kepala, sekretaris, bendahara | Membuat atau mengubah `draf` dan `dikembalikan` |
| `ajukan_pengajuan(id)` | pemohon | Menentukan alur. Uang muka DITOLAK bila pemohon memiliki LPJ terlambat |
| `putuskan_pengajuan(id, hasil, catatan)` | kepala, sekretaris, bendahara, ketua sesuai tahap | AK-6. `catatan` wajib untuk `kembalikan` dan `tolak`. UG-3 diperiksa di tahap bendahara dan ketua |
| `cairkan_pengajuan(id, rekening, tanggal)` | bendahara | UG-2 sampai UG-6. Lampiran bukti transfer wajib bila rekening jenis `bank` |
| `batalkan_pencairan(id, alasan)` | bendahara | Kembali ke `disetujui`. DITOLAK bila LPJ sudah diterima |
| `simpan_lpj(id_pengajuan, data, rincian)` | pemohon | Minimal satu lampiran nota |
| `ajukan_lpj(id)` | pemohon | `dicairkan` ke `lpj_diajukan` |
| `putuskan_lpj(id, hasil, rekening_kembali, catatan)` | bendahara | Menulis mutasi sesuai 6.3 |
| `pindah_kas(data)` | bendahara | Kedua rekening WAJIB milik pemilik dana yang sama |
| `usulkan_alokasi(data)` | bendahara | Pemilik dana atau program WAJIB berbeda |
| `putuskan_alokasi(id, hasil)` | ketua | UG-3, UG-4, lalu menulis mutasi |
| `simpan_hitung_kas(data)` | bendahara | Penjelasan wajib bila ada selisih |
| `cocokkan_mutasi(id_rekening, bulan)` | bendahara | Cocok otomatis bila nilai sama dan tanggal berselisih paling banyak 3 hari, serta hanya ada satu calon |
| `sahkan_rekonsiliasi(id)` | bendahara | Saldo bank WAJIB sama dengan saldo catatan |
| `buka_rekonsiliasi(id, alasan)` | ketua | Alasan wajib |
| `cabut_perangkat(id_pengguna)` | admin | Menghapus `perangkat_terverifikasi` dan `sesi_lolos_otp` pengguna itu, misalnya saat HP hilang |
| `ubah_batas_ketua(nilai)` | ketua | Tercatat di jejak audit |
| `simpan_penugasan(data)` | admin | DITOLAK untuk penugasan milik pemanggil sendiri |
| `simpan_program(data)` | kepala divisi program, bendahara | Membuat atau mengubah program |
| `atur_panitia(id_program, daftar_pengguna, berakhir)` | kepala divisi program, bendahara | Membuat atau mengakhiri `penugasan` panitia program itu saja |
| `tutup_program(id)` | kepala divisi program, bendahara | DITOLAK bila ada uang muka berjalan atau sisa dana program |
| `pilihan_rekening(id_divisi, id_unit)` | semua yang boleh input | Hanya `id` dan `nama`, tanpa saldo |
| `laporan_ringkas(dari, sampai, id_divisi, id_unit)` | semua kecuali admin | Angka per divisi, unit, kategori, jenis dana. Pembina selalu mendapat gabungan |
| `daftarkan_lampiran(sumber, id_sumber, tipe, ukuran)` | yang boleh mengubah baris induk | Mengembalikan `jalur_file`. Unggahan ke Storage hanya diterima untuk jalur yang sudah terdaftar atas nama pengunggah |
| `nomor_rekening_penuh(id)` | bendahara | AK-7 |
| `catat_kejadian(tindakan, rincian)` | semua | Login berhasil, ekspor |
| `catat_gagal_masuk(email)` | tanpa login | Maksimal 10 catatan per menit per email. Ditandai sebagai laporan browser, bukan bukti pasti |

## 7. Kebutuhan Tahap 1

### Modul 1: Pengguna dan akses

- **FR-1.1** Masuk dengan email dan kata sandi (minimal 10 karakter). Lupa kata sandi memakai OTP email.
- **FR-1.2** OTP email wajib untuk `bendahara`, `ketua`, dan `admin` saat login di perangkat yang belum terverifikasi. Enam angka, berlaku 5 menit, maksimal 5 percobaan. Kode dan token perangkat disimpan sebagai hash. Perangkat terverifikasi berlaku 7 hari.
- **FR-1.3** Admin menambah, mengubah, dan menonaktifkan pengguna. Tidak ada tombol hapus. Pengguna baru mengatur kata sandinya sendiri lewat OTP.
- **FR-1.4** Admin mengelola divisi dan unit. Yang sudah dipakai hanya bisa dinonaktifkan.
- **FR-1.5** Admin mengatur penugasan dengan tanggal mulai dan berakhir.
- **FR-1.6** Pengguna dengan beberapa divisi memilih divisi aktif di bagian atas layar.
- **FR-1.7** Keluar otomatis setelah 30 menit tidak aktif. Masa berlaku token diatur 10 menit.

### Modul 2: Data master

- **FR-2.1** Bendahara mengelola kategori, jenis dana, rekening, dan penerima pembayaran. Yang sudah dipakai hanya bisa dinonaktifkan.
- **FR-2.2** Ketua mengubah Batas Ketua.
- **FR-2.3** Impor kategori dan penerima pembayaran dari Excel dengan templat. Tampilkan pratinjau dan baris yang salah sebelum disimpan.
- **FR-2.4** Kepala divisi dan Bendahara membuat program dan menetapkan panitianya. Penetapan panitia membuat `penugasan` berperan `panitia`.

### Modul 3: Penerimaan

- **FR-3.1** Form penerimaan dengan lima jenis pada 5.3. Kolom yang tidak relevan disembunyikan.
- **FR-3.2** Kotak infaq: isi jumlah lembar per pecahan, total dihitung otomatis, dua nama saksi yang berbeda.
- **FR-3.3** Nama donatur kosong ditampilkan sebagai "Hamba Allah".
- **FR-3.4** Program WAJIB dipilih bila `jenis_dana.wajib_program`.
- **FR-3.5** Peringatan dugaan input ganda. Pengguna boleh melanjutkan.
- **FR-3.6** Antrean verifikasi untuk Bendahara dengan tampilan bukti di layar yang sama.
- **FR-3.7** Kwitansi PDF dibuat di browser setelah verifikasi dan dibagikan lewat Web Share API. Kwitansi batal bertanda "BATAL".

### Modul 4: Pengajuan dan pengeluaran

- **FR-4.1** Form pengajuan dengan rincian yang bisa ditambah. Total dihitung otomatis.
- **FR-4.2** Tampilkan `dana_tersedia` untuk jenis dana dan program yang dipilih sebelum dikirim.
- **FR-4.3** Halaman detail menampilkan linimasa persetujuan: siapa, kapan, hasil, catatan.
- **FR-4.4** Persetujuan berjenjang sesuai 6.4.
- **FR-4.5** Pencairan oleh Bendahara dengan pilihan rekening asal, tanggal, dan bukti.
- **FR-4.6** LPJ: rincian nota, foto nota, sisa uang dihitung otomatis.
- **FR-4.7** Bukti kas keluar PDF bernomor dengan nama semua penyetuju.
- **FR-4.8** Tenggat LPJ = `tanggal_selesai_kegiatan` + 14 hari.

### Modul 5: Kas dan bank

- **FR-5.1** Buku mutasi per rekening dengan saldo berjalan.
- **FR-5.2** Pemindahan kas, misalnya setor kotak infaq ke bank.
- **FR-5.3** Kas kecil: tampilkan pagu, sisa, dan usulan pengisian ulang sebesar pagu dikurangi saldo.
- **FR-5.4** Impor mutasi bank dari CSV atau Excel, dengan pemetaan kolom, pencocokan otomatis, dan pencocokan manual.
- **FR-5.5** Hitung fisik kas tunai dan pencatatan selisih.
- **FR-5.6** Alokasi dana antar divisi atau unit dengan persetujuan Ketua. Setiap pihak hanya melihat sisinya.
- **FR-5.7** Pengurus inti melihat saldo tiap rekening, subtotal per divisi, dan total yayasan.

### Modul 6: Dashboard dan laporan

- **FR-6.1** Beranda sesuai peran (bagian 8.3).
- **FR-6.2** Laporan penerimaan dan pengeluaran per periode, divisi, unit, kategori. Titipan ditampilkan terpisah dan tidak dijumlahkan sebagai pendapatan.
- **FR-6.3** Saldo dan mutasi per jenis dana dan program.
- **FR-6.4** Uang muka belum LPJ menurut umur keterlambatan.
- **FR-6.5** Laporan kas masjid satu halaman untuk papan pengumuman, tanpa nama donatur.
- **FR-6.6** Laporan tersendiri untuk TK, SD, dan Pesantren, serta gabungannya.
- **FR-6.7** Ekspor PDF dan Excel dibuat di browser, memuat logo, nama pencetak, dan waktu cetak.
- **FR-6.8** Angka ringkasan bisa diketuk sampai ke daftar transaksi, kecuali untuk Pembina.

### Modul 7: Jejak audit dan notifikasi

- **FR-7.1** Pemicu basis data mencatat nilai lama dan baru untuk semua tabel di 5.1 sampai 5.3. Kolom rahasia (`hash_kode`, `hash_token`, `nomor_rekening`) diganti `***`.
- **FR-7.2** Catat login, gagal login, dan ekspor.
- **FR-7.3** Ketua dan Pengawas mencari jejak audit berdasarkan pengguna, tanggal, dan tabel.
- **FR-7.4** Notifikasi dalam aplikasi dan Web Push untuk: pengajuan menunggu tindakan, hasil persetujuan, pencairan, LPJ dikembalikan, penerimaan dikembalikan.
- **FR-7.5** Setiap hari pukul 07.00 WIB: pengingat LPJ tiga hari sebelum tenggat, pada hari tenggat, dan setiap hari saat terlambat.
- **FR-7.6** Email notifikasi hanya untuk pengajuan menunggu persetujuan, hasil persetujuan, dan LPJ terlambat. Setelah 80 email dalam sehari, hanya OTP yang boleh dikirim. Hitungannya memakai `email_terkirim`.
- **FR-7.7** Isi notifikasi HP tidak memuat nama donatur atau nomor rekening.

### Edge Functions

| Nama | Tugas |
| --- | --- |
| `kirim-otp` | Membuat OTP login dan mengirimnya lewat Resend. Maksimal 3 permintaan per 15 menit per pengguna |
| `verifikasi-otp` | Memeriksa OTP atau token perangkat, lalu mengisi `sesi_lolos_otp` untuk sesi itu. OTP gagal dicatat di `jejak_audit` |
| `kirim-email-auth` | Send Email Hook Supabase Auth, agar email reset kata sandi juga lewat Resend dan terhitung kuotanya |
| `buat-pengguna` | Dipanggil admin untuk membuat akun di Supabase Auth dan baris `pengguna` |
| `kirim-notifikasi` | Dipanggil Supabase Cron setiap menit. Mengirim baris `notifikasi` yang `push_pada` atau `email_pada`-nya masih kosong |
| `tugas-harian` | Dipanggil Supabase Cron: pengingat LPJ, serta peringatan kuota file 800 MB dan basis data 400 MB |
| `lapor-cadangan` | Menerima hasil cadangan malam. Pemanggil diperiksa dengan `RAHASIA_CADANGAN`. Memberi tahu admin bila gagal. Bila tidak ada laporan dalam 26 jam, `tugas-harian` yang memberi tahu |

## 8. Tampilan

### 8.1 Prinsip

- **UI-1** WAJIB dirancang dari lebar 360 px, lalu 768 px dan 1280 px. Tidak ada geser ke samping di lebar 360 px.
- **UI-2** WAJIB memakai menu bawah di HP dan menu kiri yang selalu terlihat di laptop. DILARANG memakai hamburger atau drawer.
- **UI-3** Daftar tampil sebagai kartu di HP dan tabel mulai 1024 px.
- **UI-4** Tinggi tombol minimal 48 px. Teks minimal 14 px, kecuali label menu bawah 12 px.
- **UI-5** Input uang memakai `inputmode="numeric"` dan pemisah ribuan otomatis. Input foto dapat langsung membuka kamera.
- **UI-6** Status selalu berupa tulisan, bukan hanya warna.
- **UI-7** Gunakan "uang masuk" dan "uang keluar" di layar staf. Hindari istilah debit dan kredit.
- **UI-8** Setiap layar memiliki keadaan memuat, kosong, gagal, dan offline. Pesan gagal menjelaskan apa yang harus dilakukan.
- **UI-9** Format uang `Rp1.250.000`, rata kanan di tabel. Format tanggal `30 Des 2026`.
- **UI-10** Nama divisi aktif selalu terlihat di bagian atas.
- **UI-11** Kontras teks minimal 4,5:1 dan fokus keyboard terlihat.

### 8.2 Token desain

| Token | Nilai | Pemakaian |
| --- | --- | --- |
| `--utama` | `#0F766E` | Tombol utama, menu aktif, tautan |
| `--utama-gelap` | `#134E4A` | Bagian atas layar, halaman masuk |
| `--utama-muda` | `#CCFBF1` | Label status, baris terpilih |
| `--aksen` | `#F97316` | Penanda jumlah antrean, garis aksen. DILARANG untuk latar tulisan putih |
| `--aksen-tombol` | `#C2410C` | Tombol oranye dengan tulisan putih |
| `--bahaya` | `#B91C1C` | Ditolak, terlambat, saldo minus |
| `--teks` | `#1F2937` | Teks utama |
| `--latar` | `#F9FAFB` | Latar halaman |
| Font | Poppins | Semua teks |
| Sudut | kartu 12 px, tombol 6 px | |

Logo dan rujukan gaya: https://www.al-ikhlas.xyz/

### 8.3 Menu bawah dan beranda per peran

| Peran | Menu bawah | Isi beranda |
| --- | --- | --- |
| staf, panitia | Beranda, Uang masuk, **Input**, Pengajuan, Lainnya | Saldo rekening dan dana (staf), dana program (panitia), masuk dan keluar bulan ini, pengajuan berjalan, LPJ jatuh tempo |
| kepala, sekretaris | Beranda, Persetujuan, **Input**, Laporan, Lainnya | Sama seperti staf, ditambah antrean persetujuan |
| bendahara | Beranda, Antrean, **Input**, Rekening, Lainnya | Saldo semua rekening, antrean verifikasi, pemeriksaan, pencairan, LPJ |
| ketua | Beranda, Persetujuan, Rekening, Laporan, Lainnya | Antrean persetujuan, ringkasan semua divisi |
| pengawas | Beranda, Transaksi, Laporan, Jejak audit, Lainnya | Ringkasan gabungan, saldo per jenis dana |
| pembina | Beranda, Laporan, Lainnya | Ringkasan gabungan, saldo per jenis dana |
| admin | Beranda, Pengguna, Divisi, Lainnya | Jumlah pengguna aktif, status cadangan, pemakaian kuota |

**Input** adalah tombol bulat di tengah yang membuka dua pilihan: Uang masuk dan Pengajuan dana. **Lainnya** adalah halaman berisi kotak-kotak ikon. Pengguna dengan beberapa peran mendapat menu dari peran pada divisi aktif, dengan urutan prioritas: ketua, bendahara, pengawas, kepala, sekretaris, staf, panitia, pembina, admin. Menu peran lainnya muncul di halaman Lainnya.

### 8.4 Rute

| Rute | Isi |
| --- | --- |
| `/masuk`, `/masuk/otp`, `/lupa-sandi` | Login |
| `/` | Beranda |
| `/penerimaan`, `/penerimaan/baru`, `/penerimaan/detail?id=` | Uang masuk |
| `/pengajuan`, `/pengajuan/baru`, `/pengajuan/detail?id=`, `/pengajuan/lpj?id=` | Uang keluar |
| `/antrean` | Persetujuan, verifikasi, pencairan, dan LPJ sesuai peran |
| `/rekening`, `/rekening/detail?id=`, `/rekening/rekonsiliasi?id=` | Kas dan bank |
| `/laporan`, `/laporan/papan` | Laporan |
| `/program`, `/program/detail?id=` | Program |
| `/master` | Kategori, jenis dana, penerima, pengaturan |
| `/pengguna`, `/divisi` | Admin |
| `/audit`, `/notifikasi`, `/profil`, `/bantuan`, `/lainnya` | Pendukung |

### 8.5 PWA

- **PW-1** Manifest dengan logo yayasan, `display: standalone`, `theme_color: #0F766E`. Bisa dipasang di Android dan iPhone.
- **PW-2** Service worker hanya menyimpan file tampilan milik aplikasi. DILARANG menyimpan respons dari domain Supabase.
- **PW-3** Saat offline, form penerimaan dan pengajuan tersimpan sebagai draf di IndexedDB bersama `id_klien` dan fotonya. Pengguna mengirimnya setelah online.
- **PW-4** Persetujuan, verifikasi, dan pencairan dinonaktifkan saat offline dengan penjelasan.
- **PW-5** Saat pengguna menekan Keluar: peringatkan bila ada draf, lalu hapus draf, sesi, dan semua data lokal, kecuali token perangkat terverifikasi (FR-1.2). Keluar otomatis (FR-1.7) hanya menghapus sesi. Draf tetap tersimpan, terkunci untuk pemiliknya, dan muncul lagi setelah ia login.
- **PW-6** Tampilkan pemberitahuan versi baru dengan tombol "Muat ulang". DILARANG memuat ulang sendiri saat form sedang diisi.
- **PW-7** Di iPhone, Web Push hanya berfungsi setelah aplikasi dipasang ke layar utama. Tampilkan panduan pemasangan sebelum meminta izin notifikasi.

## 9. Kebutuhan nonfungsional

- **NF-1** Daftar transaksi terbuka dalam 2 detik dengan 100.000 transaksi. Gunakan indeks pada `id_divisi`, `id_unit`, `tanggal`, `status`, dan penomoran halaman 25 baris.
- **NF-2** Lampiran JPG, PNG, atau PDF maksimal 2 MB, di bucket privat `bukti` dengan jalur `{sumber}/{id_sumber}/{uuid}.{ext}`. Aturan Storage memeriksa tabel `lampiran`. Tautan berlaku 60 detik.
- **NF-3** Setiap perubahan struktur basis data lewat file migrasi. DILARANG mengubah lewat dashboard.
- **NF-4** Jejak audit tidak dapat diubah atau dihapus oleh peran aplikasi mana pun.
- **NF-5** Cadangan basis data dan lampiran setiap pukul 01.00 WIB: dienkripsi, dikirim ke Google Drive yayasan, disimpan 30 harian dan 12 bulanan. Uji pemulihan setiap tiga bulan dengan panduan tertulis.
- **NF-6** Data keuangan disimpan minimal 10 tahun.
- **NF-7** Kesalahan di konsol atau log tidak boleh memuat data donatur, nomor rekening, OTP, atau token.

## 10. Pengujian terima

Uji basis data dijalankan pada Supabase lokal dengan pengguna uji per peran. Setiap uji RLS WAJIB memakai token pengguna, bukan kunci rahasia.

**Akses**

- **UT-01** (AK-2) Diberikan staf Sosmas, ketika meminta pengajuan milik SD berdasarkan `id`, maka hasilnya nol baris dan layar menampilkan "Data tidak ditemukan".
- **UT-02** (AK-5) Diberikan staf TK, ketika membaca `rekening`, `mutasi_kas`, dan `lampiran`, maka tidak ada baris SD atau Pesantren.
- **UT-03** (AK-4) Diberikan staf yang sedang login, ketika admin menonaktifkannya, maka permintaan berikutnya dengan token lama mengembalikan nol baris dan semua fungsi menolak.
- **UT-04** (AK-4) Diberikan Bendahara yang belum lolos OTP, ketika membaca `penerimaan`, maka hasilnya nol baris.
- **UT-05** (3.2) Diberikan panitia kurban, ketika membaca program Ramadhan, maka nol baris. Setelah program kurban ditutup, data kurban juga nol baris.
- **UT-06** (3.2) Diberikan admin, ketika menyimpan penugasan untuk dirinya sendiri, maka ditolak.
- **UT-07** (3.2) Diberikan pembina, ketika membaca `penerimaan` atau `pengajuan`, maka nol baris, tetapi `laporan_ringkas` mengembalikan angka gabungan.
- **UT-08** (AR-4) Diberikan pengguna peran apa pun, ketika menulis langsung ke `mutasi_kas`, `mutasi_dana`, `persetujuan`, `nomor_urut`, atau `jejak_audit`, maka ditolak.
- **UT-09** (AK-1) Semua tabel `public` memiliki `relrowsecurity = true`. Pengujian ini gagal bila ada tabel baru tanpa RLS.

**Uang**

- **UT-10** (6.4) Diberikan batas Rp2.000.000, ketika Bendahara menyetujui Rp2.000.000, maka status `disetujui`. Untuk Rp2.000.001, status `menunggu_ketua` dan `cairkan_pengajuan` ditolak.
- **UT-11** (AK-6) Diberikan Kepala divisi sebagai pemohon Rp500.000, ketika mengajukan, maka tahap kepala dilewati dan Ketua wajib menyetujui.
- **UT-12** (AK-6) Diberikan Bendahara sebagai pemohon, ketika memutuskan pengajuannya sendiri, maka ditolak. Setelah Ketua setuju, pencairan berhasil.
- **UT-13** (UG-5) Diberikan dana terikat Rp1.000.000 dan dua pengajuan Rp800.000, ketika keduanya disetujui bersamaan, maka tepat satu berhasil.
- **UT-14** (UG-6) Diberikan 20 verifikasi bersamaan dan 3 di antaranya gagal, maka nomor kwitansi berurutan tanpa ganda dan tanpa lompatan.
- **UT-15** (6.3) Uang muka Rp1.000.000 dengan nota Rp700.000: kas +300.000, dana -700.000, status `selesai`.
- **UT-16** (6.3) Uang muka Rp1.000.000 dengan nota Rp1.250.000: dana -1.000.000 dan terbentuk draf `penggantian` Rp250.000.
- **UT-17** (UG-1) Setelah rangkaian acak 200 kejadian dari tabel 6.3, UG-1 tetap benar untuk setiap pemilik dana.
- **UT-18** (UG-2) Diberikan pengajuan SD, ketika dicairkan dari rekening TK, maka ditolak.
- **UT-19** (UG-10) Diberikan `simpan_penerimaan` dipanggil dua kali dengan `id_klien` sama, maka hanya ada satu baris.
- **UT-20** (6.4) Diberikan pemohon dengan LPJ terlambat, ketika mengajukan uang muka baru, maka ditolak. Pengajuan `langsung` tetap boleh.
- **UT-21** (UG-8) Diberikan infaq event Rp500.000 yang sudah terpakai, ketika penerimaannya dibatalkan, maka ditolak.
- **UT-22** (FR-6.2) Setoran kurban tidak menambah total pendapatan di laporan.
- **UT-23** (FR-6.6) Jumlah laporan semua unit Pendidikan sama dengan angka divisi Pendidikan di laporan gabungan.
- **UT-24** (FR-2.2) Diberikan Bendahara, ketika memanggil `ubah_batas_ketua`, maka ditolak. Diberikan Ketua, maka berhasil dan tercatat di jejak audit.
- **UT-25** (UG-9) Diberikan rekonsiliasi Januari yang sudah disahkan, ketika transaksi Januari pada rekening itu diverifikasi, maka ditolak.

**Layar**

- **UT-30** (UI-1) Semua rute pada lebar 360 px: `scrollWidth` tidak melebihi `clientWidth`.
- **UT-31** (UI-2) Menu bawah terlihat di semua rute setelah login. Tidak ada tombol hamburger.
- **UT-32** (PW-3) Penerimaan dibuat saat offline, lalu dikirim setelah online, menghasilkan tepat satu baris.
- **UT-33** (PW-5) Setelah menekan Keluar lalu offline, tidak ada data keuangan yang bisa dibuka, dan IndexedDB serta Cache Storage tidak memuat respons Supabase.
- **UT-34** (AR-1) Hasil build dan lalu lintas ke domain Vercel tidak memuat data transaksi. Pencarian `sb_secret` di hasil build tidak menemukan apa pun.
- **UT-35** (FR-6.7) Angka di layar laporan, PDF, dan Excel sama untuk periode yang sama.

## 11. Data uji

Buat pengguna uji: admin, ketua, bendahara, pengawas, pembina, sekretaris, kepala DKM, kepala Pendidikan, kepala Sosmas, staf TK, staf SD, staf Sosmas, panitia kurban. Buat rekening terpisah untuk setiap divisi, TK, SD, dan Pesantren. Semua nama, nomor, dan nilai harus fiktif. Data uji DILARANG masuk ke proyek Supabase produksi.

## 12. Urutan pengerjaan

| Tugas | Isi | Bergantung | Selesai bila |
| --- | --- | --- | --- |
| **T-01** | Proyek Next.js, Supabase lokal, token desain, kerangka menu bawah, kerangka pengujian | - | Aplikasi jalan, UT-31 lulus pada halaman kosong |
| **T-02** | Migrasi 5.1 dan fungsi bantu 3.4, RLS akses, data awal divisi | T-01 | UT-06, UT-09 lulus |
| **T-03** | Login, OTP, reset sandi, keluar otomatis, halaman pengguna dan divisi (FR-1.1 sampai FR-1.7) | T-02 | UT-03 lulus untuk tabel akses |
| **T-04** | Migrasi 5.2, data awal 5.6, halaman master dan program (FR-2.1 sampai FR-2.4) | T-03 | UT-24 lulus |
| **T-05** | Migrasi 5.3 sampai 5.5, RLS transaksi, pemicu audit, Storage | T-04 | UT-01, UT-02, UT-04, UT-05, UT-07, UT-08, UT-09 lulus |
| **T-06** | Fungsi dan layar penerimaan, kwitansi (FR-3.1 sampai FR-3.7) | T-05 | UT-14, UT-19, UT-21 lulus |
| **T-07** | Fungsi dan layar pengajuan, persetujuan, pencairan (FR-4.1 sampai FR-4.5, FR-4.7) | T-06 | UT-10 sampai UT-13, UT-18 lulus |
| **T-08** | LPJ (FR-4.6, FR-4.8) | T-07 | UT-15, UT-16, UT-20 lulus |
| **T-09** | Kas dan bank (FR-5.1 sampai FR-5.7) | T-08 | UT-17, UT-25 lulus |
| **T-10** | Beranda dan laporan, ekspor (FR-6.1 sampai FR-6.8) | T-09 | UT-22, UT-23, UT-35 lulus |
| **T-11** | Notifikasi, email, tugas harian, layar audit (FR-7.1 sampai FR-7.7) | T-10 | Notifikasi tidak terkirim ke luar cakupan divisi |
| **T-12** | PWA dan draf offline (PW-1 sampai PW-7) | T-11 | UT-30, UT-32, UT-33 lulus |
| **T-13** | Cadangan malam, panduan pemulihan, uji NF-1, pemasangan produksi | T-12 | UT-34 lulus dan satu kali pemulihan berhasil |

Definisi selesai untuk setiap tugas: semua pengujian lama tetap lulus, tidak ada peringatan linter, layar diperiksa pada 360 px dan 1280 px, dan README diperbarui bila cara menjalankan berubah.

## 13. Tahap 2 (jangan dikerjakan sekarang)

- **Modul 8 Anggaran**: anggaran tahunan per divisi, unit, kegiatan, kategori, dan bulan. Peringatan pada 80% dan 100%. Pengajuan yang melebihi anggaran wajib beralasan dan disetujui Ketua berapa pun nilainya.
- **Modul 9 lanjutan**: laporan akhir program, data donatur, pengalihan sisa dana program, dan pengiriman angka donasi ke situs (opsional).
- **Modul 10 Akuntansi**: jurnal otomatis dari `mutasi_kas` dan `mutasi_dana` lewat `kategori.id_akun`, jurnal penyesuaian, tutup buku, laporan mengacu ISAK 335 per unit sekolah dan gabungan. Susunan laporan berupa templat yang bisa diubah.
- **Modul 11 ZIS dan kurban**: jemput zakat, data dan verifikasi mustahik, penyaluran dengan tanda terima, hak amil, peserta kurban (maksimal 7 orang per sapi patungan), rekap kurban. Data mustahik hanya terlihat oleh Sosmas dan pengurus inti.

## 14. Asumsi yang dibuat agar AI tidak menebak

Belum dikonfirmasi pengurus. Ikuti sebagai nilai bawaan dan letakkan di satu tempat agar mudah diubah.

| Kode | Asumsi |
| --- | --- |
| A-1 | Penanda `pembukuan_terpisah` hanya untuk TK, SD, Pesantren, dan SMP. Unit lain memakai rekening divisinya |
| A-2 | Dana tidak terikat boleh melebihi saldo dana dengan peringatan, selama saldo rekening cukup |
| A-3 | Bendahara boleh membatalkan pencairan yang keliru selama LPJ belum diterima |
| A-4 | Alokasi dana diusulkan Bendahara dan disetujui Ketua |
| A-5 | Titipan kurban dicatat dengan program kurban tahun berjalan |
| A-6 | Pembina tidak bisa membuka daftar transaksi |
| A-7 | Kategori dan kode akun pada 5.6 adalah usulan awal |
| A-8 | Nomor kwitansi dan bukti kas keluar berlaku untuk seluruh yayasan, bukan per divisi |
| A-9 | Cadangan disimpan 30 harian dan 12 bulanan |
| A-10 | Keluar otomatis tidak menghapus draf, agar isian yang belum terkirim tidak hilang |
| A-11 | Notifikasi HP dan email dikirim paling lambat sekitar satu menit setelah kejadian |

## 15. Pertanyaan terbuka

Tidak menghalangi T-01 sampai T-05, kecuali disebut lain.

| Kode | Pertanyaan | Nilai bawaan |
| --- | --- | --- |
| Q-1 | Siapa kepala tiap divisi dan siapa admin sistem? | Diisi saat pemasangan produksi (T-13) |
| Q-2 | Apakah pembuat aplikasi dibayar? Vercel Hobby hanya untuk nonkomersial | Tidak dibayar |
| Q-3 | Siapa yang mengatur DNS `al-ikhlas.xyz` untuk verifikasi domain Resend? Diperlukan sebelum OTP bisa dikirim ke pengurus | Pengelola situs. Saat pengembangan, tampilkan OTP di log Edge Function lokal |
| Q-4 | Tahun buku Januari sampai Desember, atau tahun ajaran? | Januari sampai Desember |
| Q-5 | Apakah zakat dikelola mandiri atau sebagai UPZ BAZNAS, dan berapa hak amilnya? | Mandiri. Dibahas di Tahap 2 |
| Q-6 | Apakah yayasan menerima wakaf uang atau hibah? | Belum, jenis dananya nonaktif |
| Q-7 | Seberapa rinci usaha binaan Ekonomi dicatat? | Hanya modal dan setoran hasil |
| Q-8 | Bolehkah divisi melihat total gabungan yayasan tanpa rincian? | Tidak |
| Q-9 | Siapa pemilik akun Supabase, Vercel, Resend, dan GitHub? | Email yayasan |
