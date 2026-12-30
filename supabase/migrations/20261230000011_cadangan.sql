-- T-13: result of the nightly backup (NF-5)

/* Called by the Edge Function lapor-cadangan only. Shown on the home of admin (status_sistem). */
create function public.catat_cadangan(berhasil boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if berhasil is null then
    raise exception 'Data tidak valid.';
  end if;
  insert into public.jejak_audit (tindakan, nilai_baru) values ('cadangan', jsonb_build_object('berhasil', berhasil));
  if not berhasil then
    perform public.catat_notifikasi(public.pemegang_peran('{admin}'), 'Cadangan malam gagal', 'Sebabnya ada di GitHub Actions.', '/');
  end if;
end
$$;
