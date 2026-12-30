-- PRD 3.1 initial data. Idempotent, also used in production. No test data here.
insert into public.divisi (kode, nama) values
  ('DKM', 'Keagamaan (DKM)'),
  ('PDK', 'Pendidikan'),
  ('SOS', 'Sosial Masyarakat (Sosmas)'),
  ('SAR', 'Sarana & Prasarana (Sarpras)'),
  ('EKO', 'Ekonomi'), -- units added by admin
  ('UMU', 'Sekretariat & Umum')
on conflict (kode) do nothing;

insert into public.unit (id_divisi, nama, pembukuan_terpisah, aktif)
select d.id, u.nama, u.separate, u.aktif
from (values
  ('DKM', 'Ibadah', false, true),
  ('DKM', 'Dakwah & Taklim', false, true),
  ('DKM', 'Tarbiyah', false, true),
  ('PDK', 'TK', true, true),
  ('PDK', 'SD', true, true),
  ('PDK', 'Pesantren', true, true),
  ('PDK', 'SMP', true, false),
  ('SOS', 'Kemanusiaan', false, true),
  ('SOS', 'Ukhuwah', false, true),
  ('SOS', 'ZIS', false, true),
  ('SOS', 'Kesehatan', false, true),
  ('SAR', 'Kebersihan', false, true),
  ('SAR', 'Perawatan', false, true),
  ('SAR', 'Aset', false, true)
) as u (kode, nama, separate, aktif)
join public.divisi d using (kode)
on conflict (id_divisi, nama) do nothing;

-- PRD 5.2 and 5.6
insert into public.pengaturan (kunci, nilai) values ('batas_ketua', '2000000'), ('tenggat_lpj_hari', '14')
on conflict (kunci) do nothing;

insert into public.jenis_dana (nama, sifat, wajib_program, aktif) values
  ('Infaq rutin (GEBU)', 'tidak_terikat', false, true),
  ('Infaq langsung operasional', 'tidak_terikat', false, true),
  ('Infaq per event', 'terikat', true, true),
  ('Infaq khusus muhsinin', 'terikat', false, true),
  ('Hasil usaha tim Ekonomi', 'tidak_terikat', false, true),
  ('Penerimaan sekolah dan pesantren', 'tidak_terikat', false, true),
  ('Zakat maal', 'terikat', false, true),
  ('Zakat fitrah', 'terikat', false, true),
  ('Dana peserta kurban', 'titipan', true, true),
  ('Wakaf uang', 'terikat', false, false),
  ('Hibah', 'terikat', false, false)
on conflict (nama) do nothing;

insert into public.akun (kode, nama, kelompok) values
  ('1101', 'Kas tunai', 'aset'),
  ('1102', 'Bank', 'aset'),
  ('1201', 'Uang muka kegiatan', 'aset'),
  ('2101', 'Penerimaan belum teridentifikasi', 'liabilitas'),
  ('2102', 'Titipan peserta kurban', 'liabilitas'),
  ('3101', 'Aset neto tanpa pembatasan', 'aset_neto'),
  ('3102', 'Aset neto dengan pembatasan', 'aset_neto'),
  ('4101', 'Infaq dan sedekah', 'penghasilan'),
  ('4102', 'Zakat', 'penghasilan'),
  ('4103', 'Penerimaan pendidikan', 'penghasilan'),
  ('4104', 'Hasil usaha', 'penghasilan'),
  ('4199', 'Penghasilan lain', 'penghasilan'),
  ('5101', 'Operasional', 'beban'),
  ('5102', 'Honor', 'beban'),
  ('5103', 'Penyaluran sosial dan zakat', 'beban'),
  ('5104', 'Pemeliharaan dan peralatan', 'beban'),
  ('5105', 'Pengembangan usaha', 'beban'),
  ('5199', 'Beban lain', 'beban')
on conflict (kode) do nothing;

insert into public.kategori (nama, arah, id_akun)
select k.nama, k.arah, a.id
from (values
  ('2102', 'masuk', 'Setoran kurban'),
  ('2102', 'keluar', 'Pembelian hewan kurban'),
  ('2102', 'keluar', 'Operasional kurban'),
  ('4101', 'masuk', 'Kotak infaq'),
  ('4101', 'masuk', 'Infaq transfer'),
  ('4101', 'masuk', 'Infaq kegiatan'),
  ('4102', 'masuk', 'Zakat maal'),
  ('4102', 'masuk', 'Zakat fitrah'),
  ('4103', 'masuk', 'SPP'),
  ('4103', 'masuk', 'Uang pangkal'),
  ('4104', 'masuk', 'Setoran usaha binaan'),
  ('4199', 'masuk', 'Lain-lain'),
  ('5101', 'keluar', 'Listrik dan air'),
  ('5101', 'keluar', 'Alat tulis'),
  ('5101', 'keluar', 'Kebersihan'),
  ('5101', 'keluar', 'Transportasi'),
  ('5101', 'keluar', 'Konsumsi'),
  ('5102', 'keluar', 'Honor ustadz'),
  ('5102', 'keluar', 'Honor petugas'),
  ('5103', 'keluar', 'Santunan'),
  ('5103', 'keluar', 'Sembako'),
  ('5103', 'keluar', 'Penyaluran zakat'),
  ('5104', 'keluar', 'Perbaikan'),
  ('5104', 'keluar', 'Pembelian peralatan'),
  ('5105', 'keluar', 'Modal usaha binaan'),
  ('5199', 'keluar', 'Lain-lain')
) as k (kode, arah, nama)
join public.akun a using (kode)
on conflict (arah, nama) do nothing;
