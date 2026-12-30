-- T-05: transactions, ledger and support tables (PRD 5.3 to 5.5), their RLS, audit, Storage and laporan_ringkas.

-- Transactions (5.3) ---------------------------------------------------------

create table public.penerimaan (
  id uuid primary key default gen_random_uuid(),
  id_klien uuid not null unique,
  jenis text not null check (jenis in ('uang', 'kotak_infaq', 'barang', 'belum_teridentifikasi', 'saldo_awal')),
  tanggal date not null,
  id_divisi uuid not null references public.divisi (id) on delete restrict,
  id_unit uuid,
  id_program uuid references public.program (id) on delete restrict,
  id_jenis_dana uuid references public.jenis_dana (id) on delete restrict,
  id_kategori uuid references public.kategori (id) on delete restrict,
  id_rekening uuid references public.rekening (id) on delete restrict,
  nilai numeric(15, 2) not null check (nilai > 0),
  cara_bayar text check (cara_bayar in ('tunai', 'transfer', 'qris')),
  nama_donatur text,
  no_hp_donatur text,
  keterangan text,
  status text not null default 'draf' check (status in ('draf', 'menunggu_verifikasi', 'terverifikasi', 'dibatalkan')),
  nomor_kwitansi text unique,
  diverifikasi_oleh uuid references public.pengguna (id) on delete restrict,
  diverifikasi_pada timestamptz,
  alasan_batal text, -- also holds the return reason while the row is a draft
  dibuat_oleh uuid not null default auth.uid() references public.pengguna (id) on delete restrict,
  dibuat_pada timestamptz not null default now(),
  foreign key (id_divisi, id_unit) references public.unit (id_divisi, id) on delete restrict,
  constraint penerimaan_rekening check ((id_rekening is null) = (jenis = 'barang')),
  constraint penerimaan_dana check (id_jenis_dana is not null or jenis = 'belum_teridentifikasi'),
  constraint penerimaan_kategori check (id_kategori is not null or jenis in ('belum_teridentifikasi', 'saldo_awal')),
  constraint penerimaan_nomor check ((status in ('terverifikasi', 'dibatalkan')) = (nomor_kwitansi is not null))
);
create unique index penerimaan_saldo_awal on public.penerimaan (id_rekening)
  where jenis = 'saldo_awal' and status <> 'dibatalkan';

create table public.hitung_kotak_infaq (
  id uuid primary key default gen_random_uuid(),
  id_penerimaan uuid not null unique references public.penerimaan (id) on delete restrict,
  pecahan jsonb not null,
  saksi_1 text,
  saksi_2 text,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create table public.pengajuan (
  id uuid primary key default gen_random_uuid(),
  id_klien uuid not null unique,
  jenis text not null check (jenis in ('langsung', 'uang_muka', 'penggantian')),
  keperluan text not null check (btrim(keperluan) <> ''),
  tanggal_dibutuhkan date not null,
  tanggal_selesai_kegiatan date,
  id_divisi uuid not null references public.divisi (id) on delete restrict,
  id_unit uuid,
  id_program uuid references public.program (id) on delete restrict,
  id_jenis_dana uuid not null references public.jenis_dana (id) on delete restrict,
  id_penerima uuid references public.penerima_pembayaran (id) on delete restrict,
  nama_penerima text,
  nilai numeric(15, 2) not null check (nilai > 0),
  status text not null default 'draf' check (status in (
    'draf', 'menunggu_kepala', 'menunggu_bendahara', 'menunggu_ketua', 'disetujui', 'dicairkan', 'lpj_diajukan',
    'selesai', 'dikembalikan', 'ditolak', 'dibatalkan'
  )),
  perlu_ketua boolean not null default false,
  id_pemohon uuid not null default auth.uid() references public.pengguna (id) on delete restrict,
  id_lpj_asal uuid, -- foreign key below
  id_rekening_asal uuid references public.rekening (id) on delete restrict,
  dicairkan_pada date,
  nomor_bukti text unique,
  alasan text,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  foreign key (id_divisi, id_unit) references public.unit (id_divisi, id) on delete restrict,
  constraint pengajuan_selesai_kegiatan check (jenis <> 'uang_muka' or tanggal_selesai_kegiatan is not null),
  constraint pengajuan_cair check (
    status not in ('dicairkan', 'lpj_diajukan', 'selesai')
    or (id_rekening_asal is not null and dicairkan_pada is not null and nomor_bukti is not null)
  )
);

create table public.rincian_pengajuan (
  id uuid primary key default gen_random_uuid(),
  id_pengajuan uuid not null references public.pengajuan (id) on delete restrict,
  urutan int not null,
  uraian text not null check (btrim(uraian) <> ''),
  id_kategori uuid not null references public.kategori (id) on delete restrict,
  jumlah numeric(12, 2) not null check (jumlah > 0),
  harga_satuan numeric(15, 2) not null check (harga_satuan > 0),
  nilai numeric(15, 2) not null check (nilai > 0),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  unique (id_pengajuan, urutan)
);

create table public.persetujuan (
  id uuid primary key default gen_random_uuid(),
  id_pengajuan uuid not null references public.pengajuan (id) on delete restrict,
  tahap text not null check (tahap in ('kepala', 'bendahara', 'ketua')),
  hasil text not null check (hasil in ('setuju', 'kembalikan', 'tolak')),
  catatan text,
  id_pengguna uuid not null references public.pengguna (id) on delete restrict,
  pada timestamptz not null default clock_timestamp(),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  constraint persetujuan_catatan check (hasil = 'setuju' or btrim(catatan) <> '')
);
create index on public.persetujuan (id_pengajuan, pada);

create table public.lpj (
  id uuid primary key default gen_random_uuid(),
  id_pengajuan uuid not null unique references public.pengajuan (id) on delete restrict,
  total_nota numeric(15, 2) not null check (total_nota > 0),
  sisa_dikembalikan numeric(15, 2) not null check (sisa_dikembalikan >= 0),
  id_rekening_kembali uuid references public.rekening (id) on delete restrict,
  status text not null default 'draf' check (status in ('draf', 'diajukan', 'dikembalikan', 'diterima')),
  catatan text,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
alter table public.pengajuan add foreign key (id_lpj_asal) references public.lpj (id) on delete restrict;

create table public.rincian_lpj (
  id uuid primary key default gen_random_uuid(),
  id_lpj uuid not null references public.lpj (id) on delete restrict,
  urutan int not null,
  tanggal date not null,
  uraian text not null check (btrim(uraian) <> ''),
  id_kategori uuid not null references public.kategori (id) on delete restrict,
  nilai numeric(15, 2) not null check (nilai > 0),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  unique (id_lpj, urutan)
);

create table public.pemindahan_kas (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null,
  id_rekening_asal uuid not null references public.rekening (id) on delete restrict,
  id_rekening_tujuan uuid not null references public.rekening (id) on delete restrict,
  nilai numeric(15, 2) not null check (nilai > 0),
  keterangan text,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  check (id_rekening_asal <> id_rekening_tujuan)
);

create table public.alokasi_dana (
  id uuid primary key default gen_random_uuid(),
  id_rekening_asal uuid not null references public.rekening (id) on delete restrict,
  id_rekening_tujuan uuid not null references public.rekening (id) on delete restrict,
  id_jenis_dana uuid not null references public.jenis_dana (id) on delete restrict,
  id_program_asal uuid references public.program (id) on delete restrict,
  id_program_tujuan uuid references public.program (id) on delete restrict,
  nilai numeric(15, 2) not null check (nilai > 0),
  alasan text not null check (btrim(alasan) <> ''),
  status text not null default 'menunggu_ketua' check (status in ('menunggu_ketua', 'disetujui', 'ditolak')),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create table public.hitung_kas (
  id uuid primary key default gen_random_uuid(),
  id_rekening uuid not null references public.rekening (id) on delete restrict,
  tanggal date not null,
  saldo_catatan numeric(15, 2) not null,
  saldo_fisik numeric(15, 2) not null check (saldo_fisik >= 0),
  selisih numeric(15, 2) generated always as (saldo_fisik - saldo_catatan) stored,
  id_jenis_dana uuid references public.jenis_dana (id) on delete restrict,
  penjelasan text,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  constraint hitung_kas_selisih check (saldo_fisik = saldo_catatan or (id_jenis_dana is not null and btrim(penjelasan) <> ''))
);
create index on public.hitung_kas (id_rekening, tanggal desc);

-- Ledger (5.4), written by functions only ------------------------------------

create table public.mutasi_kas (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null,
  id_rekening uuid not null references public.rekening (id) on delete restrict,
  id_divisi uuid not null references public.divisi (id) on delete restrict, -- owner of the account
  id_unit uuid,
  nilai numeric(15, 2) not null check (nilai <> 0),
  sumber text not null check (sumber in ('penerimaan', 'pengajuan', 'lpj', 'pemindahan_kas', 'alokasi_dana', 'hitung_kas')),
  id_sumber uuid not null,
  keterangan text,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default clock_timestamp(),
  foreign key (id_divisi, id_unit) references public.unit (id_divisi, id) on delete restrict,
  unique (id_rekening, id)
);
create index on public.mutasi_kas (id_rekening, tanggal desc, dibuat_pada desc) include (nilai);
create index on public.mutasi_kas (id_divisi, tanggal);
create index on public.mutasi_kas (sumber, id_sumber);

create table public.mutasi_dana (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null,
  id_divisi uuid not null references public.divisi (id) on delete restrict,
  id_unit uuid, -- unit of the transaction, not only units with their own books
  id_program uuid references public.program (id) on delete restrict,
  id_jenis_dana uuid not null references public.jenis_dana (id) on delete restrict,
  id_kategori uuid references public.kategori (id) on delete restrict,
  nilai numeric(15, 2) not null check (nilai <> 0),
  sumber text not null check (sumber in ('penerimaan', 'pengajuan', 'lpj', 'alokasi_dana', 'hitung_kas')),
  id_sumber uuid not null,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default clock_timestamp(),
  foreign key (id_divisi, id_unit) references public.unit (id_divisi, id) on delete restrict
);
create index on public.mutasi_dana (id_divisi, id_jenis_dana, id_program) include (id_unit, nilai);
create index on public.mutasi_dana (tanggal);
create index on public.mutasi_dana (id_program) where id_program is not null;
create index on public.mutasi_dana (sumber, id_sumber);

create table public.nomor_urut (
  jenis text not null check (jenis in ('KW', 'BKK')),
  tahun int not null,
  terakhir int not null default 0,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  primary key (jenis, tahun)
);

create table public.mutasi_bank_impor (
  id uuid primary key default gen_random_uuid(),
  id_rekening uuid not null references public.rekening (id) on delete restrict,
  tanggal date not null,
  keterangan text not null default '',
  nilai numeric(15, 2) not null check (nilai <> 0),
  id_mutasi_kas uuid unique,
  status text not null default 'belum' check (status in ('belum', 'cocok', 'diabaikan')),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  foreign key (id_rekening, id_mutasi_kas) references public.mutasi_kas (id_rekening, id) on delete restrict,
  constraint impor_cocok check ((status = 'cocok') = (id_mutasi_kas is not null))
);
create index on public.mutasi_bank_impor (id_rekening, tanggal);

create table public.rekonsiliasi (
  id uuid primary key default gen_random_uuid(),
  id_rekening uuid not null references public.rekening (id) on delete restrict,
  bulan date not null check (extract(day from bulan) = 1),
  saldo_bank numeric(15, 2) not null,
  saldo_catatan numeric(15, 2) not null,
  status text not null default 'draf' check (status in ('draf', 'disahkan')),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  unique (id_rekening, bulan)
);

-- Support (5.5) ---------------------------------------------------------------

create table public.lampiran (
  id uuid primary key default gen_random_uuid(),
  -- 'pencairan' is the transfer proof of a pengajuan, 'pencairan_batal' the proof of a cancelled one
  sumber text not null check (sumber in ('penerimaan', 'pengajuan', 'pencairan', 'pencairan_batal', 'lpj')),
  id_sumber uuid not null,
  jalur_file text not null unique,
  nama_file text not null,
  tipe text not null check (tipe in ('image/jpeg', 'image/png', 'application/pdf')),
  ukuran int not null check (ukuran between 1 and 2097152),
  id_divisi uuid not null references public.divisi (id) on delete restrict,
  id_unit uuid,
  id_program uuid references public.program (id) on delete restrict,
  dibuat_oleh uuid not null default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index on public.lampiran (sumber, id_sumber);

create table public.notifikasi (
  id uuid primary key default gen_random_uuid(),
  id_pengguna uuid not null references public.pengguna (id) on delete restrict,
  judul text not null,
  isi text not null,
  tautan text not null,
  perlu_email boolean not null default false,
  dibaca_pada timestamptz,
  push_pada timestamptz,
  email_pada timestamptz,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index on public.notifikasi (id_pengguna, dibuat_pada desc);
create index on public.notifikasi (dibuat_pada) where push_pada is null or (perlu_email and email_pada is null);

create table public.langganan_notifikasi (
  id uuid primary key default gen_random_uuid(),
  id_pengguna uuid not null default auth.uid() references public.pengguna (id) on delete restrict,
  endpoint text not null unique,
  kunci jsonb not null,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index on public.langganan_notifikasi (id_pengguna);

-- NF-1: lists are ordered newest first
do $$
declare
  t text;
  newest text;
begin
  foreach t in array array['penerimaan', 'pengajuan'] loop
    newest := case t when 'penerimaan' then 'tanggal desc, dibuat_pada desc' else 'dibuat_pada desc' end;
    execute format('create index on public.%I (%s)', t, newest);
    execute format('create index on public.%I (id_divisi, %s)', t, newest);
    execute format('create index on public.%I (id_unit, %s) where id_unit is not null', t, newest);
    execute format('create index on public.%I (id_program, %s) where id_program is not null', t, newest);
    execute format('create index on public.%I (status, %s)', t, newest);
  end loop;
end
$$;
create index on public.penerimaan (id_rekening, tanggal, nilai); -- FR-3.5
create index on public.pengajuan (id_pemohon, status);

-- RLS (3.4, 3.5) ---------------------------------------------------------------

do $$
declare
  t text;
  scope text := '(select public.sesi_sah()) and (
    (select public.lihat_semua())
    or id_divisi = any ((select public.divisi_penuh())::uuid[])
    or id_unit = any ((select public.unit_terbatas())::uuid[])';
begin
  foreach t in array array[
    'penerimaan', 'hitung_kotak_infaq', 'pengajuan', 'rincian_pengajuan', 'persetujuan', 'lpj', 'rincian_lpj',
    'pemindahan_kas', 'alokasi_dana', 'hitung_kas', 'mutasi_kas', 'mutasi_dana', 'nomor_urut', 'mutasi_bank_impor',
    'rekonsiliasi', 'lampiran', 'notifikasi', 'langganan_notifikasi'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    if t <> 'nomor_urut' then -- closed
      execute format('grant select on public.%I to authenticated', t);
    end if;
  end loop;

  foreach t in array array['penerimaan', 'pengajuan', 'mutasi_dana', 'lampiran'] loop
    execute format(
      'create policy read on public.%I for select to authenticated using (%s or id_program = any ((select public.program_panitia())::uuid[])))',
      t, scope
    );
  end loop;
  execute format('create policy read on public.mutasi_kas for select to authenticated using (%s))', scope);

  foreach t in array array['pemindahan_kas', 'alokasi_dana'] loop
    execute format(
      'create policy read on public.%I for select to authenticated using ((select public.sesi_sah()) and (select public.lihat_semua()))', t
    );
  end loop;
end
$$;

-- These follow their parent row, whose own RLS applies inside the subquery.
create policy read on public.hitung_kotak_infaq for select to authenticated
  using ((select public.sesi_sah()) and exists (select 1 from public.penerimaan p where p.id = id_penerimaan));
create policy read on public.rincian_pengajuan for select to authenticated
  using ((select public.sesi_sah()) and exists (select 1 from public.pengajuan p where p.id = id_pengajuan));
create policy read on public.persetujuan for select to authenticated
  using ((select public.sesi_sah()) and exists (select 1 from public.pengajuan p where p.id = id_pengajuan));
create policy read on public.lpj for select to authenticated
  using ((select public.sesi_sah()) and exists (select 1 from public.pengajuan p where p.id = id_pengajuan));
create policy read on public.rincian_lpj for select to authenticated
  using ((select public.sesi_sah()) and exists (select 1 from public.lpj l where l.id = id_lpj));
create policy read on public.hitung_kas for select to authenticated
  using ((select public.sesi_sah()) and exists (select 1 from public.rekening r where r.id = id_rekening));
create policy read on public.mutasi_bank_impor for select to authenticated
  using ((select public.sesi_sah()) and exists (select 1 from public.rekening r where r.id = id_rekening));
create policy read on public.rekonsiliasi for select to authenticated
  using ((select public.sesi_sah()) and exists (select 1 from public.rekening r where r.id = id_rekening));

create policy own on public.notifikasi for select to authenticated
  using ((select public.sesi_sah()) and id_pengguna = (select auth.uid()));
create policy mark_read on public.notifikasi for update to authenticated
  using ((select public.sesi_sah()) and id_pengguna = (select auth.uid()))
  with check ((select public.sesi_sah()) and id_pengguna = (select auth.uid()));
grant update (dibaca_pada) on public.notifikasi to authenticated;
create policy own on public.langganan_notifikasi for select to authenticated
  using ((select public.sesi_sah()) and id_pengguna = (select auth.uid()));

-- The ledger is append only, for the secret key too.
revoke update, delete, truncate on public.mutasi_kas, public.mutasi_dana from service_role;

-- FR-7.1
do $$
declare
  t text;
begin
  foreach t in array array[
    'penerimaan', 'hitung_kotak_infaq', 'pengajuan', 'rincian_pengajuan', 'persetujuan', 'lpj', 'rincian_lpj',
    'pemindahan_kas', 'alokasi_dana', 'hitung_kas', 'mutasi_bank_impor', 'rekonsiliasi'
  ] loop
    execute format(
      'create trigger audit after insert or update or delete on public.%I for each row execute function public.catat_audit()', t
    );
  end loop;
end
$$;

-- Attachments (NF-2) -----------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bukti', 'bukti', false, 2097152, array['image/jpeg', 'image/png', 'application/pdf']);

-- Upload: only a path registered by the same user within the last hour. No update or delete policy, so files never change.
create policy bukti_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'bukti' and (select public.sesi_sah()) and exists (
    select 1 from public.lampiran l
    where l.jalur_file = name and l.dibuat_oleh = (select auth.uid()) and l.dibuat_pada > now() - interval '1 hour'
  )
);
create policy bukti_read on storage.objects for select to authenticated using (
  bucket_id = 'bukti' and (select public.sesi_sah())
  and exists (select 1 from public.lampiran l where l.jalur_file = name) -- lampiran RLS applies here
);

create function public.daftarkan_lampiran(sumber text, id_sumber uuid, tipe text, ukuran int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  parent record;
  total int;
  path text;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  if ukuran is null or ukuran not between 1 and 2097152 then
    raise exception 'Berkas terlalu besar. Maksimal 2 MB.';
  end if;
  if tipe is null or tipe not in ('image/jpeg', 'image/png', 'application/pdf') then
    raise exception 'Gunakan foto JPG, PNG, atau PDF.';
  end if;

  -- Whoever may still change the parent row
  if sumber = 'penerimaan' then
    select p.id_divisi, p.id_unit, p.id_program into parent from public.penerimaan p
    where p.id = daftarkan_lampiran.id_sumber and p.status = 'draf' and p.dibuat_oleh = auth.uid();
  elsif sumber = 'pengajuan' then
    select p.id_divisi, p.id_unit, p.id_program into parent from public.pengajuan p
    where p.id = daftarkan_lampiran.id_sumber and p.status in ('draf', 'dikembalikan') and p.id_pemohon = auth.uid();
  elsif sumber = 'pencairan' then
    select p.id_divisi, p.id_unit, p.id_program into parent from public.pengajuan p
    where p.id = daftarkan_lampiran.id_sumber and p.status = 'disetujui' and public.punya_peran('{bendahara}');
  elsif sumber = 'lpj' then
    select p.id_divisi, p.id_unit, p.id_program into parent
    from public.lpj l join public.pengajuan p on p.id = l.id_pengajuan
    where l.id = daftarkan_lampiran.id_sumber and l.status in ('draf', 'dikembalikan') and p.id_pemohon = auth.uid();
  else
    raise exception 'Data tidak ditemukan.';
  end if;
  if not found then
    raise exception 'Data tidak ditemukan atau tidak bisa diubah lagi.';
  end if;

  select count(*) into total from public.lampiran l
  where l.sumber = daftarkan_lampiran.sumber and l.id_sumber = daftarkan_lampiran.id_sumber;
  if total >= 30 then
    raise exception 'Lampiran sudah terlalu banyak.';
  end if;

  path := format('%s/%s/%s.%s', sumber, id_sumber, gen_random_uuid(),
    case tipe when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'pdf' end);
  insert into public.lampiran (sumber, id_sumber, jalur_file, nama_file, tipe, ukuran, id_divisi, id_unit, id_program)
  values (sumber, id_sumber, path, 'Bukti ' || total + 1, tipe, ukuran, parent.id_divisi, parent.id_unit, parent.id_program);
  return path;
end
$$;
grant execute on function public.daftarkan_lampiran(text, uuid, text, int) to authenticated;

-- True when at least one registered file was really uploaded.
create function public.ada_lampiran(sumber text, id_sumber uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lampiran l join storage.objects o on o.bucket_id = 'bukti' and o.name = l.jalur_file
    where l.sumber = $1 and l.id_sumber = $2
  )
$$;

-- Notifications ------------------------------------------------------------------

/* Active users holding one of these roles today. For kepala and sekretaris, pass the division. */
create function public.pemegang_peran(roles public.peran[], id_divisi uuid default null) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.id_pengguna), '{}')
  from public.penugasan p
  join public.pengguna u on u.id = p.id_pengguna and u.aktif
  where p.peran = any (roles)
    and public.hari_ini() between p.mulai and coalesce(p.berakhir, 'infinity')
    and (
      $2 is null
      or p.id_divisi = $2
      or p.peran = 'sekretaris' and exists (select 1 from public.divisi d where d.id = $2 and d.kode = 'UMU')
    )
$$;

/* FR-7.7: never put donor names or account numbers in the text. */
create function public.catat_notifikasi(penerima uuid[], judul text, isi text, tautan text, perlu_email boolean default false) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifikasi (id_pengguna, judul, isi, tautan, perlu_email)
  select distinct u.id, $2, $3, $4, $5 from unnest(penerima) as u (id) where u.id is distinct from auth.uid()
$$;

-- Close a program (FR-2.4) ---------------------------------------------------------

create function public.tutup_program(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target public.program;
begin
  perform public.wajib_peran('{kepala,sekretaris,bendahara}');
  select * into target from public.program g where g.id = tutup_program.id for update;
  if target.id is null
    or (public.punya_peran('{bendahara}') or target.id_divisi = any (public.divisi_dipimpin())) is not true then
    raise exception 'Data tidak ditemukan.';
  end if;
  if target.status = 'ditutup' then
    raise exception 'Program sudah ditutup.';
  end if;
  if exists (
    select 1 from public.pengajuan p
    where p.id_program = target.id and p.jenis = 'uang_muka' and p.status in ('dicairkan', 'lpj_diajukan')
  ) then
    raise exception 'Masih ada uang muka yang belum selesai.';
  end if;
  if exists (
    select 1 from public.mutasi_dana m where m.id_program = target.id group by m.id_jenis_dana having sum(m.nilai) > 0
  ) then
    raise exception 'Masih ada sisa dana program. Alokasikan dulu.';
  end if;
  update public.program g set status = 'ditutup' where g.id = target.id;
end
$$;
grant execute on function public.tutup_program(uuid) to authenticated;

-- Report (6.4, FR-6.2, FR-6.3) ------------------------------------------------------

/*
 * One result for the screen, PDF and Excel. Pembina gets the whole foundation without division or unit.
 *   total:   income and expense without titipan, titipan on its own
 *   rincian: per group, division, unit, category and fund. Positive in the direction of the group
 *   dana:    opening, in, out and closing per owner, fund and program
 *   kas:     cash and bank of the owners in view, null when the caller sees no account
 */
create function public.laporan_ringkas(dari date, sampai date, id_divisi uuid default null, id_unit uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  all_rows boolean := public.lihat_semua();
  divisions uuid[] := public.divisi_penuh();
  units uuid[] := public.unit_terbatas();
  programs uuid[] := public.program_panitia();
  combined boolean := not all_rows and public.punya_peran('{pembina}') and laporan_ringkas.id_divisi is null;
  result jsonb;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara,ketua,pengawas,pembina}');
  if dari is null or sampai is null or dari > sampai then
    raise exception 'Periksa tanggal awal dan akhir.';
  end if;

  with visible as (
    select m.*, u.nama as unit, u.pembukuan_terpisah
    from public.mutasi_dana m
    left join public.unit u on u.id = m.id_unit
    where m.tanggal <= sampai
      and (combined or all_rows or m.id_divisi = any (divisions) or m.id_unit = any (units) or m.id_program = any (programs))
      and (laporan_ringkas.id_divisi is null or m.id_divisi = laporan_ringkas.id_divisi)
      and (laporan_ringkas.id_unit is null or m.id_unit = laporan_ringkas.id_unit)
  ),
  detail as (
    select
      case
        when v.sumber = 'penerimaan' and p.jenis = 'saldo_awal' then 'saldo_awal'
        when v.sumber = 'penerimaan' then 'penerimaan'
        when v.sumber in ('pengajuan', 'lpj') then 'pengeluaran'
        when v.sumber = 'hitung_kas' then 'selisih'
        else 'alokasi'
      end as kelompok,
      case when combined then null else v.id_divisi end as id_divisi,
      case when combined then null else v.id_unit end as id_unit,
      case when combined then null else v.unit end as unit,
      v.id_kategori, v.id_jenis_dana, sum(v.nilai) as nilai
    from visible v
    left join public.penerimaan p on v.sumber = 'penerimaan' and p.id = v.id_sumber
    where v.tanggal >= dari
    group by 1, 2, 3, 4, 5, 6
    having sum(v.nilai) <> 0
  ),
  lines as (
    select d.kelompok, d.id_divisi, s.nama as divisi, d.id_unit, d.unit, d.id_kategori, k.nama as kategori,
      d.id_jenis_dana, j.nama as jenis_dana, j.sifat,
      case when d.kelompok = 'pengeluaran' then -d.nilai else d.nilai end as nilai
    from detail d
    join public.jenis_dana j on j.id = d.id_jenis_dana
    left join public.divisi s on s.id = d.id_divisi
    left join public.kategori k on k.id = d.id_kategori
  ),
  funds as (
    select
      case when combined then null else v.id_divisi end as id_divisi,
      case when not combined and v.pembukuan_terpisah then v.id_unit end as id_unit,
      case when not combined and v.pembukuan_terpisah then v.unit end as unit,
      v.id_jenis_dana,
      case when combined then null else v.id_program end as id_program,
      coalesce(sum(v.nilai) filter (where v.tanggal < dari), 0) as saldo_awal,
      coalesce(sum(v.nilai) filter (where v.tanggal >= dari and v.nilai > 0), 0) as masuk,
      coalesce(-sum(v.nilai) filter (where v.tanggal >= dari and v.nilai < 0), 0) as keluar,
      sum(v.nilai) as saldo_akhir
    from visible v
    group by 1, 2, 3, 4, 5
  ),
  cash as (
    select
      coalesce(sum(m.nilai) filter (where m.tanggal < dari), 0) as saldo_awal,
      coalesce(sum(m.nilai) filter (where m.tanggal >= dari and m.sumber <> 'pemindahan_kas' and m.nilai > 0), 0) as masuk,
      coalesce(-sum(m.nilai) filter (where m.tanggal >= dari and m.sumber <> 'pemindahan_kas' and m.nilai < 0), 0) as keluar,
      coalesce(sum(m.nilai), 0) as saldo_akhir
    from public.mutasi_kas m
    where m.tanggal <= sampai
      and (combined or all_rows or m.id_divisi = any (divisions) or m.id_unit = any (units))
      and (laporan_ringkas.id_divisi is null or m.id_divisi = laporan_ringkas.id_divisi)
      and (laporan_ringkas.id_unit is null or m.id_unit = laporan_ringkas.id_unit)
  )
  select jsonb_build_object(
    'gabungan', combined,
    'total', (
      select jsonb_build_object(
        'penerimaan', coalesce(sum(l.nilai) filter (where l.kelompok = 'penerimaan' and l.sifat <> 'titipan'), 0),
        'pengeluaran', coalesce(sum(l.nilai) filter (where l.kelompok = 'pengeluaran' and l.sifat <> 'titipan'), 0),
        'titipan_masuk', coalesce(sum(l.nilai) filter (where l.kelompok = 'penerimaan' and l.sifat = 'titipan'), 0),
        'titipan_keluar', coalesce(sum(l.nilai) filter (where l.kelompok = 'pengeluaran' and l.sifat = 'titipan'), 0)
      ) from lines l
    ),
    'rincian', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.divisi, l.unit nulls first, l.kelompok, l.kategori, l.jenis_dana) from lines l
    ), '[]'),
    'dana', coalesce((
      select jsonb_agg(
        to_jsonb(f) || jsonb_build_object('divisi', s.nama, 'jenis_dana', j.nama, 'sifat', j.sifat, 'program', g.nama)
        order by s.nama, f.unit nulls first, j.nama, g.nama nulls first
      )
      from funds f
      join public.jenis_dana j on j.id = f.id_jenis_dana
      left join public.divisi s on s.id = f.id_divisi
      left join public.program g on g.id = f.id_program
    ), '[]'),
    'kas', case when combined or all_rows or divisions <> '{}' or exists (
        select 1 from public.unit u where u.id = any (units) and u.pembukuan_terpisah
      ) then (select to_jsonb(c) from cash c) end
  ) into result;
  return result;
end
$$;
grant execute on function public.laporan_ringkas(date, date, uuid, uuid) to authenticated;
