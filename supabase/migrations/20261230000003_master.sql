-- T-04: master data (PRD 5.2), programs (FR-2.4), Batas Ketua (FR-2.2), audit trigger (FR-7.1).

create table public.jenis_dana (
  id uuid primary key default gen_random_uuid(),
  nama text not null unique check (btrim(nama) <> ''),
  sifat text not null check (sifat in ('tidak_terikat', 'terikat', 'titipan')),
  wajib_program boolean not null default false,
  aktif boolean not null default true,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create table public.akun (
  id uuid primary key default gen_random_uuid(),
  kode text not null unique check (btrim(kode) <> ''),
  nama text not null check (btrim(nama) <> ''),
  kelompok text not null check (kelompok in ('aset', 'liabilitas', 'aset_neto', 'penghasilan', 'beban')),
  aktif boolean not null default true,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create table public.kategori (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (btrim(nama) <> ''),
  arah text not null check (arah in ('masuk', 'keluar')),
  id_akun uuid not null references public.akun (id) on delete restrict,
  aktif boolean not null default true,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  unique (arah, nama)
);

create table public.rekening (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (btrim(nama) <> ''),
  jenis text not null check (jenis in ('bank', 'kas_tunai', 'kas_kecil')),
  nama_bank text,
  nomor text,
  id_divisi uuid not null references public.divisi (id) on delete restrict,
  id_unit uuid,
  pagu numeric(15, 2) check (pagu > 0),
  penanggung_jawab uuid references public.pengguna (id) on delete restrict,
  aktif boolean not null default true,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  foreign key (id_divisi, id_unit) references public.unit (id_divisi, id) on delete restrict,
  unique nulls not distinct (id_divisi, id_unit, nama),
  constraint rekening_pagu check (pagu is null or jenis = 'kas_kecil')
);

create table public.penerima_pembayaran (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (btrim(nama) <> ''),
  jenis text not null check (jenis in ('vendor', 'perorangan')),
  nama_bank text,
  nomor_rekening text check (nomor_rekening ~ '^[0-9]{6,30}$'),
  empat_digit_akhir text generated always as (right(nomor_rekening, 4)) stored,
  aktif boolean not null default true,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  unique nulls not distinct (nama, nomor_rekening)
);

create table public.program (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (btrim(nama) <> ''),
  id_divisi uuid not null references public.divisi (id) on delete restrict,
  id_unit uuid,
  target numeric(15, 2) check (target > 0),
  mulai date not null,
  selesai date not null,
  penanggung_jawab uuid references public.pengguna (id) on delete restrict,
  status text not null default 'berjalan' check (status in ('berjalan', 'ditutup')),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  foreign key (id_divisi, id_unit) references public.unit (id_divisi, id) on delete restrict,
  constraint program_dates check (selesai >= mulai)
);
create index on public.program (id_divisi, id_unit);

create table public.pengaturan (
  id uuid primary key default gen_random_uuid(),
  kunci text not null unique,
  nilai jsonb not null,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

alter table public.penugasan
  add foreign key (id_program) references public.program (id) on delete restrict;
create index on public.penugasan (id_program) where id_program is not null;

-- UG-2: only units with their own books own an account.
create function public.cek_unit_rekening() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id_unit is not null
    and not exists (select 1 from public.unit u where u.id = new.id_unit and u.pembukuan_terpisah) then
    raise exception 'Unit ini memakai rekening divisinya. Kosongkan unit.';
  end if;
  return new;
end
$$;
create trigger owner before insert or update on public.rekening
  for each row execute function public.cek_unit_rekening();

-- Audit (FR-7.1) -------------------------------------------------------------

create function public.catat_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  new_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  any_row jsonb := coalesce(new_row, old_row);
  secret text;
begin
  if old_row = new_row then
    return null;
  end if;
  foreach secret in array array['hash_kode', 'hash_token', 'nomor_rekening'] loop
    if old_row ->> secret is not null then
      old_row := jsonb_set(old_row, array[secret], '"***"');
    end if;
    if new_row ->> secret is not null then
      new_row := jsonb_set(new_row, array[secret], '"***"');
    end if;
  end loop;
  insert into public.jejak_audit (id_pengguna, tindakan, tabel, id_baris, nilai_lama, nilai_baru)
  values (
    coalesce(auth.uid(), case when tg_op = 'INSERT' then (any_row ->> 'dibuat_oleh')::uuid end),
    case tg_op when 'INSERT' then 'tambah' when 'UPDATE' then 'ubah' else 'hapus' end,
    tg_table_name,
    coalesce(any_row ->> 'id', any_row ->> 'id_sesi')::uuid,
    old_row,
    new_row
  );
  return null;
end
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'pengguna', 'divisi', 'unit', 'penugasan', 'kode_otp', 'perangkat_terverifikasi', 'sesi_lolos_otp',
    'jenis_dana', 'akun', 'kategori', 'rekening', 'penerima_pembayaran', 'program', 'pengaturan'
  ] loop
    execute format(
      'create trigger audit after insert or update or delete on public.%I for each row execute function public.catat_audit()', t
    );
  end loop;
end
$$;

-- Helpers --------------------------------------------------------------------

-- 3.2: a committee member loses access when the program is closed.
create or replace function public.program_panitia() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.id_program), '{}')
  from public.penugasan p
  join public.program g on g.id = p.id_program and g.status = 'berjalan'
  where p.id_pengguna = auth.uid() and p.peran = 'panitia'
    and public.hari_ini() between p.mulai and coalesce(p.berakhir, 'infinity')
$$;

-- Divisions the caller leads: kepala, and sekretaris for UMU.
create function public.divisi_dipimpin() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct d.id), '{}')
  from public.penugasan p
  join public.divisi d on p.peran = 'kepala' and d.id = p.id_divisi or p.peran = 'sekretaris' and d.kode = 'UMU'
  where p.id_pengguna = auth.uid()
    and public.hari_ini() between p.mulai and coalesce(p.berakhir, 'infinity')
$$;
grant execute on function public.divisi_dipimpin() to authenticated;

-- RLS (3.5) -----------------------------------------------------------------

alter table public.jenis_dana enable row level security;
alter table public.akun enable row level security;
alter table public.kategori enable row level security;
alter table public.rekening enable row level security;
alter table public.penerima_pembayaran enable row level security;
alter table public.program enable row level security;
alter table public.pengaturan enable row level security;

grant select on public.jenis_dana, public.akun, public.kategori, public.rekening, public.program, public.pengaturan
  to authenticated;
-- AK-7: nomor_rekening is left out on purpose.
grant select (id, nama, jenis, nama_bank, empat_digit_akhir, aktif, dibuat_pada)
  on public.penerima_pembayaran to authenticated;

create policy read on public.jenis_dana for select to authenticated using ((select public.sesi_sah()));
create policy read on public.akun for select to authenticated using ((select public.sesi_sah()));
create policy read on public.kategori for select to authenticated using ((select public.sesi_sah()));
create policy read on public.pengaturan for select to authenticated using ((select public.sesi_sah()));
create policy read on public.penerima_pembayaran for select to authenticated using (
  (select public.sesi_sah())
  and (select public.punya_peran('{staf,panitia,kepala,sekretaris,bendahara,ketua,pengawas}'))
);
create policy read on public.rekening for select to authenticated using (
  (select public.sesi_sah()) and (
    (select public.lihat_semua())
    or id_divisi = any ((select public.divisi_penuh())::uuid[])
    or id_unit = any ((select public.unit_terbatas())::uuid[])
  )
);
create policy read on public.program for select to authenticated using (
  (select public.sesi_sah()) and (
    (select public.lihat_semua())
    or id_divisi = any ((select public.divisi_penuh())::uuid[])
    or id_unit = any ((select public.unit_terbatas())::uuid[])
    or id = any ((select public.program_panitia())::uuid[])
  )
);

-- FR-2.4: whoever manages a program sees its committee.
create policy read_committee on public.penugasan for select to authenticated using (
  peran = 'panitia' and (select public.sesi_sah()) and (
    (select public.punya_peran('{bendahara}'))
    or exists (
      select 1 from public.program g
      where g.id = id_program and g.id_divisi = any ((select public.divisi_dipimpin())::uuid[])
    )
  )
);

-- FR-2.1: bendahara edits listed columns. Owner, kind and direction are fixed once created.
grant insert (nama, sifat, wajib_program, aktif), update (nama, wajib_program, aktif), delete
  on public.jenis_dana to authenticated;
grant insert (kode, nama, kelompok, aktif), update (kode, nama, kelompok, aktif), delete on public.akun to authenticated;
grant insert (nama, arah, id_akun, aktif), update (nama, id_akun, aktif), delete on public.kategori to authenticated;
grant insert (nama, jenis, nama_bank, nomor, id_divisi, id_unit, pagu, penanggung_jawab, aktif),
  update (nama, nama_bank, nomor, pagu, penanggung_jawab, aktif), delete on public.rekening to authenticated;
grant insert (nama, jenis, nama_bank, nomor_rekening, aktif), update (nama, jenis, nama_bank, nomor_rekening, aktif), delete
  on public.penerima_pembayaran to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['jenis_dana', 'akun', 'kategori', 'rekening', 'penerima_pembayaran'] loop
    execute format(
      'create policy manage on public.%I for all to authenticated
        using ((select public.sesi_sah()) and (select public.punya_peran(''{bendahara}'')))
        with check ((select public.sesi_sah()) and (select public.punya_peran(''{bendahara}'')))', t
    );
  end loop;
end
$$;

-- Functions (6.4) --------------------------------------------------------------

create function public.nomor_rekening_penuh(id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.wajib_peran('{bendahara}');
  return (select p.nomor_rekening from public.penerima_pembayaran p where p.id = nomor_rekening_penuh.id);
end
$$;

create function public.ubah_batas_ketua(nilai numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.wajib_peran('{ketua}');
  if (nilai > 0) is not true then
    raise exception 'Isi batas lebih dari nol.';
  end if;
  update public.pengaturan p set nilai = to_jsonb(ubah_batas_ketua.nilai) where p.kunci = 'batas_ketua';
end
$$;

create function public.simpan_program(data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  input public.program := jsonb_populate_record(null::public.program, data);
  saved public.program;
begin
  perform public.wajib_peran('{kepala,sekretaris,bendahara}');

  if input.id is not null then
    select * into saved from public.program where id = input.id for update;
  end if;
  if (public.punya_peran('{bendahara}')
      or coalesce(saved.id_divisi, input.id_divisi) = any (public.divisi_dipimpin())) is not true
    or (input.id is not null and saved.id is null) then
    raise exception 'Data tidak ditemukan.';
  end if;

  if input.id is null then
    insert into public.program (nama, id_divisi, id_unit, target, mulai, selesai, penanggung_jawab)
    values (btrim(input.nama), input.id_divisi, input.id_unit, input.target, input.mulai, input.selesai, input.penanggung_jawab)
    returning id into input.id;
    return input.id;
  end if;

  if saved.status = 'ditutup' then
    raise exception 'Program sudah ditutup.';
  end if;
  if (saved.id_divisi, saved.id_unit) is distinct from (input.id_divisi, input.id_unit) then
    raise exception 'Divisi dan unit program tidak bisa diubah.';
  end if;
  update public.program
  set nama = btrim(input.nama), target = input.target, mulai = input.mulai, selesai = input.selesai,
      penanggung_jawab = input.penanggung_jawab
  where id = input.id;
  return input.id;
exception
  when not_null_violation then
    raise exception 'Isi nama, divisi, dan tanggal program.';
  when foreign_key_violation then
    raise exception 'Divisi, unit, atau penanggung jawab tidak cocok.';
  when check_violation then
    raise exception 'Periksa nama, target, dan tanggal selesai.';
end
$$;

-- Sets the whole committee. Members left out lose access now.
create function public.atur_panitia(id_program uuid, daftar_pengguna uuid[], berakhir date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target public.program;
  today date := public.hari_ini();
begin
  perform public.wajib_peran('{kepala,sekretaris,bendahara}');
  select * into target from public.program g where g.id = atur_panitia.id_program for update;
  if (public.punya_peran('{bendahara}') or target.id_divisi = any (public.divisi_dipimpin())) is not true
    or target.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if target.status = 'ditutup' then
    raise exception 'Program sudah ditutup.';
  end if;
  if berakhir < today then
    raise exception 'Tanggal berakhir sudah lewat.';
  end if;
  if exists (
    select 1 from unnest(daftar_pengguna) as m (id)
    where not exists (select 1 from public.pengguna p where p.id = m.id and p.aktif)
  ) then
    raise exception 'Ada pengguna yang tidak aktif.';
  end if;

  delete from public.penugasan p
  where p.id_program = target.id and p.mulai >= today and p.id_pengguna <> all (daftar_pengguna);
  update public.penugasan p set berakhir = today - 1
  where p.id_program = target.id and coalesce(p.berakhir, 'infinity') >= today and p.id_pengguna <> all (daftar_pengguna);

  update public.penugasan p set berakhir = atur_panitia.berakhir
  where p.id_program = target.id and coalesce(p.berakhir, 'infinity') >= today and p.id_pengguna = any (daftar_pengguna);
  insert into public.penugasan (id_pengguna, peran, id_program, mulai, berakhir)
  select distinct m.id, 'panitia'::public.peran, target.id, today, atur_panitia.berakhir
  from unnest(daftar_pengguna) as m (id)
  where not exists (
    select 1 from public.penugasan p
    where p.id_program = target.id and p.id_pengguna = m.id and coalesce(p.berakhir, 'infinity') >= today
  );
end
$$;

grant execute on function
  public.nomor_rekening_penuh(uuid), public.ubah_batas_ketua(numeric), public.simpan_program(jsonb),
  public.atur_panitia(uuid, uuid[], date)
to authenticated;
