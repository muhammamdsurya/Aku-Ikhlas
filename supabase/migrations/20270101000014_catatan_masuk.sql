-- One sign-in entry per session. A page left too early sends it again (FR-7.2).

create unique index jejak_audit_masuk_key on public.jejak_audit (id_baris) where tindakan = 'masuk';

create or replace function public.catat_kejadian(tindakan text, rincian jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sesi_sah() then
    raise exception 'Sesi tidak berlaku. Silakan masuk kembali.' using errcode = '42501';
  end if;
  if (tindakan in ('masuk', 'ekspor')) is not true or length(rincian::text) > 1000 then
    raise exception 'Data tidak valid.';
  end if;
  insert into public.jejak_audit (id_pengguna, tindakan, id_baris, nilai_baru)
  values (auth.uid(), tindakan, case when tindakan = 'masuk' then (auth.jwt() ->> 'session_id')::uuid end, rincian)
  on conflict do nothing;
end
$$;
