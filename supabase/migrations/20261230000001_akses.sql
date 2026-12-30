-- T-02: access tables (PRD 5.1), RLS helpers (3.4), policies (3.5), simpan_penugasan (6.4).

-- Closed by default, opened one by one (AK-1, AR-4).
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role postgres in schema public grant execute on functions to service_role;

create type public.peran as enum (
  'staf', 'panitia', 'kepala', 'sekretaris', 'bendahara', 'ketua', 'pengawas', 'pembina', 'admin'
);

-- Tables ---------------------------------------------------------------------

create table public.pengguna (
  id uuid primary key references auth.users (id) on delete restrict,
  nama text not null check (btrim(nama) <> ''),
  email text not null unique,
  no_hp text,
  aktif boolean not null default true,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create table public.divisi (
  id uuid primary key default gen_random_uuid(),
  kode text not null unique check (btrim(kode) <> ''),
  nama text not null check (btrim(nama) <> ''),
  aktif boolean not null default true,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create table public.unit (
  id uuid primary key default gen_random_uuid(),
  id_divisi uuid not null references public.divisi (id) on delete restrict,
  nama text not null check (btrim(nama) <> ''),
  pembukuan_terpisah boolean not null default false,
  aktif boolean not null default true,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  unique (id_divisi, nama),
  unique (id_divisi, id) -- target of the composite foreign key
);

create table public.penugasan (
  id uuid primary key default gen_random_uuid(),
  id_pengguna uuid not null references public.pengguna (id) on delete restrict,
  peran public.peran not null,
  id_divisi uuid references public.divisi (id) on delete restrict,
  id_unit uuid,
  id_program uuid, -- foreign key added in T-04
  mulai date not null,
  berakhir date,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now(),
  foreign key (id_divisi, id_unit) references public.unit (id_divisi, id) on delete restrict,
  constraint penugasan_dates check (berakhir is null or berakhir >= mulai),
  constraint penugasan_scope check (
    case peran
      when 'staf' then id_divisi is not null and id_program is null
      when 'kepala' then id_divisi is not null and id_unit is null and id_program is null
      when 'panitia' then id_program is not null and id_divisi is null and id_unit is null
      else id_divisi is null and id_unit is null and id_program is null
    end
  )
);
create index on public.penugasan (id_pengguna);

create table public.kode_otp (
  id uuid primary key default gen_random_uuid(),
  id_pengguna uuid not null references public.pengguna (id) on delete restrict,
  hash_kode text not null,
  kedaluwarsa timestamptz not null,
  percobaan int not null default 0,
  dipakai_pada timestamptz,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index on public.kode_otp (id_pengguna, dibuat_pada desc);

create table public.perangkat_terverifikasi (
  id uuid primary key default gen_random_uuid(),
  id_pengguna uuid not null references public.pengguna (id) on delete restrict,
  hash_token text not null unique,
  berlaku_sampai timestamptz not null,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index on public.perangkat_terverifikasi (id_pengguna);

create table public.sesi_lolos_otp (
  id_sesi uuid primary key, -- session_id claim
  id_pengguna uuid not null references public.pengguna (id) on delete restrict,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index on public.sesi_lolos_otp (id_pengguna);

-- RLS helpers (3.4) ----------------------------------------------------

-- The server runs in UTC, dates follow WIB.
create function public.hari_ini() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Jakarta')::date
$$;

create function public.punya_peran(roles public.peran[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.penugasan p
    where p.id_pengguna = auth.uid()
      and p.peran = any (roles)
      and public.hari_ini() between p.mulai and coalesce(p.berakhir, 'infinity')
  )
$$;

-- AK-4: active account, plus OTP for roles that require it.
create function public.sesi_sah() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pengguna p where p.id = auth.uid() and p.aktif)
    and (
      not public.punya_peran('{bendahara,ketua,admin}')
      or exists (
        select 1 from public.sesi_lolos_otp s
        where s.id_sesi = (auth.jwt() ->> 'session_id')::uuid and s.id_pengguna = auth.uid()
      )
    )
$$;

create function public.lihat_semua() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.punya_peran('{bendahara,ketua,pengawas}')
$$;

create function public.divisi_penuh() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct d.id), '{}')
  from public.penugasan p
  join public.divisi d
    on d.id = p.id_divisi and (p.peran = 'kepala' or (p.peran = 'staf' and p.id_unit is null))
    or d.kode = 'UMU' and p.peran = 'sekretaris'
  where p.id_pengguna = auth.uid()
    and public.hari_ini() between p.mulai and coalesce(p.berakhir, 'infinity')
$$;

create function public.unit_terbatas() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.id_unit), '{}')
  from public.penugasan p
  where p.id_pengguna = auth.uid() and p.peran = 'staf' and p.id_unit is not null
    and public.hari_ini() between p.mulai and coalesce(p.berakhir, 'infinity')
$$;

-- Replaced in T-04 to skip closed programs.
create function public.program_panitia() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.id_program), '{}')
  from public.penugasan p
  where p.id_pengguna = auth.uid() and p.peran = 'panitia'
    and public.hari_ini() between p.mulai and coalesce(p.berakhir, 'infinity')
$$;

grant execute on function
  public.hari_ini(), public.punya_peran(public.peran[]), public.sesi_sah(), public.lihat_semua(),
  public.divisi_penuh(), public.unit_terbatas(), public.program_panitia()
to authenticated;

-- First line of every RPC. Internal, not granted.
create function public.wajib_peran(roles public.peran[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sesi_sah() then
    raise exception 'Sesi tidak berlaku. Silakan masuk kembali.' using errcode = '42501';
  end if;
  if not public.punya_peran(roles) then
    raise exception 'Anda tidak berwenang melakukan tindakan ini.' using errcode = '42501';
  end if;
end
$$;

-- RLS (3.5) -----------------------------------------------------------------

alter table public.pengguna enable row level security;
alter table public.divisi enable row level security;
alter table public.unit enable row level security;
alter table public.penugasan enable row level security;
alter table public.kode_otp enable row level security; -- no policy: closed
alter table public.perangkat_terverifikasi enable row level security; -- no policy: closed
alter table public.sesi_lolos_otp enable row level security; -- no policy: closed

grant select on public.pengguna, public.divisi, public.unit, public.penugasan to authenticated;

create policy read on public.divisi for select to authenticated using ((select public.sesi_sah()));
create policy read on public.unit for select to authenticated using ((select public.sesi_sah()));
create policy read on public.pengguna for select to authenticated using (
  (select public.sesi_sah()) and (id = (select auth.uid()) or (select public.punya_peran('{admin}')))
);
create policy read on public.penugasan for select to authenticated using (
  (select public.sesi_sah()) and (id_pengguna = (select auth.uid()) or (select public.punya_peran('{admin}')))
);

-- FR-1.3, FR-1.4: admin edits listed columns only. Used rows are protected by "on delete restrict".
grant update (nama, no_hp, aktif) on public.pengguna to authenticated;
grant insert (kode, nama, aktif), update (kode, nama, aktif), delete on public.divisi to authenticated;
grant insert (id_divisi, nama, pembukuan_terpisah, aktif), update (nama, pembukuan_terpisah, aktif), delete
  on public.unit to authenticated;

create policy edit on public.pengguna for update to authenticated
  using ((select public.sesi_sah()) and (select public.punya_peran('{admin}')))
  with check ((select public.sesi_sah()) and (select public.punya_peran('{admin}')));
create policy manage on public.divisi for all to authenticated
  using ((select public.sesi_sah()) and (select public.punya_peran('{admin}')))
  with check ((select public.sesi_sah()) and (select public.punya_peran('{admin}')));
create policy manage on public.unit for all to authenticated
  using ((select public.sesi_sah()) and (select public.punya_peran('{admin}')))
  with check ((select public.sesi_sah()) and (select public.punya_peran('{admin}')));

-- Allowed exception to AR-2 (3.5): no security_invoker on purpose.
create view public.nama_pengguna as
  select id, nama from public.pengguna where (select public.sesi_sah());
grant select on public.nama_pengguna to authenticated;

-- Assignments (FR-1.5) --------------------------------------------------------

create function public.simpan_penugasan(data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  input public.penugasan := jsonb_populate_record(null::public.penugasan, data);
  previous_owner uuid;
begin
  perform public.wajib_peran('{admin}');

  if input.id is not null then
    select id_pengguna into previous_owner from public.penugasan where id = input.id for update;
    if not found then
      raise exception 'Data tidak ditemukan';
    end if;
  end if;
  if auth.uid() in (input.id_pengguna, previous_owner) then
    raise exception 'Anda tidak boleh mengubah penugasan sendiri. Minta admin lain.' using errcode = '42501';
  end if;

  if input.id is null then
    insert into public.penugasan (id_pengguna, peran, id_divisi, id_unit, id_program, mulai, berakhir)
    values (input.id_pengguna, input.peran, input.id_divisi, input.id_unit, input.id_program, coalesce(input.mulai, public.hari_ini()), input.berakhir)
    returning id into input.id;
  else
    update public.penugasan
    set id_pengguna = input.id_pengguna, peran = input.peran, id_divisi = input.id_divisi, id_unit = input.id_unit,
        id_program = input.id_program, mulai = coalesce(input.mulai, mulai), berakhir = input.berakhir
    where id = input.id;
  end if;
  return input.id;
exception
  when not_null_violation then
    raise exception 'Pilih pengguna dan perannya.';
  when foreign_key_violation then
    raise exception 'Pengguna, divisi, atau unit tidak cocok. Periksa pilihan Anda.';
  when check_violation then
    raise exception 'Cakupan atau tanggal penugasan belum benar. Periksa divisi, unit, program, dan tanggal berakhir.';
end
$$;
grant execute on function public.simpan_penugasan(jsonb) to authenticated;
