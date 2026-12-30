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
