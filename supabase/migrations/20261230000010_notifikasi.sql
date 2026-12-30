-- T-11: audit events, Web Push devices, sending queue and daily tasks (FR-7.2 to FR-7.7).

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create index on public.jejak_audit (tabel, pada desc);

-- Audit events (FR-7.2) -------------------------------------------------------------

create function public.catat_kejadian(tindakan text, rincian jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sesi_sah() then
    raise exception 'Sesi tidak berlaku. Silakan masuk kembali.' using errcode = '42501';
  end if;
  if (tindakan in ('masuk', 'ekspor')) is not true or length(rincian::text) > 1000 then
    raise exception 'Data tidak valid.';
  end if;
  insert into public.jejak_audit (id_pengguna, tindakan, nilai_baru) values (auth.uid(), tindakan, rincian);
end
$$;
grant execute on function public.catat_kejadian(text, jsonb) to authenticated;

/* The only function open to anon. Never tells whether the account exists.
   ponytail: 100 per minute for all emails together, so nobody can fill the free database with it. */
create function public.catat_gagal_masuk(email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(email));
begin
  if (length(address) <= 254 and address ~ '^[^\s@]+@[^\s@]+$') is not true then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('catat_gagal_masuk'));
  if (
    select count(*) >= 100 or count(*) filter (where a.nilai_baru ->> 'email' = address) >= 10
    from public.jejak_audit a where a.pada > now() - interval '1 minute' and a.tindakan = 'masuk_gagal'
  ) then
    return;
  end if;
  insert into public.jejak_audit (tindakan, nilai_baru)
  values ('masuk_gagal', jsonb_build_object('email', address, 'sumber', 'laporan browser'));
end
$$;
grant execute on function public.catat_gagal_masuk(text) to anon, authenticated;

-- Devices for Web Push (FR-7.4) -----------------------------------------------------

/* The server later posts to this address, so only the known push services are accepted. */
create function public.simpan_langganan(endpoint text, kunci jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sesi_sah() then
    raise exception 'Sesi tidak berlaku. Silakan masuk kembali.' using errcode = '42501';
  end if;
  if (
    length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^\s]+$'
    and kunci ->> 'p256dh' ~ '^[A-Za-z0-9_-]{87}=?$' and kunci ->> 'auth' ~ '^[A-Za-z0-9_-]{22}(==)?$'
  ) is not true then
    raise exception 'Browser ini belum didukung.';
  end if;
  -- One phone belongs to whoever signed in last
  insert into public.langganan_notifikasi as l (id_pengguna, endpoint, kunci)
  values (auth.uid(), simpan_langganan.endpoint, jsonb_build_object('p256dh', kunci ->> 'p256dh', 'auth', kunci ->> 'auth'))
  on conflict on constraint langganan_notifikasi_endpoint_key do update
    set id_pengguna = excluded.id_pengguna, kunci = excluded.kunci, dibuat_oleh = excluded.dibuat_oleh, dibuat_pada = now();
  delete from public.langganan_notifikasi l
  where l.id in (
    select o.id from public.langganan_notifikasi o where o.id_pengguna = auth.uid() order by o.dibuat_pada desc offset 10
  );
end
$$;
grant execute on function public.simpan_langganan(text, jsonb) to authenticated;

create function public.hapus_langganan(endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sesi_sah() then
    raise exception 'Sesi tidak berlaku. Silakan masuk kembali.' using errcode = '42501';
  end if;
  delete from public.langganan_notifikasi l where l.endpoint = hapus_langganan.endpoint and l.id_pengguna = auth.uid();
end
$$;
grant execute on function public.hapus_langganan(text) to authenticated;

-- Calls to Edge Functions -------------------------------------------------------------

/* Made here and never leaves the project: the database sends it, the Edge Function hands it back. */
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'rahasia_cron');

/* Vault secret 'alamat_proyek' holds the project address. Without it nothing is called. */
create function public.panggil_fungsi(nama text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  base text := (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'alamat_proyek');
begin
  if base is not null then
    perform net.http_post(
      url := base || '/functions/v1/' || nama,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-rahasia', (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'rahasia_cron')
      ),
      timeout_milliseconds := 30000
    );
  end if;
end
$$;

create function public.cek_rahasia_cron(rahasia text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (rahasia = (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'rahasia_cron')) is not true then
    raise exception 'Anda tidak berwenang melakukan tindakan ini.' using errcode = '42501';
  end if;
end
$$;

/* Takes what kirim-notifikasi has to send and marks it as sent, so two runs never send the same row.
   Rows older than a day are dropped. FR-7.6: 80 mails in 24 hours, the rest is kept for OTP. */
create function public.ambil_notifikasi(rahasia text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  room int;
  mails jsonb;
  pushes jsonb;
begin
  perform public.cek_rahasia_cron(rahasia);
  perform pg_advisory_xact_lock(hashtext('ambil_notifikasi'));
  room := greatest(0, 80 - (select count(*) from public.email_terkirim e where e.pada > now() - interval '1 day'));

  with taken as (
    update public.notifikasi n set email_pada = now()
    where n.id in (
      select q.id from public.notifikasi q join public.pengguna p on p.id = q.id_pengguna and p.aktif
      where q.perlu_email and q.email_pada is null and q.dibuat_pada > now() - interval '1 day'
      order by q.dibuat_pada limit room
    )
    returning n.*
  )
  select jsonb_agg(jsonb_build_object('id', t.id, 'email', p.email, 'judul', t.judul, 'isi', t.isi, 'tautan', t.tautan))
  into mails from taken t join public.pengguna p on p.id = t.id_pengguna;

  with taken as (
    update public.notifikasi n set push_pada = now()
    where n.id in (
      select q.id from public.notifikasi q where q.push_pada is null and q.dibuat_pada > now() - interval '1 day'
      order by q.dibuat_pada limit 100
    )
    returning n.*
  )
  select jsonb_agg(jsonb_build_object(
    'endpoint', l.endpoint, 'keys', l.kunci,
    -- FR-7.7: someone may type an account number in the purpose
    'pesan', jsonb_build_object('judul', t.judul, 'isi', regexp_replace(t.isi, '\d[\d -]{5,}\d', '***', 'g'), 'tautan', t.tautan)
  ))
  into pushes
  from taken t
  join public.pengguna p on p.id = t.id_pengguna and p.aktif
  join public.langganan_notifikasi l on l.id_pengguna = t.id_pengguna;

  return jsonb_build_object('email', coalesce(mails, '[]'), 'push', coalesce(pushes, '[]'));
end
$$;

-- Daily tasks (FR-7.5, PRD 7) -----------------------------------------------------------

/* Same as catat_notifikasi, at most once a day for the same title and link. */
create function public.kabari_harian(penerima uuid[], judul text, isi text, tautan text, perlu_email boolean default false) returns void
language sql security definer set search_path = '' as $$
  select public.catat_notifikasi(
    array(
      select u.id from unnest(penerima) as u (id)
      where not exists (
        select 1 from public.notifikasi n
        where n.id_pengguna = u.id and n.judul = $2 and n.tautan = $4
          and (n.dibuat_pada at time zone 'Asia/Jakarta')::date = public.hari_ini()
      )
    ), $2, $3, $4, $5
  )
$$;

create function public.tugas_harian(rahasia text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
  days int;
  people uuid[];
  admins uuid[] := public.pemegang_peran('{admin}');
  files bigint := (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) / 1048576 from storage.objects o);
  size bigint := pg_database_size(current_database()) / 1048576;
begin
  perform public.cek_rahasia_cron(rahasia);

  for req in
    select p.* from public.pengajuan p
    where p.jenis = 'uang_muka' and p.status = 'dicairkan' and public.tenggat_lpj(p) <= public.hari_ini() + 3
  loop
    days := public.tenggat_lpj(req) - public.hari_ini();
    continue when days in (1, 2);
    -- AK-3: a requester who left the division gets nothing more about it, the head does
    select array_agg(distinct u.id) into people
    from public.pengguna u join public.penugasan a on a.id_pengguna = u.id
    where u.id = req.id_pemohon and u.aktif and public.hari_ini() between a.mulai and coalesce(a.berakhir, 'infinity')
      and (
        a.id_divisi = req.id_divisi and (a.id_unit is null or a.id_unit = req.id_unit)
        or a.id_program = req.id_program
        or a.peran = 'bendahara'
        or a.peran = 'sekretaris' and exists (select 1 from public.divisi d where d.id = req.id_divisi and d.kode = 'UMU')
      );
    perform public.kabari_harian(
      coalesce(people, public.pemegang_peran('{kepala,sekretaris}', req.id_divisi)),
      case when days > 0 then 'LPJ jatuh tempo 3 hari lagi' when days = 0 then 'LPJ jatuh tempo hari ini' else format('LPJ terlambat %s hari', -days) end,
      format('%s, %s', req.keperluan, public.rupiah(req.nilai)), '/pengajuan/detail?id=' || req.id, days < 0
    );
  end loop;

  if files >= 800 then
    perform public.kabari_harian(admins, 'Kuota foto hampir penuh', format('Terpakai %s dari 1024 MB.', files), '/');
  end if;
  if size >= 400 then
    perform public.kabari_harian(admins, 'Kuota basis data hampir penuh', format('Terpakai %s dari 500 MB.', size), '/');
  end if;
  if not exists (select 1 from public.jejak_audit a where a.tindakan = 'cadangan' and a.pada > now() - interval '26 hours') then
    perform public.kabari_harian(admins, 'Cadangan malam tidak ada', 'Tidak ada laporan dalam 26 jam.', '/');
  end if;

  delete from cron.job_run_details d where d.end_time < now() - interval '7 days'; -- one row per minute
end
$$;

-- An empty queue costs no Edge Function call
select cron.schedule('kirim-notifikasi', '* * * * *', $$
  select public.panggil_fungsi('kirim-notifikasi') where exists (
    select 1 from public.notifikasi n
    where (n.push_pada is null or n.perlu_email and n.email_pada is null) and n.dibuat_pada > now() - interval '1 day'
  )
$$);
select cron.schedule('tugas-harian', '0 0 * * *', $$ select public.panggil_fungsi('tugas-harian') $$); -- 07.00 WIB
