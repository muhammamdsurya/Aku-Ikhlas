# Pemasangan produksi

Semua akun memakai email yayasan. Kunci diisi sendiri oleh pemilik akun, jangan dikirim lewat chat dan jangan masuk ke Git.
Data dan pengguna uji tidak boleh masuk ke proyek produksi, jadi jangan menjalankan `npm run setup` untuk produksi.

Kumpulkan semua kunci di file `.env.produksi` di folder ini (tidak ikut ke Git). Isinya terbagi tiga: Vercel, Supabase, dan GitHub.
Kunci VAPID, `RAHASIA_CADANGAN`, dan `KUNCI_CADANGAN` di dalamnya sudah dibuatkan, jadi dua perintah pembuat kunci di bawah
hanya perlu bila file itu hilang.

## 1. Supabase

1. Buat proyek baru di supabase.com, wilayah **Southeast Asia (Singapore)**. Wilayah tidak bisa diganti setelah proyek dibuat.
   Simpan kata sandi basis datanya.
2. Hubungkan dan kirim struktur basis data, lalu fungsinya:

```powershell
npx supabase login
```

```powershell
npx supabase link --project-ref REF_PROYEK
```

```powershell
npx supabase db push --remote --include-seed
```

```powershell
npx supabase functions deploy --use-api
```

`--remote` wajib, tanpa itu yang diisi adalah basis data lokal. `--include-seed` mengirim divisi dan unit awal (PRD 3.1).

Jangan memakai `supabase config push`. File itu berisi alamat komputer lokal.

3. **Authentication**, samakan nilai ini:

| Pengaturan | Nilai |
| --- | --- |
| Allow new users to sign up | mati |
| Anonymous sign-ins | mati |
| Minimum password length | 10 |
| Email OTP expiration | 300 detik |
| Email OTP length | 6 |
| Access token (JWT) expiry | 600 detik |
| Site URL | alamat aplikasi di Vercel |

4. **Authentication > Hooks**, nyalakan **Send Email**: jenis HTTPS, alamat
   `https://REF_PROYEK.supabase.co/functions/v1/kirim-email-auth`. Buat rahasianya, salin untuk langkah 5.
5. **Edge Functions > Secrets**:

| Nama | Isi |
| --- | --- |
| `RESEND_API_KEY` | dari Resend, izin kirim saja |
| `EMAIL_PENGIRIM` | misalnya `Aku-Ikhlas <keuangan@al-ikhlas.xyz>` |
| `SEND_EMAIL_HOOK_SECRET` | dari langkah 4, lengkap dengan `v1,whsec_` |
| `VAPID_PRIVATE_KEY` | kunci privat dari perintah di bawah |
| `APP_URL` | alamat aplikasi, `https://`, tanpa garis miring di akhir |
| `RAHASIA_CADANGAN` | teks acak panjang, sama dengan di GitHub |

Kunci notifikasi (publik untuk Vercel, privat untuk Supabase):

```powershell
node -e "const k=require('crypto').createECDH('prime256v1');k.generateKeys();console.log('publik',k.getPublicKey('base64url'));console.log('privat',k.getPrivateKey('base64url'))"
```

Teks acak:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

6. **SQL Editor**, sekali saja, agar notifikasi dan tugas harian berjalan:

```sql
select vault.create_secret('https://REF_PROYEK.supabase.co', 'alamat_proyek');
```

## 2. Resend

Tambahkan domain `al-ikhlas.xyz`, lalu pengelola situs memasang catatan DNS yang diminta.
Sebelum domain terverifikasi, kode OTP tidak bisa sampai ke pengurus.

## 3. Vercel

Impor repositori dari GitHub (repositori harus privat), lalu isi tiga nilai ini. Tidak ada kunci rahasia di Vercel.

| Nama | Isi |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://REF_PROYEK.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | kunci `sb_publishable_...` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | kunci publik dari langkah 1.5 |

## 4. Admin pertama

**Authentication > Users > Add user**: isi email dan kata sandi, centang Auto Confirm. Lalu di SQL Editor:

```sql
with orang as (
  insert into public.pengguna (id, nama, email)
  select id, 'NAMA ADMIN', email from auth.users where email = 'EMAIL ADMIN'
  returning id
)
insert into public.penugasan (id_pengguna, peran, mulai) select id, 'admin', current_date from orang;
```

Pengguna lain ditambahkan admin lewat aplikasi, menu Pengguna.

## 5. Cadangan malam

Berjalan setiap pukul 01.00 WIB lewat GitHub Actions, terenkripsi, ke Google Drive yayasan.
Google Drive memerlukan client ID sendiri: ikuti https://rclone.org/drive/#making-your-own-client-id,
lalu **Publish app**, karena dalam mode Testing izinnya habis setelah seminggu.

```powershell
winget install Rclone.Rclone
```

```powershell
rclone config create drive drive client_id=ID client_secret=RAHASIA scope=drive.file
```

```powershell
rclone config show drive
```

GitHub, **Settings > Secrets and variables > Actions**:

| Jenis | Nama | Isi |
| --- | --- | --- |
| Secret | `DATABASE_URL` | Supabase > Connect > **Session pooler** (port 5432) |
| Secret | `KUNCI_CADANGAN` | teks acak baru |
| Secret | `RAHASIA_CADANGAN` | sama dengan di Supabase |
| Secret | `DRIVE_CLIENT_ID`, `DRIVE_CLIENT_SECRET` | dari Google |
| Secret | `DRIVE_TOKEN` | nilai `token` dari `rclone config show`, satu baris `{...}` |
| Secret | `STORAGE_KEY_ID`, `STORAGE_KEY_SECRET` | Supabase > Storage > S3 > New access key |
| Variable | `STORAGE_REGION` | wilayah proyek, misalnya `ap-southeast-1` |
| Variable | `SUPABASE_URL` | `https://REF_PROYEK.supabase.co`, isi paling akhir karena ini yang menyalakan jadwal |

**Simpan `KUNCI_CADANGAN` di dua tempat aman di luar GitHub. Tanpa kunci ini cadangan tidak bisa dibuka siapa pun.**

## 6. Periksa

- Masuk dari HP, kode OTP datang lewat email.
- Pasang aplikasi ke layar utama, nyalakan notifikasi, lalu kirim satu pengajuan uji dan batalkan.
- GitHub > Actions > Cadangan malam > **Run workflow**, lalu Beranda admin menampilkan Berhasil.
- Lakukan satu kali pemulihan ke proyek percobaan: [PEMULIHAN.md](PEMULIHAN.md).

## 7. Data demo

Hanya sebelum pembukuan asli dimulai. Skripnya menolak bila sudah ada transaksi. Isian di bawah jangan disimpan ke Git.

1. Buka [supabase/demo.sql](../supabase/demo.sql), isi `email_demo` (alamat Gmail yang bisa dibuka) dan `sandi_demo` di bagian atas.
2. Tempel semua isinya di SQL Editor, lalu **Run** sekali.
3. Bila datanya sudah masuk tetapi akun demo masih nonaktif, isi dan jalankan [supabase/demo-akun.sql](../supabase/demo-akun.sql). Skrip itu
   juga untuk mengganti sandinya.

Masuk dengan `nama+AKUN@gmail.com`, misalnya `nama+ketua@gmail.com`. Semua kode masuk ke satu kotak surat itu.

Daftar yang bisa dibagikan ada di [AKUN-DEMO.md](AKUN-DEMO.md). Berkas ini, `demo.sql`, dan `demo-akun.sql` hanya ada di komputer pembuat,
tidak dikirim ke GitHub, karena diisi sandi.

Alur yang enak ditunjukkan: `staf.dkm` membuat pengajuan, `kepala.dkm` menyetujui, `bendahara` memeriksa, `ketua` menyetujui bila di atas Rp2.000.000,
lalu `bendahara` mencairkan.

**Sebelum dipakai sungguhan**, jalankan [supabase/bersihkan-demo.sql](../supabase/bersihkan-demo.sql) di SQL Editor. Yang dihapus: akun demo, rekening demo,
dan SEMUA transaksi, termasuk yang dicatat sendiri selama demo. Akun, divisi, rekening, dan program asli tetap ada. Jejak audit juga tetap (NF-4),
dan foto yang diunggah selama demo dihapus lewat menu Storage.

## 8. Memperbarui aplikasi

Jalankan setiap kali ada versi baru. `--include-seed` tidak dipakai lagi.

```powershell
npx supabase db push --remote
```

```powershell
npx supabase functions deploy --use-api
```

Terakhir kirim kode ke GitHub, lalu Vercel membuat versi baru sendiri.

## 9. Notifikasi tidak mau menyala

| Pesan | Yang dilakukan |
| --- | --- |
| `NotAllowedError` | HP: Setelan > Aplikasi > Chrome (dan Aku-Ikhlas) > Notifikasi > izinkan |
| `AbortError` | Matikan VPN, DNS pribadi, atau pemblokir iklan. Coba jaringan lain. Di Brave, nyalakan "Use Google services for push messaging" |
| `InvalidAccessError` | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` di Vercel salah atau kosong. Perbaiki, lalu Redeploy |

## 10. Mulai akuntansi

1. Buka Data master, Akun. Minta orang yang paham akuntansi memeriksa daftarnya.
2. Buka Akuntansi, Jurnal. Catat aset lama, utang, dan piutang per tanggal mulai. Saldo kas dan bank tidak perlu, sudah otomatis.
3. Setiap akhir tahun: rekonsiliasi Desember, jurnal penyusutan, lalu Akuntansi, Laporan, Tutup buku.
4. Unduh PDF tahunan untuk ditandatangani. Batas undang-undang adalah lima bulan setelah tahun berakhir.
