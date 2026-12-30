-- T-08: LPJ of an advance (6.3, 6.4, FR-4.6, FR-4.8).

create function public.simpan_lpj(id_pengajuan uuid, data jsonb, rincian jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
  saved public.lpj;
  total numeric;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  select * into req from public.pengajuan p where p.id = simpan_lpj.id_pengajuan for update;
  if req.id is null or req.id_pemohon <> auth.uid() then
    raise exception 'Data tidak ditemukan.';
  end if;
  if req.jenis <> 'uang_muka' or req.status <> 'dicairkan' then
    raise exception 'LPJ hanya bisa diisi untuk uang muka yang sudah cair.';
  end if;

  if jsonb_typeof(rincian) is distinct from 'array' or jsonb_array_length(rincian) not between 1 and 100 then
    raise exception 'Isi 1 sampai 100 nota.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(rincian) as r (tanggal date, uraian text, id_kategori uuid, nilai numeric)
    where (btrim(r.uraian) <> '' and round(r.nilai, 2) > 0 and r.tanggal <= public.hari_ini()
      and exists (select 1 from public.kategori k where k.id = r.id_kategori and k.arah = 'keluar' and k.aktif)) is not true
  ) then
    raise exception 'Lengkapi tanggal, uraian, kategori, dan nilai setiap nota.';
  end if;
  select sum(round(r.nilai, 2)) into total from jsonb_to_recordset(rincian) as r (nilai numeric);

  insert into public.lpj as l (id_pengajuan, total_nota, sisa_dikembalikan)
  values (req.id, total, greatest(req.nilai - total, 0))
  on conflict on constraint lpj_id_pengajuan_key do update
    set total_nota = excluded.total_nota, sisa_dikembalikan = excluded.sisa_dikembalikan
  returning * into saved;
  delete from public.rincian_lpj r where r.id_lpj = saved.id;
  insert into public.rincian_lpj (id_lpj, urutan, tanggal, uraian, id_kategori, nilai)
  select saved.id, r.n, (r.item ->> 'tanggal')::date, btrim(r.item ->> 'uraian'), (r.item ->> 'id_kategori')::uuid,
    round((r.item ->> 'nilai')::numeric, 2)
  from jsonb_array_elements(rincian) with ordinality as r (item, n);
  return saved.id;
end
$$;

create function public.ajukan_lpj(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  select p.* into req from public.pengajuan p
  where p.id = (select l.id_pengajuan from public.lpj l where l.id = ajukan_lpj.id) for update;
  if req.id is null or req.id_pemohon <> auth.uid() then
    raise exception 'Data tidak ditemukan.';
  end if;
  if req.status <> 'dicairkan' then
    raise exception 'LPJ ini sudah dikirim.';
  end if;
  if not public.ada_lampiran('lpj', ajukan_lpj.id) then
    raise exception 'Tambahkan foto nota.';
  end if;
  update public.lpj l set status = 'diajukan', catatan = null where l.id = ajukan_lpj.id;
  update public.pengajuan p set status = 'lpj_diajukan' where p.id = req.id;
  perform public.catat_notifikasi(public.pemegang_peran('{bendahara}'), 'LPJ menunggu pemeriksaan',
    format('%s, %s', req.keperluan, public.rupiah(req.nilai)), '/pengajuan/lpj?id=' || req.id);
end
$$;

/* hasil: setuju or kembalikan. Ledger rows carry the date of acceptance. */
create function public.putuskan_lpj(id uuid, hasil text, rekening_kembali uuid default null, catatan text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
  report public.lpj;
  account public.rekening;
  today date := public.hari_ini();
  note text := nullif(btrim(catatan), '');
  extra uuid;
begin
  perform public.wajib_peran('{bendahara}');
  select p.* into req from public.pengajuan p
  where p.id = (select l.id_pengajuan from public.lpj l where l.id = putuskan_lpj.id) for update;
  select * into report from public.lpj l where l.id = putuskan_lpj.id for update;
  if req.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if req.status <> 'lpj_diajukan' or report.status <> 'diajukan' then
    raise exception 'LPJ ini tidak sedang menunggu pemeriksaan.';
  end if;

  if hasil = 'kembalikan' then
    if note is null then
      raise exception 'Isi alasannya.';
    end if;
    update public.lpj l set status = 'dikembalikan', catatan = note where l.id = report.id;
    update public.pengajuan p set status = 'dicairkan' where p.id = req.id;
    perform public.catat_notifikasi(array[req.id_pemohon], 'LPJ dikembalikan',
      format('%s perlu diperbaiki.', req.keperluan), '/pengajuan/lpj?id=' || req.id);
    return;
  elsif hasil is distinct from 'setuju' then
    raise exception 'Pilih keputusan.';
  end if;

  if report.sisa_dikembalikan > 0 then
    perform public.cek_rekening(rekening_kembali, req.id_divisi, req.id_unit);
    select * into account from public.rekening r where r.id = rekening_kembali;
    perform public.cek_tanggal(today, account.id);
    insert into public.mutasi_kas (tanggal, id_rekening, id_divisi, id_unit, nilai, sumber, id_sumber, keterangan)
    values (today, account.id, account.id_divisi, account.id_unit, report.sisa_dikembalikan, 'lpj', report.id, 'Sisa ' || req.keperluan);
  end if;

  perform public.kunci_dana(req.id_divisi, req.id_unit, req.id_jenis_dana, req.id_program);
  -- Notes in input order, cut where the advance is used up
  insert into public.mutasi_dana (tanggal, id_divisi, id_unit, id_program, id_jenis_dana, id_kategori, nilai, sumber, id_sumber)
  select today, req.id_divisi, req.id_unit, req.id_program, req.id_jenis_dana, n.id_kategori,
    -least(n.nilai, req.nilai - n.before), 'lpj', report.id
  from (
    select r.*, sum(r.nilai) over (order by r.urutan) - r.nilai as before from public.rincian_lpj r where r.id_lpj = report.id
  ) n
  where n.before < req.nilai order by n.urutan;

  if report.total_nota > req.nilai then
    insert into public.pengajuan (
      id_klien, jenis, keperluan, tanggal_dibutuhkan, id_divisi, id_unit, id_program, id_jenis_dana, nilai, id_pemohon, id_lpj_asal
    ) values (
      gen_random_uuid(), 'penggantian', 'Kekurangan ' || req.keperluan, today, req.id_divisi, req.id_unit, req.id_program,
      req.id_jenis_dana, report.total_nota - req.nilai, req.id_pemohon, report.id
    ) returning pengajuan.id into extra;
    insert into public.rincian_pengajuan (id_pengajuan, urutan, uraian, id_kategori, jumlah, harga_satuan, nilai)
    select extra, row_number() over (order by n.urutan), n.uraian, n.id_kategori, 1, n.rest, n.rest
    from (
      select r.*, least(r.nilai, sum(r.nilai) over (order by r.urutan) - req.nilai) as rest
      from public.rincian_lpj r where r.id_lpj = report.id
    ) n
    where n.rest > 0;
    perform public.catat_notifikasi(array[req.id_pemohon], 'Ada kekurangan dana',
      format('%s, %s. Kirim pengajuan gantinya.', req.keperluan, public.rupiah(report.total_nota - req.nilai)),
      '/pengajuan/detail?id=' || extra);
  end if;

  update public.lpj l set status = 'diterima', id_rekening_kembali = account.id, catatan = note where l.id = report.id;
  update public.pengajuan p set status = 'selesai' where p.id = req.id;
end
$$;

grant execute on function
  public.simpan_lpj(uuid, jsonb, jsonb), public.ajukan_lpj(uuid), public.putuskan_lpj(uuid, text, uuid, text)
to authenticated;
