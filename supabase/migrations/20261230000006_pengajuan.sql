-- T-07: requests, approvals and payouts (6.4, FR-4.1 to FR-4.5, FR-4.7, FR-4.8).

/* Shown in the form before sending (FR-4.2). Same scope check as the input itself. */
create function public.dana_tersedia(
  id_divisi uuid, id_unit uuid, id_jenis_dana uuid, id_program uuid, kecuali uuid default null
) returns numeric
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara,ketua}');
  if (
    public.lihat_semua()
    or dana_tersedia.id_divisi = any (public.divisi_penuh())
    or dana_tersedia.id_unit = any (public.unit_terbatas())
      and exists (select 1 from public.unit u where u.id = dana_tersedia.id_unit and u.id_divisi = dana_tersedia.id_divisi)
    or exists (
      select 1 from public.program g
      where g.id = dana_tersedia.id_program and g.id = any (public.program_panitia()) and g.id_divisi = dana_tersedia.id_divisi
    )
  ) is not true then
    raise exception 'Data tidak ditemukan.';
  end if;
  return public.hitung_dana_tersedia(id_divisi, id_unit, id_jenis_dana, id_program, kecuali);
end
$$;

/* Leads the division of the request: kepala of it, or sekretaris for UMU. */
create function public.memimpin(id_pengguna uuid, id_divisi uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select $1 = any (public.pemegang_peran('{kepala,sekretaris}', $2))
$$;

create function public.simpan_pengajuan(data jsonb, rincian jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  input public.pengajuan := jsonb_populate_record(null::public.pengajuan, data);
  saved public.pengajuan;
  total numeric;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  if input.id_klien is null or input.jenis is null then
    raise exception 'Pilih jenis pengajuan.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('klien ' || input.id_klien, 0));
  if input.id is not null then
    select * into saved from public.pengajuan p where p.id = input.id for update;
  else
    select * into saved from public.pengajuan p where p.id_klien = input.id_klien for update;
  end if;
  if (input.id is not null and saved.id is null) or saved.id_pemohon <> auth.uid() then
    raise exception 'Data tidak ditemukan.';
  end if;
  if saved.status not in ('draf', 'dikembalikan') then
    if input.id is null then
      return jsonb_build_object('id', saved.id, 'status', saved.status);
    end if;
    raise exception 'Pengajuan sudah dikirim, jadi tidak bisa diubah.';
  end if;

  if coalesce(btrim(input.keperluan), '') = '' then
    raise exception 'Isi keperluannya.';
  end if;
  if input.tanggal_dibutuhkan is null then
    raise exception 'Isi tanggal dibutuhkan.';
  end if;
  if input.jenis = 'uang_muka' then
    if input.tanggal_selesai_kegiatan is null then
      raise exception 'Isi tanggal selesai kegiatan.';
    end if;
  else
    input.tanggal_selesai_kegiatan := null;
  end if;
  if input.id_penerima is not null then
    select r.nama into input.nama_penerima from public.penerima_pembayaran r where r.id = input.id_penerima and r.aktif;
    if input.nama_penerima is null then
      raise exception 'Pilih penerima yang aktif.';
    end if;
  end if;

  if jsonb_typeof(rincian) is distinct from 'array' or jsonb_array_length(rincian) not between 1 and 50 then
    raise exception 'Isi 1 sampai 50 rincian.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(rincian) as r (uraian text, id_kategori uuid, jumlah numeric, harga_satuan numeric)
    where (btrim(r.uraian) <> '' and r.id_kategori is not null and r.jumlah > 0 and r.harga_satuan > 0
      and round(round(r.jumlah, 2) * round(r.harga_satuan, 2), 2) > 0) is not true
  ) then
    raise exception 'Lengkapi uraian, kategori, jumlah, dan harga setiap rincian.';
  end if;
  select sum(round(round(r.jumlah, 2) * round(r.harga_satuan, 2), 2)) into total
  from jsonb_to_recordset(rincian) as r (jumlah numeric, harga_satuan numeric);

  select * into input.id_divisi, input.id_unit from public.tentukan_pemilik(input.id_program, input.id_divisi, input.id_unit);
  perform public.cek_dana_kategori(input.id_jenis_dana, input.id_program, (
    select array_agg(r.id_kategori) from jsonb_to_recordset(rincian) as r (id_kategori uuid)
  ), 'keluar');
  -- A reimbursement created by an LPJ stays tied to its advance (6.3)
  if saved.id_lpj_asal is not null and (
    (input.jenis, input.id_divisi, input.id_jenis_dana, total) <> (saved.jenis, saved.id_divisi, saved.id_jenis_dana, saved.nilai)
    or input.id_unit is distinct from saved.id_unit or input.id_program is distinct from saved.id_program
  ) then
    raise exception 'Nilai dan sumber dana mengikuti LPJ asal.';
  end if;

  if saved.id is null then
    insert into public.pengajuan (
      id_klien, jenis, keperluan, tanggal_dibutuhkan, tanggal_selesai_kegiatan, id_divisi, id_unit, id_program,
      id_jenis_dana, id_penerima, nama_penerima, nilai
    ) values (
      input.id_klien, input.jenis, btrim(input.keperluan), input.tanggal_dibutuhkan, input.tanggal_selesai_kegiatan,
      input.id_divisi, input.id_unit, input.id_program, input.id_jenis_dana, input.id_penerima,
      nullif(btrim(input.nama_penerima), ''), total
    ) returning * into saved;
  else
    update public.pengajuan p set
      jenis = input.jenis, keperluan = btrim(input.keperluan), tanggal_dibutuhkan = input.tanggal_dibutuhkan,
      tanggal_selesai_kegiatan = input.tanggal_selesai_kegiatan, id_divisi = input.id_divisi, id_unit = input.id_unit,
      id_program = input.id_program, id_jenis_dana = input.id_jenis_dana, id_penerima = input.id_penerima,
      nama_penerima = nullif(btrim(input.nama_penerima), ''), nilai = total
    where p.id = saved.id returning * into saved;
    update public.lampiran l set id_divisi = saved.id_divisi, id_unit = saved.id_unit, id_program = saved.id_program
    where l.sumber = 'pengajuan' and l.id_sumber = saved.id;
    delete from public.rincian_pengajuan r where r.id_pengajuan = saved.id;
  end if;
  insert into public.rincian_pengajuan (id_pengajuan, urutan, uraian, id_kategori, jumlah, harga_satuan, nilai)
  select saved.id, r.n, btrim(r.item ->> 'uraian'), (r.item ->> 'id_kategori')::uuid,
    round((r.item ->> 'jumlah')::numeric, 2), round((r.item ->> 'harga_satuan')::numeric, 2),
    round(round((r.item ->> 'jumlah')::numeric, 2) * round((r.item ->> 'harga_satuan')::numeric, 2), 2)
  from jsonb_array_elements(rincian) with ordinality as r (item, n);

  return jsonb_build_object('id', saved.id, 'status', saved.status);
end
$$;

/* FR-4.8. A computed column, so lists can select and filter it. */
create function public.tenggat_lpj(p public.pengajuan) returns date
language sql stable set search_path = '' as $$
  select p.tanggal_selesai_kegiatan
    + coalesce((select (s.nilai #>> '{}')::int from public.pengaturan s where s.kunci = 'tenggat_lpj_hari'), 14)
$$;
grant execute on function public.tenggat_lpj(public.pengajuan) to authenticated;

/* Tells everyone who may act on the current stage (FR-7.4). */
create function public.kabari_tahap(req public.pengajuan) returns void
language plpgsql security definer set search_path = '' as $$
declare
  people uuid[] := case req.status
    when 'menunggu_kepala' then public.pemegang_peran('{kepala,sekretaris}', req.id_divisi)
    when 'menunggu_bendahara' then public.pemegang_peran('{bendahara}')
    when 'menunggu_ketua' then public.pemegang_peran('{ketua}')
    when 'disetujui' then public.pemegang_peran('{bendahara}')
  end;
begin
  perform public.catat_notifikasi(
    array_remove(people, req.id_pemohon),
    case req.status when 'disetujui' then 'Siap dicairkan' else 'Menunggu persetujuan' end,
    format('%s, %s', req.keperluan, public.rupiah(req.nilai)),
    '/pengajuan/detail?id=' || req.id,
    req.status <> 'disetujui'
  );
end
$$;

create function public.ajukan_pengajuan(id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
  leader boolean;
  treasurer boolean;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  select * into req from public.pengajuan p where p.id = ajukan_pengajuan.id for update;
  if req.id is null or req.id_pemohon <> auth.uid() then
    raise exception 'Data tidak ditemukan.';
  end if;
  if req.status not in ('draf', 'dikembalikan') then
    raise exception 'Pengajuan ini sudah dikirim.';
  end if;
  perform public.cek_program(req.id_program);
  if req.jenis = 'uang_muka' and exists (
    select 1 from public.pengajuan p
    where p.id_pemohon = req.id_pemohon and p.jenis = 'uang_muka' and p.status = 'dicairkan'
      and public.tenggat_lpj(p) < public.hari_ini()
  ) then
    raise exception 'Anda masih memiliki LPJ terlambat. Selesaikan dulu LPJ-nya.';
  end if;

  leader := public.memimpin(req.id_pemohon, req.id_divisi);
  treasurer := public.punya_peran('{bendahara}');
  req.perlu_ketua := req.nilai > (select (s.nilai #>> '{}')::numeric from public.pengaturan s where s.kunci = 'batas_ketua')
    or leader or treasurer;
  req.status := case when not leader then 'menunggu_kepala' when treasurer then 'menunggu_ketua' else 'menunggu_bendahara' end;
  if req.status = 'menunggu_ketua' then
    -- The bendahara stage is skipped, its fund check is not (UG-3)
    perform public.cek_dana(req.id_divisi, req.id_unit, req.id_jenis_dana, req.id_program, req.nilai, req.id);
  end if;
  update public.pengajuan p set status = req.status, perlu_ketua = req.perlu_ketua, alasan = null where p.id = req.id;
  perform public.kabari_tahap(req);
  return req.status;
end
$$;

create function public.putuskan_pengajuan(id uuid, hasil text, catatan text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
  stage text;
  note text := nullif(btrim(catatan), '');
begin
  perform public.wajib_peran('{kepala,sekretaris,bendahara,ketua}');
  select * into req from public.pengajuan p where p.id = putuskan_pengajuan.id for update;
  if req.id is null or (
    public.lihat_semua() or req.id_divisi = any (public.divisi_penuh())
  ) is not true then
    raise exception 'Data tidak ditemukan.';
  end if;
  if req.status not like 'menunggu\_%' then
    raise exception 'Pengajuan ini tidak sedang menunggu persetujuan.';
  end if;
  if req.id_pemohon = auth.uid() then -- AK-6
    raise exception 'Anda tidak bisa memutuskan pengajuan sendiri.' using errcode = '42501';
  end if;
  stage := substr(req.status, 10);
  if (case stage
    when 'kepala' then public.memimpin(auth.uid(), req.id_divisi)
    when 'bendahara' then public.punya_peran('{bendahara}')
    else public.punya_peran('{ketua}')
  end) is not true then
    raise exception 'Tahap ini bukan wewenang Anda.' using errcode = '42501';
  end if;
  if hasil is null or hasil not in ('setuju', 'kembalikan', 'tolak') then
    raise exception 'Pilih keputusan.';
  end if;
  if hasil <> 'setuju' and note is null then
    raise exception 'Isi catatannya.';
  end if;

  if hasil = 'setuju' then
    perform public.cek_program(req.id_program);
    if stage <> 'kepala' then
      perform public.cek_dana(req.id_divisi, req.id_unit, req.id_jenis_dana, req.id_program, req.nilai, req.id);
    end if;
    if stage = 'bendahara' then
      -- Read again here (6.4). Roles of the requester and a skipped kepala keep ketua required.
      req.perlu_ketua := req.nilai > (select (s.nilai #>> '{}')::numeric from public.pengaturan s where s.kunci = 'batas_ketua')
        or public.memimpin(req.id_pemohon, req.id_divisi)
        or req.id_pemohon = any (public.pemegang_peran('{bendahara}'))
        or coalesce((
          select s.tahap <> 'kepala' or s.hasil <> 'setuju' from public.persetujuan s
          where s.id_pengajuan = req.id order by s.pada desc limit 1
        ), true);
    end if;
    req.status := case stage
      when 'kepala' then case
        when req.id_pemohon = any (public.pemegang_peran('{bendahara}')) then 'menunggu_ketua' else 'menunggu_bendahara' end
      when 'bendahara' then case when req.perlu_ketua then 'menunggu_ketua' else 'disetujui' end
      else 'disetujui'
    end;
    if stage = 'kepala' and req.status = 'menunggu_ketua' then
      req.perlu_ketua := true;
      perform public.cek_dana(req.id_divisi, req.id_unit, req.id_jenis_dana, req.id_program, req.nilai, req.id);
    end if;
  else
    req.status := case hasil when 'tolak' then 'ditolak' else 'dikembalikan' end;
    req.alasan := note;
  end if;

  insert into public.persetujuan (id_pengajuan, tahap, hasil, catatan, id_pengguna) values (req.id, stage, hasil, note, auth.uid());
  update public.pengajuan p set status = req.status, perlu_ketua = req.perlu_ketua, alasan = req.alasan where p.id = req.id;

  if hasil = 'setuju' then
    perform public.kabari_tahap(req);
  end if;
  if req.status in ('disetujui', 'ditolak', 'dikembalikan') then
    perform public.catat_notifikasi(array[req.id_pemohon],
      case req.status when 'disetujui' then 'Pengajuan disetujui' when 'ditolak' then 'Pengajuan ditolak' else 'Pengajuan dikembalikan' end,
      format('%s, %s', req.keperluan, public.rupiah(req.nilai)), '/pengajuan/detail?id=' || req.id, true);
  end if;
  return req.status;
end
$$;

/* The requester drops a draft. Bendahara drops an approved request that is no longer needed. */
create function public.batalkan_pengajuan(id uuid, alasan text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
  note text := nullif(btrim(alasan), '');
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  select * into req from public.pengajuan p where p.id = batalkan_pengajuan.id for update;
  if req.id is null or (req.id_pemohon = auth.uid() or public.punya_peran('{bendahara}')) is not true then
    raise exception 'Data tidak ditemukan.';
  end if;
  if req.status in ('draf', 'dikembalikan') and req.id_pemohon = auth.uid() then
    null;
  elsif req.status = 'disetujui' and public.punya_peran('{bendahara}') then
    if note is null then
      raise exception 'Isi alasannya.';
    end if;
    perform public.catat_notifikasi(array[req.id_pemohon], 'Pengajuan dibatalkan',
      format('%s, %s', req.keperluan, public.rupiah(req.nilai)), '/pengajuan/detail?id=' || req.id, true);
  else
    raise exception 'Pengajuan ini tidak bisa dibatalkan.';
  end if;
  update public.pengajuan p set status = 'dibatalkan', alasan = coalesce(note, p.alasan) where p.id = req.id;
end
$$;

create function public.cairkan_pengajuan(id uuid, rekening uuid, tanggal date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
  account public.rekening;
  number text;
begin
  perform public.wajib_peran('{bendahara}');
  select * into req from public.pengajuan p where p.id = cairkan_pengajuan.id for update;
  if req.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if req.status <> 'disetujui' then
    raise exception 'Pengajuan ini belum disetujui atau sudah dicairkan.';
  end if;
  perform public.cek_program(req.id_program);
  perform public.cek_rekening(rekening, req.id_divisi, req.id_unit);
  select * into account from public.rekening r where r.id = cairkan_pengajuan.rekening;
  if account.jenis = 'bank' and not public.ada_lampiran('pencairan', req.id) then
    raise exception 'Tambahkan foto bukti transfer.';
  end if;
  perform public.cek_tanggal(tanggal, account.id);
  perform public.cek_saldo(account.id, req.nilai);
  perform public.cek_dana(req.id_divisi, req.id_unit, req.id_jenis_dana, req.id_program, req.nilai, req.id);

  insert into public.mutasi_kas (tanggal, id_rekening, id_divisi, id_unit, nilai, sumber, id_sumber, keterangan)
  values (cairkan_pengajuan.tanggal, account.id, account.id_divisi, account.id_unit, -req.nilai, 'pengajuan', req.id, req.keperluan);
  if req.jenis <> 'uang_muka' then
    insert into public.mutasi_dana (tanggal, id_divisi, id_unit, id_program, id_jenis_dana, id_kategori, nilai, sumber, id_sumber)
    select cairkan_pengajuan.tanggal, req.id_divisi, req.id_unit, req.id_program, req.id_jenis_dana, r.id_kategori, -r.nilai, 'pengajuan', req.id
    from public.rincian_pengajuan r where r.id_pengajuan = req.id order by r.urutan;
  end if;

  number := public.nomor_baru('BKK', tanggal);
  update public.pengajuan p set
    status = case req.jenis when 'uang_muka' then 'dicairkan' else 'selesai' end,
    id_rekening_asal = account.id, dicairkan_pada = cairkan_pengajuan.tanggal, nomor_bukti = number
  where p.id = req.id;
  perform public.catat_notifikasi(array[req.id_pemohon], 'Dana sudah cair',
    format('%s, %s', req.keperluan, public.rupiah(req.nilai)), '/pengajuan/detail?id=' || req.id);
  return number;
end
$$;

/* A-3. The voucher number is not used again (UG-6), it stays in the audit trail. */
create function public.batalkan_pencairan(id uuid, alasan text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req public.pengajuan;
begin
  perform public.wajib_peran('{bendahara}');
  select * into req from public.pengajuan p where p.id = batalkan_pencairan.id for update;
  if req.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if req.nomor_bukti is null or req.jenis = 'uang_muka' and req.status = 'selesai' then
    raise exception 'Pencairan ini tidak bisa dibatalkan.';
  end if;
  if coalesce(btrim(alasan), '') = '' then
    raise exception 'Isi alasannya.';
  end if;
  perform public.cek_program(req.id_program);
  -- Locks the fund before the status changes, so another check cannot miss this amount
  perform public.kunci_rekening(req.id_rekening_asal);
  perform public.kunci_dana(req.id_divisi, req.id_unit, req.id_jenis_dana, req.id_program);
  perform public.balikkan_mutasi('pengajuan', req.id, 'Pembatalan ' || req.nomor_bukti);
  update public.lampiran l set sumber = 'pencairan_batal' where l.sumber = 'pencairan' and l.id_sumber = req.id;
  update public.lpj l set status = 'draf' where l.id_pengajuan = req.id and l.status <> 'diterima';
  update public.pengajuan p set
    status = 'disetujui', id_rekening_asal = null, dicairkan_pada = null, nomor_bukti = null, alasan = btrim(batalkan_pencairan.alasan)
  where p.id = req.id;
  perform public.catat_notifikasi(array[req.id_pemohon], 'Pencairan dibatalkan',
    format('%s, %s', req.keperluan, public.rupiah(req.nilai)), '/pengajuan/detail?id=' || req.id);
end
$$;

grant execute on function
  public.dana_tersedia(uuid, uuid, uuid, uuid, uuid), public.simpan_pengajuan(jsonb, jsonb), public.ajukan_pengajuan(uuid),
  public.putuskan_pengajuan(uuid, text, text), public.batalkan_pengajuan(uuid, text),
  public.cairkan_pengajuan(uuid, uuid, date), public.batalkan_pencairan(uuid, text)
to authenticated;

-- Balance per account. RLS of rekening and mutasi_kas applies (AR-2).
create view public.saldo_rekening_kini with (security_invoker = true) as
  select r.id, r.nama, r.jenis, r.nama_bank, r.nomor, r.id_divisi, r.id_unit, r.pagu, r.penanggung_jawab, r.aktif,
    coalesce((select sum(m.nilai) from public.mutasi_kas m where m.id_rekening = r.id), 0) as saldo
  from public.rekening r;
revoke all on public.saldo_rekening_kini from anon, authenticated;
grant select on public.saldo_rekening_kini to authenticated;
