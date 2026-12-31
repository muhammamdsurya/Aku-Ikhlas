-- Modul 10: journals made from the ledger, adjusting journals, closing a year, figures for ISAK 335 reports.

-- Accounts of the automatic journal are found by `kunci`, so their code and name stay free to change.
alter table public.akun add column kunci text unique;
insert into public.akun (kode, nama, kelompok, kunci) values
  ('1101', 'Kas tunai', 'aset', 'kas'),
  ('1102', 'Bank', 'aset', 'bank'),
  ('1201', 'Uang muka kegiatan', 'aset', 'uang_muka'),
  ('2101', 'Penerimaan belum teridentifikasi', 'liabilitas', 'belum_teridentifikasi'),
  ('2102', 'Titipan peserta kurban', 'liabilitas', 'titipan'),
  ('3101', 'Aset neto tanpa pembatasan', 'aset_neto', 'aset_neto_bebas'),
  ('3102', 'Aset neto dengan pembatasan', 'aset_neto', 'aset_neto_terikat'),
  ('4199', 'Penghasilan lain', 'penghasilan', 'penghasilan_lain'),
  ('5199', 'Beban lain', 'beban', 'beban_lain')
on conflict (kode) do update set kunci = excluded.kunci where akun.kelompok = excluded.kelompok;
insert into public.akun (kode, nama, kelompok) values
  ('1301', 'Piutang', 'aset'),
  ('1401', 'Aset tetap', 'aset'),
  ('1402', 'Akumulasi penyusutan', 'aset'),
  ('2201', 'Utang', 'liabilitas'),
  ('5106', 'Penyusutan', 'beban')
on conflict (kode) do nothing;
do $$
begin
  if (select count(a.kunci) from public.akun a) <> 9 then
    raise exception 'The accounts of the automatic journal are incomplete.';
  end if;
end
$$;

-- Tables. Read and written by the functions below only, so nothing is granted. ----------------

create table public.jurnal (
  id uuid primary key default gen_random_uuid(),
  nomor text not null unique,
  tanggal date not null,
  keterangan text not null check (btrim(keterangan) <> ''),
  id_divisi uuid not null references public.divisi (id) on delete restrict,
  id_unit uuid, -- only units with their own books
  terikat boolean not null default false, -- restricted funds
  id_jurnal_asal uuid unique references public.jurnal (id) on delete restrict, -- the journal this one reverses
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default clock_timestamp(),
  foreign key (id_divisi, id_unit) references public.unit (id_divisi, id) on delete restrict
);
create index on public.jurnal (tanggal);

create table public.jurnal_rincian (
  id uuid primary key default gen_random_uuid(),
  id_jurnal uuid not null references public.jurnal (id) on delete restrict,
  urutan int not null,
  id_akun uuid not null references public.akun (id) on delete restrict,
  debit numeric(15, 2) not null check (debit >= 0),
  kredit numeric(15, 2) not null check (kredit >= 0),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  unique (id_jurnal, urutan),
  constraint satu_sisi check ((debit > 0) <> (kredit > 0))
);
create index on public.jurnal_rincian (id_akun);

create table public.buku_tahunan (
  id uuid primary key default gen_random_uuid(),
  tahun int not null unique check (tahun between 2000 and 2100),
  status text not null default 'ditutup' check (status in ('ditutup', 'dibuka')),
  alasan_buka text,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

alter table public.nomor_urut drop constraint nomor_urut_jenis_check, add constraint nomor_urut_jenis_check check (jenis in ('KW', 'BKK', 'JU'));
do $$
declare
  t text;
begin
  foreach t in array array['jurnal', 'jurnal_rincian', 'buku_tahunan'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.catat_audit()', t);
  end loop;
end
$$;
-- Append only, like the ledger
revoke update, delete, truncate on public.jurnal, public.jurnal_rincian from service_role;

-- Closed years --------------------------------------------------------------------------------

/* Last closed day. Closing a year also closes every year before it. */
create function public.buku_ditutup() returns date
language sql stable security definer set search_path = '' as $$
  select make_date(max(b.tahun), 12, 31) from public.buku_tahunan b where b.status = 'ditutup'
$$;

create function public.cek_buku() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock_shared(hashtextextended('buku', 0)); -- waits for tutup_buku
  if new.tanggal <= public.buku_ditutup() then
    raise exception 'Buku tahun % sudah ditutup. Minta Ketua membukanya.', extract(year from new.tanggal);
  end if;
  return new;
end
$$;
create trigger buku before insert on public.mutasi_kas for each row execute function public.cek_buku();
create trigger buku before insert on public.mutasi_dana for each row execute function public.cek_buku();
create trigger buku before insert on public.jurnal for each row execute function public.cek_buku();

-- Master data that would rewrite old journals -------------------------------------------------

create function public.jaga_akun() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.kunci is not null then
      raise exception 'Akun ini dipakai jurnal otomatis.';
    end if;
    return old;
  end if;
  if old.kunci is not null and not new.aktif then
    raise exception 'Akun ini dipakai jurnal otomatis.';
  end if;
  if new.kelompok <> old.kelompok and (
    old.kunci is not null or exists (select 1 from public.kategori k where k.id_akun = old.id)
    or exists (select 1 from public.jurnal_rincian r where r.id_akun = old.id)
  ) then
    raise exception 'Akun ini sudah dipakai, jadi kelompoknya tetap. Buat akun baru.';
  end if;
  return new;
end
$$;
create trigger jaga before update or delete on public.akun for each row execute function public.jaga_akun();

create function public.jaga_kategori() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id_akun <> old.id_akun and exists (
    select 1 from public.mutasi_dana m where m.id_kategori = old.id and m.tanggal <= public.buku_ditutup()
  ) then
    raise exception 'Kategori ini dipakai di buku yang sudah ditutup. Buat kategori baru.';
  end if;
  return new;
end
$$;
create trigger jaga before update on public.kategori for each row execute function public.jaga_kategori();

-- Journal lines -------------------------------------------------------------------------------

/*
 * Every journal line, debit positive. The lines of one source and owner always add up to 0.
 * Money handed out as an advance, or received without a known fund, has cash and fund rows on different days.
 * `id_antara` is the account in between: 1201 or 2101. `arus` marks the other side of cash, for the cash flow report.
 */
create view public.baris_jurnal with (security_invoker = true) as
with gerak as (
  select m.tanggal, m.sumber, m.id_sumber, m.dibuat_pada, m.id_divisi, m.id_unit, true as kas, m.nilai, null::boolean as terikat,
    case r.jenis
      when 'bank' then (select a.id from public.akun a where a.kunci = 'bank')
      else (select a.id from public.akun a where a.kunci = 'kas')
    end as id_akun
  from public.mutasi_kas m
  join public.rekening r on r.id = m.id_rekening
  union all
  select m.tanggal, m.sumber, m.id_sumber, m.dibuat_pada, m.id_divisi, m.id_unit, false, -m.nilai, j.sifat = 'terikat',
    case
      when j.sifat = 'titipan' then case when a.kelompok = 'liabilitas' then a.id else (select x.id from public.akun x where x.kunci = 'titipan') end
      when m.sumber = 'alokasi_dana' or t.id is not null then
        case j.sifat
          when 'terikat' then (select x.id from public.akun x where x.kunci = 'aset_neto_terikat')
          else (select x.id from public.akun x where x.kunci = 'aset_neto_bebas')
        end
      when a.id is not null then a.id
      when m.nilai > 0 then (select x.id from public.akun x where x.kunci = 'penghasilan_lain')
      else (select x.id from public.akun x where x.kunci = 'beban_lain')
    end
  from public.mutasi_dana m
  join public.jenis_dana j on j.id = m.id_jenis_dana
  left join public.kategori k on k.id = m.id_kategori
  left join public.akun a on a.id = k.id_akun
  left join public.penerimaan t on m.sumber = 'penerimaan' and t.id = m.id_sumber and t.jenis = 'saldo_awal'
),
baris as (
  select g.tanggal, g.sumber, g.id_sumber, g.dibuat_pada, g.id_divisi, g.id_unit, g.terikat,
    case when sisi.antara then g.id_antara else g.id_akun end as id_akun,
    case when sisi.antara then -g.nilai else g.nilai end as nilai,
    case when sisi.antara then g.kas else not g.kas and g.id_antara is null end as arus
  from (
    select g.*, case
      when g.sumber = 'lpj' or p.jenis = 'uang_muka' then (select a.id from public.akun a where a.kunci = 'uang_muka')
      when t.jenis = 'belum_teridentifikasi' then (select a.id from public.akun a where a.kunci = 'belum_teridentifikasi')
    end as id_antara
    from gerak g
    left join public.pengajuan p on g.sumber = 'pengajuan' and p.id = g.id_sumber and p.jenis = 'uang_muka'
    left join public.penerimaan t on g.sumber = 'penerimaan' and t.id = g.id_sumber and t.jenis = 'belum_teridentifikasi'
  ) g
  join (values (false), (true)) as sisi (antara) on not sisi.antara or g.id_antara is not null
  union all
  select j.tanggal, 'jurnal', j.id, j.dibuat_pada, j.id_divisi, j.id_unit,
    case a.kunci when 'aset_neto_bebas' then false when 'aset_neto_terikat' then true else j.terikat end,
    r.id_akun, r.debit - r.kredit, false
  from public.jurnal j
  join public.jurnal_rincian r on r.id_jurnal = j.id
  join public.akun a on a.id = r.id_akun
)
select b.tanggal, b.sumber, b.id_sumber, b.dibuat_pada, b.id_divisi, u.id as id_unit, b.id_akun, b.nilai, b.arus,
  a.kode, a.nama, a.kelompok, a.kunci,
  case when a.kelompok in ('aset_neto', 'penghasilan', 'beban') then coalesce(b.terikat, false) end as terikat
from baris b
join public.akun a on a.id = b.id_akun
left join public.unit u on u.id = b.id_unit and u.pembukuan_terpisah;
revoke all on public.baris_jurnal from anon, authenticated, service_role;

-- Reports -------------------------------------------------------------------------------------

/*
 * Two periods from one pass over the ledger: `baris` and, for the comparison, `pembanding`.
 * One row per account (and per restriction and kind for net assets), debit positive.
 * awal: everything before `dari`. lalu: everything before that year. arus: cash in minus cash out against this account.
 */
create function public.laporan_akuntansi(
  dari date, sampai date, id_divisi uuid default null, id_unit uuid default null, banding_dari date default null, banding_sampai date default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  all_rows boolean := public.lihat_semua();
  divisions uuid[] := public.divisi_penuh();
  combined boolean := not all_rows and public.punya_peran('{pembina}') and laporan_akuntansi.id_divisi is null;
  result jsonb;
begin
  perform public.wajib_peran('{kepala,sekretaris,bendahara,ketua,pengawas,pembina}');
  if dari is null or sampai is null or dari > sampai or banding_dari > banding_sampai then
    raise exception 'Periksa tanggal awal dan akhir.';
  end if;
  with daily as materialized (
    select b.id_akun, b.terikat, b.sumber, b.tanggal, b.arus,
      coalesce(sum(b.nilai) filter (where b.nilai > 0), 0) as debit, coalesce(-sum(b.nilai) filter (where b.nilai < 0), 0) as kredit
    from public.baris_jurnal b
    where b.tanggal <= greatest(sampai, banding_sampai)
      and (combined or all_rows or b.id_divisi = any (divisions))
      and (laporan_akuntansi.id_divisi is null or b.id_divisi = laporan_akuntansi.id_divisi)
      and (laporan_akuntansi.id_unit is null or b.id_unit = laporan_akuntansi.id_unit)
    group by 1, 2, 3, 4, 5
  ),
  figures as (
    select p.nama as bagian, a.id as id_akun, a.kode, a.nama, a.kelompok, a.kunci, d.terikat,
      case when a.kelompok = 'aset_neto' then case d.sumber when 'penerimaan' then 'saldo_awal' when 'alokasi_dana' then 'alokasi' else 'penyesuaian' end end as jenis,
      coalesce(sum(d.debit - d.kredit) filter (where d.tanggal < date_trunc('year', p.dari)), 0) as lalu,
      coalesce(sum(d.debit - d.kredit) filter (where d.tanggal < p.dari), 0) as awal,
      coalesce(sum(d.debit) filter (where d.tanggal >= p.dari), 0) as debit,
      coalesce(sum(d.kredit) filter (where d.tanggal >= p.dari), 0) as kredit,
      coalesce(sum(d.kredit - d.debit) filter (where d.tanggal >= p.dari and d.arus), 0) as arus
    from (values ('baris', dari, sampai), ('pembanding', banding_dari, banding_sampai)) as p (nama, dari, sampai)
    join daily d on d.tanggal <= p.sampai
    join public.akun a on a.id = d.id_akun
    group by 1, 2, 3, 4, 5, 6, 7, 8
  )
  select jsonb_build_object(
    'gabungan', combined, 'ditutup', public.buku_ditutup(),
    'baris', coalesce(jsonb_agg(to_jsonb(f) - 'bagian' order by f.kode, f.terikat, f.jenis) filter (where f.bagian = 'baris'), '[]'),
    'pembanding', coalesce(jsonb_agg(to_jsonb(f) - 'bagian' order by f.kode, f.terikat, f.jenis) filter (where f.bagian = 'pembanding'), '[]')
  ) into result from figures f;
  return result;
end
$$;

/*
 * Journal, newest first, 25 entries and one more to show that there is a next page.
 * With an account it is the ledger of that account: its own amounts and the running balance, income and expense from 1 January.
 */
create function public.jurnal_umum(
  dari date, sampai date, id_divisi uuid default null, id_unit uuid default null, id_akun uuid default null, halaman int default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  all_rows boolean := public.lihat_semua();
  divisions uuid[] := public.divisi_penuh();
  start_day date;
  result jsonb;
begin
  perform public.wajib_peran('{kepala,sekretaris,bendahara,ketua,pengawas}');
  if dari is null or sampai is null or dari > sampai or halaman is null or halaman < 0 then
    raise exception 'Periksa tanggal awal dan akhir.';
  end if;
  start_day := case
    when jurnal_umum.id_akun is null then dari
    when (select a.kelompok from public.akun a where a.id = jurnal_umum.id_akun) in ('penghasilan', 'beban') then date_trunc('year', dari)
    else '-infinity'
  end;

  with visible as (
    select b.* from public.baris_jurnal b
    where b.tanggal between start_day and sampai
      and (all_rows or b.id_divisi = any (divisions))
      and (jurnal_umum.id_divisi is null or b.id_divisi = jurnal_umum.id_divisi)
      and (jurnal_umum.id_unit is null or b.id_unit = jurnal_umum.id_unit)
      and (jurnal_umum.id_akun is null or b.id_akun = jurnal_umum.id_akun)
  ),
  entries as (
    select v.tanggal, v.sumber, v.id_sumber, min(v.dibuat_pada) as pada,
      coalesce(sum(v.nilai) filter (where v.nilai > 0), 0) as debit, coalesce(-sum(v.nilai) filter (where v.nilai < 0), 0) as kredit,
      sum(sum(v.nilai)) over (order by v.tanggal, min(v.dibuat_pada), v.id_sumber) as saldo
    from visible v group by 1, 2, 3
  ),
  page as (
    select * from entries e where e.tanggal >= dari
    order by e.tanggal desc, e.pada desc, e.id_sumber desc limit 26 offset halaman * 25
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'tanggal', e.tanggal, 'sumber', e.sumber, 'id_sumber', e.id_sumber, 'id_pengajuan', l.id_pengajuan,
    'debit', e.debit, 'kredit', e.kredit, 'saldo', case when jurnal_umum.id_akun is not null then e.saldo end,
    'nomor', coalesce(t.nomor_kwitansi, p.nomor_bukti, j.nomor),
    'keterangan', coalesce(
      j.keterangan, p.keperluan, k.nama, c.keterangan, a.alasan, h.penjelasan,
      case t.jenis when 'saldo_awal' then 'Saldo awal' when 'belum_teridentifikasi' then 'Belum teridentifikasi' end
    ),
    'bisa_dibalik', j.id is not null and j.id_jurnal_asal is null and not exists (select 1 from public.jurnal x where x.id_jurnal_asal = j.id),
    'rincian', case when jurnal_umum.id_akun is null then (
      select jsonb_agg(jsonb_build_object('kode', r.kode, 'nama', r.nama, 'debit', greatest(r.nilai, 0), 'kredit', greatest(-r.nilai, 0)) order by r.nilai < 0, r.kode)
      from (
        select v.kode, v.nama, sum(v.nilai) as nilai from visible v
        where v.tanggal = e.tanggal and v.sumber = e.sumber and v.id_sumber = e.id_sumber
        group by v.kode, v.nama, v.nilai > 0
      ) r
    ) end
  ) order by e.tanggal desc, e.pada desc, e.id_sumber desc), '[]') into result
  from page e
  left join public.penerimaan t on e.sumber = 'penerimaan' and t.id = e.id_sumber
  left join public.kategori k on k.id = t.id_kategori
  left join public.lpj l on e.sumber = 'lpj' and l.id = e.id_sumber
  left join public.pengajuan p on e.sumber = 'pengajuan' and p.id = e.id_sumber or p.id = l.id_pengajuan
  left join public.pemindahan_kas c on e.sumber = 'pemindahan_kas' and c.id = e.id_sumber
  left join public.alokasi_dana a on e.sumber = 'alokasi_dana' and a.id = e.id_sumber
  left join public.hitung_kas h on e.sumber = 'hitung_kas' and h.id = e.id_sumber
  left join public.jurnal j on e.sumber = 'jurnal' and j.id = e.id_sumber;
  return result;
end
$$;

-- Adjusting journals --------------------------------------------------------------------------

/* data: tanggal, keterangan, id_divisi, id_unit, terikat. rincian: [{ id_akun, debit, kredit }]. */
create function public.simpan_jurnal(data jsonb, rincian jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  input public.jurnal := jsonb_populate_record(null::public.jurnal, data);
  total record;
  locked text;
begin
  perform public.wajib_peran('{bendahara}');
  if input.tanggal is null then
    raise exception 'Isi tanggal.';
  end if;
  if input.tanggal > public.hari_ini() then
    raise exception 'Tanggal tidak boleh di masa depan.';
  end if;
  if coalesce(btrim(input.keterangan), '') = '' then
    raise exception 'Isi keterangannya.';
  end if;
  if not exists (select 1 from public.divisi d where d.id = input.id_divisi and d.aktif) then
    raise exception 'Pilih divisi yang aktif.';
  end if;
  if input.id_unit is not null and not exists (
    select 1 from public.unit u where u.id = input.id_unit and u.id_divisi = input.id_divisi and u.pembukuan_terpisah and u.aktif
  ) then
    raise exception 'Pilih unit dengan pembukuan terpisah.';
  end if;

  select count(*) as n, coalesce(sum(round(x.debit, 2)), 0) as debit, coalesce(sum(round(x.kredit, 2)), 0) as kredit,
    bool_and((coalesce(round(x.debit, 2), 0) > 0) <> (coalesce(round(x.kredit, 2), 0) > 0)
      and coalesce(x.debit, 0) >= 0 and coalesce(x.kredit, 0) >= 0
      and exists (select 1 from public.akun a where a.id = x.id_akun and a.aktif)) as valid
  into total from jsonb_to_recordset(rincian) as x (id_akun uuid, debit numeric, kredit numeric);
  if total.n < 2 or total.n > 50 or total.valid is not true then
    raise exception 'Isi minimal dua baris. Setiap baris punya akun dan satu nilai, debit atau kredit.';
  end if;
  if total.debit <> total.kredit then
    raise exception 'Debit dan kredit selisih %.', public.rupiah(abs(total.debit - total.kredit));
  end if;
  -- These follow the transactions, a journal would make them differ from the real balances (UG-1)
  select a.nama into locked from jsonb_to_recordset(rincian) as x (id_akun uuid) join public.akun a on a.id = x.id_akun
  where a.kunci in ('kas', 'bank', 'uang_muka', 'belum_teridentifikasi', 'titipan') limit 1;
  if locked is not null then
    raise exception '% hanya berubah lewat transaksi.', locked;
  end if;

  input.nomor := public.nomor_baru('JU', input.tanggal);
  insert into public.jurnal as j (nomor, tanggal, keterangan, id_divisi, id_unit, terikat)
  values (input.nomor, input.tanggal, left(btrim(input.keterangan), 300), input.id_divisi, input.id_unit, coalesce(input.terikat, false))
  returning j.id into input.id;
  insert into public.jurnal_rincian (id_jurnal, urutan, id_akun, debit, kredit)
  select input.id, x.urutan, (x.baris ->> 'id_akun')::uuid,
    coalesce(round((x.baris ->> 'debit')::numeric, 2), 0), coalesce(round((x.baris ->> 'kredit')::numeric, 2), 0)
  from jsonb_array_elements(rincian) with ordinality as x (baris, urutan);
  return input.nomor;
end
$$;

/* Corrections: the opposite of a journal, dated today. */
create function public.balikkan_jurnal(id uuid, alasan text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  source public.jurnal;
  number text;
  saved uuid;
begin
  perform public.wajib_peran('{bendahara}');
  select * into source from public.jurnal j where j.id = balikkan_jurnal.id for update;
  if source.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if coalesce(btrim(alasan), '') = '' then
    raise exception 'Isi alasannya.';
  end if;
  if source.id_jurnal_asal is not null or exists (select 1 from public.jurnal j where j.id_jurnal_asal = source.id) then
    raise exception 'Jurnal ini sudah dibalik.';
  end if;
  number := public.nomor_baru('JU', public.hari_ini());
  insert into public.jurnal as j (nomor, tanggal, keterangan, id_divisi, id_unit, terikat, id_jurnal_asal)
  values (number, public.hari_ini(), left(format('Pembalik %s: %s', source.nomor, btrim(alasan)), 300), source.id_divisi, source.id_unit, source.terikat, source.id)
  returning j.id into saved;
  insert into public.jurnal_rincian (id_jurnal, urutan, id_akun, debit, kredit)
  select saved, r.urutan, r.id_akun, r.kredit, r.debit from public.jurnal_rincian r where r.id_jurnal = source.id;
  return number;
end
$$;

-- Closing -------------------------------------------------------------------------------------

/* What is still open in a year. Only `menunggu` stops the closing, the others are a reminder. */
create function public.periksa_buku(tahun int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  last_day date;
begin
  perform public.wajib_peran('{bendahara}');
  if tahun is null or tahun not between 2000 and 2100 then
    raise exception 'Periksa tahunnya.';
  end if;
  last_day := make_date(tahun, 12, 31);
  return jsonb_build_object(
    'menunggu', (select count(*) from public.penerimaan p where p.status = 'menunggu_verifikasi' and p.tanggal <= last_day),
    'rekonsiliasi', (
      select count(*) from public.rekening r
      where r.jenis = 'bank' and exists (select 1 from public.mutasi_kas m where m.id_rekening = r.id and m.tanggal <= last_day)
        and not exists (select 1 from public.rekonsiliasi k where k.id_rekening = r.id and k.status = 'disahkan' and k.bulan >= make_date(periksa_buku.tahun, 12, 1))
    ),
    'uang_muka', (select count(*) from public.pengajuan p where p.status = 'dicairkan' and p.dicairkan_pada <= last_day)
  );
end
$$;

create function public.tutup_buku(tahun int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  last_day date;
  waiting int;
begin
  perform public.wajib_peran('{bendahara}');
  perform pg_advisory_xact_lock(hashtextextended('buku', 0));
  waiting := public.periksa_buku(tahun) ->> 'menunggu';
  last_day := make_date(tahun, 12, 31);
  if last_day >= public.hari_ini() then
    raise exception 'Tahun % belum berakhir.', tahun;
  end if;
  if last_day <= public.buku_ditutup() then
    raise exception 'Buku tahun % sudah ditutup.', tahun;
  end if;
  if waiting > 0 then
    raise exception 'Masih ada % uang masuk yang menunggu verifikasi.', waiting;
  end if;
  if exists (select 1 from public.baris_jurnal b where b.tanggal <= last_day group by b.id_divisi, b.id_unit having sum(b.nilai) <> 0) then
    raise exception 'Jurnal belum seimbang. Hubungi admin.';
  end if;
  insert into public.buku_tahunan as b (tahun) values (tutup_buku.tahun)
  on conflict on constraint buku_tahunan_tahun_key do update set status = 'ditutup', alasan_buka = null;
  perform public.catat_notifikasi(public.pemegang_peran('{ketua,pengawas}'), format('Buku %s ditutup', tahun), 'Laporan tahunan siap dibaca.', '/akuntansi');
end
$$;

create function public.buka_buku(tahun int, alasan text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.wajib_peran('{ketua}');
  perform pg_advisory_xact_lock(hashtextextended('buku', 0));
  if coalesce(btrim(alasan), '') = '' then
    raise exception 'Isi alasannya.';
  end if;
  if make_date(tahun, 12, 31) is distinct from public.buku_ditutup() then
    raise exception 'Hanya tahun terakhir yang ditutup yang bisa dibuka.';
  end if;
  update public.buku_tahunan b set status = 'dibuka', alasan_buka = btrim(alasan) where b.tahun = buka_buku.tahun;
  perform public.catat_notifikasi(public.pemegang_peran('{bendahara}'), format('Buku %s dibuka lagi', tahun), btrim(alasan), '/akuntansi');
end
$$;

grant execute on function
  public.laporan_akuntansi(date, date, uuid, uuid, date, date), public.jurnal_umum(date, date, uuid, uuid, uuid, int), public.simpan_jurnal(jsonb, jsonb),
  public.balikkan_jurnal(uuid, text), public.periksa_buku(int), public.tutup_buku(int), public.buka_buku(int, text)
to authenticated;
