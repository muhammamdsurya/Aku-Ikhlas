-- T-03: OTP login (FR-1.2) and cabut_perangkat (6.4).
-- email_terkirim and jejak_audit (5.5) come early because the OTP functions write to them.

create table public.email_terkirim (
  id uuid primary key default gen_random_uuid(),
  tujuan text not null,
  jenis text not null check (jenis in ('otp', 'notifikasi')),
  pada timestamptz not null default now(),
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index on public.email_terkirim (pada);
alter table public.email_terkirim enable row level security; -- no policy: closed

create table public.jejak_audit (
  id uuid primary key default gen_random_uuid(),
  pada timestamptz not null default now(),
  id_pengguna uuid,
  tindakan text not null,
  tabel text,
  id_baris uuid,
  nilai_lama jsonb,
  nilai_baru jsonb,
  dibuat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index on public.jejak_audit (pada desc);
create index on public.jejak_audit (id_pengguna, pada desc);
alter table public.jejak_audit enable row level security;
grant select on public.jejak_audit to authenticated;
create policy read on public.jejak_audit for select to authenticated
  using ((select public.sesi_sah()) and (select public.punya_peran('{ketua,pengawas}')));
revoke update, delete, truncate on public.jejak_audit from service_role; -- NF-4

-- Called by Edge Functions only (service_role). ------------------------------

-- Max 3 codes per 15 minutes. The row lock keeps parallel requests from passing together.
create function public.buat_otp(akun uuid, hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.pengguna where id = akun for update;
  if (
    select count(*) from public.kode_otp
    where id_pengguna = akun and dibuat_pada > now() - interval '15 minutes'
  ) >= 3 then
    return false;
  end if;
  insert into public.kode_otp (id_pengguna, hash_kode, kedaluwarsa)
  values (akun, hash, now() + interval '5 minutes');
  return true;
end
$$;

-- Returns a status instead of raising, so the attempt count is never rolled back.
create function public.cek_otp(akun uuid, sesi uuid, hash text, hash_perangkat text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  otp public.kode_otp;
begin
  select * into otp from public.kode_otp
  where id_pengguna = akun order by dibuat_pada desc limit 1 for update;

  if otp.id is null or otp.dipakai_pada is not null or otp.kedaluwarsa < now() then
    return 'kedaluwarsa';
  end if;
  if otp.percobaan >= 5 then
    return 'habis';
  end if;

  update public.kode_otp set percobaan = percobaan + 1 where id = otp.id;
  if otp.hash_kode <> hash then
    insert into public.jejak_audit (id_pengguna, tindakan) values (akun, 'otp_gagal');
    return 'salah';
  end if;

  update public.kode_otp set dipakai_pada = now() where id = otp.id;
  insert into public.sesi_lolos_otp (id_sesi, id_pengguna) values (sesi, akun) on conflict do nothing;
  insert into public.perangkat_terverifikasi (id_pengguna, hash_token, berlaku_sampai)
  values (akun, hash_perangkat, now() + interval '7 days');
  return 'lolos';
end
$$;

create function public.cek_perangkat(akun uuid, sesi uuid, hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.perangkat_terverifikasi
    where id_pengguna = akun and hash_token = hash and berlaku_sampai > now()
  ) then
    return false;
  end if;
  insert into public.sesi_lolos_otp (id_sesi, id_pengguna) values (sesi, akun) on conflict do nothing;
  return true;
end
$$;

-- Admin: lost phone ----------------------------------------------------------

create function public.cabut_perangkat(id_pengguna uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.wajib_peran('{admin}');
  delete from public.perangkat_terverifikasi p where p.id_pengguna = cabut_perangkat.id_pengguna;
  delete from public.sesi_lolos_otp s where s.id_pengguna = cabut_perangkat.id_pengguna;
end
$$;
grant execute on function public.cabut_perangkat(uuid) to authenticated;

-- Changing this on a used unit would move its money to another owner (A-1).
revoke update (pembukuan_terpisah) on public.unit from authenticated;
