# Pemulihan dari cadangan

Dilakukan saat data hilang, dan sebagai latihan setiap tiga bulan (NF-5). Pemulihan hanya bisa ke proyek Supabase yang masih kosong,
jadi data yang sedang dipakai tidak bisa tertimpa. Perlu Docker dan salinan repositori ini.

## Langkah

1. Buat proyek Supabase baru, lalu `npx supabase link --project-ref REF_BARU` dan `npx supabase db push --remote`.
   Jangan menambah pengguna. Bila ada migrasi yang lebih baru dari cadangan, pakai versi kode pada tanggal cadangan itu dulu.
2. Buat file `.env.pemulihan` di folder ini (tidak ikut ke Git). Tanpa tanda kutip:

```
DATABASE_URL=Session pooler proyek BARU
SUPABASE_URL=https://REF_BARU.supabase.co
STORAGE_REGION=wilayah proyek baru
STORAGE_KEY_ID=kunci S3 proyek baru
STORAGE_KEY_SECRET=kunci S3 proyek baru
KUNCI_CADANGAN=kunci yang disimpan saat pemasangan
DRIVE_CLIENT_ID=sama dengan di GitHub
DRIVE_CLIENT_SECRET=sama dengan di GitHub
DRIVE_TOKEN={...}
```

3. Lihat cadangan yang ada:

```powershell
docker run --rm --env-file .env.pemulihan -v "${PWD}/scripts:/scripts:ro" postgres:17-alpine sh -c "apk add -q rclone && sh /scripts/backup.sh list"
```

4. Pulihkan. Ganti tanggalnya:

```powershell
docker run --rm --env-file .env.pemulihan -v "${PWD}/scripts:/scripts:ro" postgres:17-alpine sh -c "apk add -q rclone && sh /scripts/backup.sh restore harian/2027-01-31.sql.gz"
```

   Bila ada yang gagal di tengah, tidak ada baris yang tersimpan. Perbaiki lalu ulangi.
5. Cocokkan angka yang tampil dengan laporan terakhir: jumlah transaksi, saldo rekening, saldo dana, jumlah foto.
6. Hapus `.env.pemulihan`.

**Bila ini latihan:** hapus proyek percobaannya, catat tanggal dan hasilnya di bawah.

**Bila ini sungguhan:** ulangi langkah 1.3 sampai 1.6 di [PEMASANGAN.md](PEMASANGAN.md) untuk proyek baru, ganti nilai di Vercel lalu
deploy ulang, dan ganti nilai Supabase di GitHub Actions. Semua orang masuk lagi dengan kata sandi yang sama.

## Isi cadangan

- `harian`: 30 terbaru. `bulanan`: 12 terbaru, isinya cadangan terakhir bulan itu.
- `lampiran`: semua foto dan PDF, tidak pernah dihapus.
- Di Google Drive, nama dan isi file tampak acak karena terenkripsi. Jangan dipindah atau diubah namanya.

## Catatan latihan

| Tanggal | Cadangan | Hasil |
| --- | --- | --- |
| 30 Desember 2026 | Data uji lokal, `npm run test:restore` | Berhasil, semua tabel sama persis, foto terbuka |
