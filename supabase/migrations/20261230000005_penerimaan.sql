-- T-06: money helpers (6.1, 6.2) and receipt functions (6.4, FR-3.1 to FR-3.6).

create function public.rupiah(nilai numeric) returns text
language sql immutable set search_path = '' as $$
  select 'Rp' || replace(to_char(nilai, 'FM999,999,999,999,990'), ',', '.')
$$;

-- Owner of the money: the unit when it keeps its own books, otherwise null for the division.
create function public.unit_pemilik(id_unit uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from public.unit u where u.id = $1 and u.pembukuan_terpisah
$$;

-- UG-5. Lock order everywhere: accounts, then funds, then nomor_urut.
create function public.kunci_rekening(id uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('rekening ' || $1, 0))
$$;
create function public.kunci_dana(id_divisi uuid, id_unit uuid, id_jenis_dana uuid, id_program uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(
    format('dana %s %s %s %s', $1, public.unit_pemilik($2), $3, $4), 0
  ))
$$;

-- 6.1 ------------------------------------------------------------------------

create function public.saldo_rekening(id uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.nilai), 0) from public.mutasi_kas m where m.id_rekening = $1
$$;

create function public.saldo_dana(id_divisi uuid, id_unit uuid, id_jenis_dana uuid, id_program uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(m.nilai), 0)
  from public.mutasi_dana m
  where m.id_divisi = $1 and m.id_jenis_dana = $3 and m.id_program is not distinct from $4
    and case when public.unit_pemilik($2) is null
      then m.id_unit is null or m.id_unit not in (select u.id from public.unit u where u.pembukuan_terpisah)
      else m.id_unit = $2
    end
$$;

-- Money of this fund that is out as an advance, or promised to an approved request.
create function public.dana_terpakai(
  id_divisi uuid, id_unit uuid, id_jenis_dana uuid, id_program uuid, daftar_status text[], kecuali uuid default null
) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(p.nilai), 0)
  from public.pengajuan p
  where p.id_divisi = $1 and p.id_jenis_dana = $3 and p.id_program is not distinct from $4
    and public.unit_pemilik(p.id_unit) is not distinct from public.unit_pemilik($2)
    and p.status = any ($5) and p.id is distinct from $6
$$;
create function public.uang_muka_berjalan(id_divisi uuid, id_unit uuid, id_jenis_dana uuid, id_program uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select public.dana_terpakai($1, $2, $3, $4, '{dicairkan,lpj_diajukan}')
$$;
create function public.hitung_dana_tersedia(
  id_divisi uuid, id_unit uuid, id_jenis_dana uuid, id_program uuid, kecuali uuid default null
) returns numeric
language sql stable security definer set search_path = '' as $$
  select public.saldo_dana($1, $2, $3, $4) - public.uang_muka_berjalan($1, $2, $3, $4)
    - public.dana_terpakai($1, $2, $3, $4, '{disetujui,menunggu_ketua}', $5)
$$;

-- Checks. Each takes the lock first, so what it reads stays true until commit. ------

-- UG-9. Also refuses dates before a closed month, they would change its closing balance.
create function public.cek_tanggal(tanggal date, id_rekening uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if tanggal is null then
    raise exception 'Isi tanggal.';
  end if;
  if tanggal > public.hari_ini() then
    raise exception 'Tanggal tidak boleh di masa depan.';
  end if;
  if id_rekening is null then
    return;
  end if;
  perform public.kunci_rekening(id_rekening);
  if exists (
    select 1 from public.rekonsiliasi r
    where r.id_rekening = cek_tanggal.id_rekening and r.status = 'disahkan' and tanggal < r.bulan + interval '1 month'
  ) then
    raise exception 'Bulan ini sudah direkonsiliasi untuk rekening tersebut. Minta Ketua membukanya.';
  end if;
end
$$;

-- UG-2
create function public.cek_rekening(id_rekening uuid, id_divisi uuid, id_unit uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.rekening r
    where r.id = cek_rekening.id_rekening and r.id_divisi = cek_rekening.id_divisi
      and r.id_unit is not distinct from public.unit_pemilik(cek_rekening.id_unit) and r.aktif
  ) then
    raise exception 'Pilih rekening aktif milik divisi atau unit ini.';
  end if;
end
$$;

-- UG-4
create function public.cek_saldo(id_rekening uuid, nilai numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.kunci_rekening(id_rekening);
  if public.saldo_rekening(id_rekening) < nilai then
    raise exception 'Saldo rekening tidak cukup.';
  end if;
end
$$;

-- UG-3
create function public.cek_dana(
  id_divisi uuid, id_unit uuid, id_jenis_dana uuid, id_program uuid, nilai numeric, kecuali uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  available numeric;
begin
  perform public.kunci_dana(id_divisi, id_unit, id_jenis_dana, id_program);
  if (select j.sifat from public.jenis_dana j where j.id = id_jenis_dana) = 'tidak_terikat' then
    return;
  end if;
  available := public.hitung_dana_tersedia(id_divisi, id_unit, id_jenis_dana, id_program, kecuali);
  if nilai > available then
    raise exception 'Dana tidak cukup. Tersedia %.', case when available > 0 then public.rupiah(available) else 'Rp0' end;
  end if;
end
$$;

-- The share lock keeps the program open until commit.
create function public.cek_program(id_program uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if id_program is null then
    return;
  end if;
  perform 1 from public.program g where g.id = id_program and g.status = 'berjalan' for share;
  if not found then
    raise exception 'Program sudah ditutup.';
  end if;
end
$$;

-- UG-6. The row stays locked until commit, so numbers have no gaps.
create function public.nomor_baru(jenis text, tanggal date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  year int := extract(year from tanggal);
  n int;
begin
  insert into public.nomor_urut as u (jenis, tahun, terakhir) values (nomor_baru.jenis, year, 1)
  on conflict on constraint nomor_urut_pkey do update set terakhir = u.terakhir + 1
  returning u.terakhir into n;
  return format('%s/%s/%s', jenis, year, lpad(n::text, greatest(5, length(n::text)), '0'));
end
$$;

/*
 * Owner of a new transaction. A program decides its own division and unit.
 * Then the caller must have an input role there.
 */
create function public.tentukan_pemilik(id_program uuid, inout id_divisi uuid, inout id_unit uuid)
language plpgsql security definer set search_path = '' as $$
declare
  g public.program;
begin
  if id_program is not null then
    perform public.cek_program(id_program);
    select * into g from public.program where id = id_program;
    id_divisi := g.id_divisi;
    if g.id_unit is not null then
      id_unit := g.id_unit;
    elsif public.unit_pemilik(id_unit) is not null then
      raise exception 'Program ini bukan milik unit tersebut.';
    end if;
  end if;
  if id_divisi is null then
    raise exception 'Pilih divisi.';
  end if;
  if (
    public.punya_peran('{bendahara}')
    or id_divisi = any (public.divisi_penuh())
    or id_unit = any (public.unit_terbatas())
    or id_program = any (public.program_panitia())
  ) is not true then
    raise exception 'Anda tidak bisa mencatat untuk divisi atau unit ini.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.divisi d where d.id = id_divisi and d.aktif)
    or (id_unit is not null and not exists (
      select 1 from public.unit u where u.id = tentukan_pemilik.id_unit and u.id_divisi = tentukan_pemilik.id_divisi and u.aktif
    )) then
    raise exception 'Divisi atau unit tidak aktif.';
  end if;
end
$$;

-- FR-3.4, active fund and category
create function public.cek_dana_kategori(id_jenis_dana uuid, id_program uuid, daftar_kategori uuid[], arah text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  f public.jenis_dana;
begin
  select * into f from public.jenis_dana j where j.id = id_jenis_dana and j.aktif;
  if f.id is null then
    raise exception 'Pilih jenis dana yang aktif.';
  end if;
  if f.wajib_program and id_program is null then
    raise exception 'Pilih program untuk jenis dana ini.';
  end if;
  if exists (
    select 1 from unnest(daftar_kategori) as c (id)
    where not exists (
      select 1 from public.kategori k where k.id = c.id and k.aktif and k.arah = cek_dana_kategori.arah
    )
  ) then
    raise exception 'Pilih kategori yang aktif.';
  end if;
end
$$;

/* UG-7, UG-8: books the opposite of everything still open for this source, dated today. */
create function public.balikkan_mutasi(sumber text, id_sumber uuid, keterangan text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  today date := public.hari_ini();
begin
  for r in
    select m.id_rekening, m.id_divisi, m.id_unit, sum(m.nilai) as total
    from public.mutasi_kas m
    where m.sumber = balikkan_mutasi.sumber and m.id_sumber = balikkan_mutasi.id_sumber
    group by 1, 2, 3 having sum(m.nilai) <> 0 order by 1
  loop
    perform public.cek_tanggal(today, r.id_rekening);
    if r.total > public.saldo_rekening(r.id_rekening) then
      raise exception 'Saldo rekening tidak cukup untuk pembatalan.';
    end if;
    insert into public.mutasi_kas (tanggal, id_rekening, id_divisi, id_unit, nilai, sumber, id_sumber, keterangan)
    values (today, r.id_rekening, r.id_divisi, r.id_unit, -r.total, sumber, id_sumber, keterangan);
  end loop;

  for r in
    select m.id_divisi, m.id_unit, m.id_program, m.id_jenis_dana, m.id_kategori, j.sifat, sum(m.nilai) as total
    from public.mutasi_dana m join public.jenis_dana j on j.id = m.id_jenis_dana
    where m.sumber = balikkan_mutasi.sumber and m.id_sumber = balikkan_mutasi.id_sumber
    group by 1, 2, 3, 4, 5, 6 having sum(m.nilai) <> 0 order by 1, 2, 3, 4, 5
  loop
    perform public.kunci_dana(r.id_divisi, r.id_unit, r.id_jenis_dana, r.id_program);
    -- Advances are money already spent, so they count here
    if r.sifat <> 'tidak_terikat' and r.total > public.saldo_dana(r.id_divisi, r.id_unit, r.id_jenis_dana, r.id_program)
      - public.uang_muka_berjalan(r.id_divisi, r.id_unit, r.id_jenis_dana, r.id_program) then
      raise exception 'Dana ini sudah terpakai, jadi tidak bisa dibatalkan.';
    end if;
    insert into public.mutasi_dana (tanggal, id_divisi, id_unit, id_program, id_jenis_dana, id_kategori, nilai, sumber, id_sumber)
    values (today, r.id_divisi, r.id_unit, r.id_program, r.id_jenis_dana, r.id_kategori, -r.total, sumber, id_sumber);
  end loop;
end
$$;

-- Callable functions (6.4) ------------------------------------------------------

create function public.pilihan_rekening(id_divisi uuid, id_unit uuid default null) returns table (id uuid, nama text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  -- AK-5: only for an owner the caller may enter data for
  if (
    public.punya_peran('{bendahara}')
    or pilihan_rekening.id_divisi = any (public.divisi_penuh())
    or pilihan_rekening.id_unit = any (public.unit_terbatas())
    or exists (
      select 1 from public.program g
      where g.id = any (public.program_panitia()) and g.id_divisi = pilihan_rekening.id_divisi
        and public.unit_pemilik(g.id_unit) is not distinct from public.unit_pemilik(pilihan_rekening.id_unit)
    )
  ) is not true then
    return;
  end if;
  return query
    select r.id, r.nama from public.rekening r
    where r.aktif and r.id_divisi = pilihan_rekening.id_divisi
      and r.id_unit is not distinct from public.unit_pemilik(pilihan_rekening.id_unit)
      and (pilihan_rekening.id_unit is null or exists (
        select 1 from public.unit u where u.id = pilihan_rekening.id_unit and u.id_divisi = pilihan_rekening.id_divisi
      ))
    order by r.nama;
end
$$;

create function public.simpan_penerimaan(data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  input public.penerimaan := jsonb_populate_record(null::public.penerimaan, data);
  saved public.penerimaan;
  notes jsonb := data -> 'pecahan';
  witness_1 text := nullif(btrim(data ->> 'saksi_1'), '');
  witness_2 text := nullif(btrim(data ->> 'saksi_2'), '');
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  if input.id_klien is null or input.jenis is null then
    raise exception 'Pilih jenis penerimaan.';
  end if;

  -- UG-10: a repeated call finds the same row
  perform pg_advisory_xact_lock(hashtextextended('klien ' || input.id_klien, 0));
  if input.id is not null then
    select * into saved from public.penerimaan p where p.id = input.id for update;
  else
    select * into saved from public.penerimaan p where p.id_klien = input.id_klien for update;
  end if;
  if (input.id is not null and saved.id is null) or saved.dibuat_oleh <> auth.uid() then
    raise exception 'Data tidak ditemukan.';
  end if;
  if saved.status <> 'draf' then
    if input.id is null then
      return jsonb_build_object('id', saved.id, 'status', saved.status, 'dugaan_ganda', false);
    end if;
    raise exception 'Data sudah dikirim, jadi tidak bisa diubah.';
  end if;

  -- Columns that do not belong to the kind are dropped (FR-3.1)
  if input.jenis = 'kotak_infaq' then
    select sum(n.key::numeric * n.value::numeric), jsonb_object_agg(n.key, n.value::int) into input.nilai, notes
    from jsonb_each_text(case jsonb_typeof(notes) when 'object' then notes else '{}' end) as n
    where n.key in ('100000', '75000', '50000', '20000', '10000', '5000', '2000', '1000', '500', '200', '100')
      and n.value ~ '^[1-9][0-9]{0,5}$';
    if lower(witness_1) = lower(witness_2) then
      raise exception 'Isi dua saksi yang berbeda.';
    end if;
    input.cara_bayar := 'tunai';
    input.nama_donatur := null;
    input.no_hp_donatur := null;
  elsif input.jenis = 'barang' then
    input.id_rekening := null;
    input.cara_bayar := null;
  elsif input.jenis = 'belum_teridentifikasi' then
    input.id_jenis_dana := null;
    input.id_kategori := null;
    input.id_program := null;
  elsif input.jenis = 'saldo_awal' then
    input.id_kategori := null;
    input.cara_bayar := null;
    input.nama_donatur := null;
    input.no_hp_donatur := null;
  end if;

  if (input.nilai > 0) is not true then
    raise exception 'Isi nilai lebih dari nol.';
  end if;
  if input.jenis in ('uang', 'belum_teridentifikasi') and input.cara_bayar is null then
    raise exception 'Pilih cara bayar.';
  end if;
  select * into input.id_divisi, input.id_unit from public.tentukan_pemilik(input.id_program, input.id_divisi, input.id_unit);
  if input.tanggal is null or input.tanggal > public.hari_ini() then
    raise exception 'Isi tanggal, paling lambat hari ini.';
  end if;
  if input.jenis <> 'barang' then
    perform public.cek_rekening(input.id_rekening, input.id_divisi, input.id_unit);
  end if;
  if input.jenis <> 'belum_teridentifikasi' then
    perform public.cek_dana_kategori(
      input.id_jenis_dana, input.id_program, case when input.jenis <> 'saldo_awal' then array[input.id_kategori] end, 'masuk'
    );
  end if;

  if saved.id is null then
    insert into public.penerimaan (
      id_klien, jenis, tanggal, id_divisi, id_unit, id_program, id_jenis_dana, id_kategori, id_rekening, nilai,
      cara_bayar, nama_donatur, no_hp_donatur, keterangan
    ) values (
      input.id_klien, input.jenis, input.tanggal, input.id_divisi, input.id_unit, input.id_program, input.id_jenis_dana,
      input.id_kategori, input.id_rekening, input.nilai, input.cara_bayar, nullif(btrim(input.nama_donatur), ''),
      nullif(btrim(input.no_hp_donatur), ''), nullif(btrim(input.keterangan), '')
    ) returning * into saved;
  else
    update public.penerimaan p set
      jenis = input.jenis, tanggal = input.tanggal, id_divisi = input.id_divisi, id_unit = input.id_unit,
      id_program = input.id_program, id_jenis_dana = input.id_jenis_dana, id_kategori = input.id_kategori,
      id_rekening = input.id_rekening, nilai = input.nilai, cara_bayar = input.cara_bayar,
      nama_donatur = nullif(btrim(input.nama_donatur), ''), no_hp_donatur = nullif(btrim(input.no_hp_donatur), ''),
      keterangan = nullif(btrim(input.keterangan), '')
    where p.id = saved.id returning * into saved;
    update public.lampiran l set id_divisi = saved.id_divisi, id_unit = saved.id_unit, id_program = saved.id_program
    where l.sumber = 'penerimaan' and l.id_sumber = saved.id;
  end if;

  if saved.jenis = 'kotak_infaq' then
    insert into public.hitung_kotak_infaq (id_penerimaan, pecahan, saksi_1, saksi_2) values (saved.id, notes, witness_1, witness_2)
    on conflict (id_penerimaan) do update set pecahan = excluded.pecahan, saksi_1 = excluded.saksi_1, saksi_2 = excluded.saksi_2;
  else
    delete from public.hitung_kotak_infaq h where h.id_penerimaan = saved.id;
  end if;

  -- FR-3.5: a warning only
  return jsonb_build_object('id', saved.id, 'status', saved.status, 'dugaan_ganda', exists (
    select 1 from public.penerimaan p
    where p.id_rekening = saved.id_rekening and p.tanggal = saved.tanggal and p.nilai = saved.nilai
      and p.id <> saved.id and p.status <> 'dibatalkan'
  ));
exception
  when unique_violation then
    raise exception 'Rekening ini sudah memiliki saldo awal.';
end
$$;

create function public.ajukan_penerimaan(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  row public.penerimaan;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara}');
  select * into row from public.penerimaan p where p.id = ajukan_penerimaan.id for update;
  if row.id is null or row.dibuat_oleh <> auth.uid() then
    raise exception 'Data tidak ditemukan.';
  end if;
  if row.status <> 'draf' then
    raise exception 'Data ini sudah dikirim.';
  end if;
  if row.cara_bayar in ('transfer', 'qris') and not public.ada_lampiran('penerimaan', row.id) then
    raise exception 'Tambahkan foto bukti transfer atau QRIS.';
  end if;
  if row.jenis = 'kotak_infaq' and not exists (
    select 1 from public.hitung_kotak_infaq h
    where h.id_penerimaan = row.id and h.saksi_1 is not null and h.saksi_2 is not null and lower(h.saksi_1) <> lower(h.saksi_2)
  ) then
    raise exception 'Isi dua saksi yang berbeda.';
  end if;
  perform public.cek_program(row.id_program);
  update public.penerimaan p set status = 'menunggu_verifikasi', alasan_batal = null where p.id = row.id;
end
$$;

create function public.verifikasi_penerimaan(id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  row public.penerimaan;
  account public.rekening;
  number text;
begin
  perform public.wajib_peran('{bendahara}');
  select * into row from public.penerimaan p where p.id = verifikasi_penerimaan.id for update;
  if row.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if row.status <> 'menunggu_verifikasi' then
    raise exception 'Data ini tidak sedang menunggu verifikasi.';
  end if;
  perform public.cek_program(row.id_program);
  perform public.cek_tanggal(row.tanggal, row.id_rekening);

  if row.jenis <> 'barang' then
    select * into account from public.rekening r where r.id = row.id_rekening;
    insert into public.mutasi_kas (tanggal, id_rekening, id_divisi, id_unit, nilai, sumber, id_sumber, keterangan)
    values (row.tanggal, account.id, account.id_divisi, account.id_unit, row.nilai, 'penerimaan', row.id, coalesce(
      (select k.nama from public.kategori k where k.id = row.id_kategori),
      case row.jenis when 'saldo_awal' then 'Saldo awal' else 'Belum teridentifikasi' end
    ));
    if row.id_jenis_dana is not null then
      insert into public.mutasi_dana (tanggal, id_divisi, id_unit, id_program, id_jenis_dana, id_kategori, nilai, sumber, id_sumber)
      values (row.tanggal, row.id_divisi, row.id_unit, row.id_program, row.id_jenis_dana, row.id_kategori, row.nilai, 'penerimaan', row.id);
    end if;
  end if;

  number := public.nomor_baru('KW', row.tanggal);
  update public.penerimaan p
  set status = 'terverifikasi', nomor_kwitansi = number, diverifikasi_oleh = auth.uid(), diverifikasi_pada = now()
  where p.id = row.id;
  return number;
end
$$;

create function public.kembalikan_penerimaan(id uuid, alasan text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  row public.penerimaan;
begin
  perform public.wajib_peran('{bendahara}');
  select * into row from public.penerimaan p where p.id = kembalikan_penerimaan.id for update;
  if row.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if row.status <> 'menunggu_verifikasi' then
    raise exception 'Data ini tidak sedang menunggu verifikasi.';
  end if;
  if coalesce(btrim(alasan), '') = '' then
    raise exception 'Isi alasannya.';
  end if;
  update public.penerimaan p set status = 'draf', alasan_batal = btrim(alasan) where p.id = row.id;
  perform public.catat_notifikasi(array[row.dibuat_oleh], 'Uang masuk dikembalikan',
    format('%s perlu diperbaiki.', public.rupiah(row.nilai)), '/penerimaan/detail?id=' || row.id);
end
$$;

create function public.tetapkan_penerimaan(id uuid, jenis_dana uuid, kategori uuid, program uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  row public.penerimaan;
  g public.program;
begin
  perform public.wajib_peran('{bendahara}');
  select * into row from public.penerimaan p where p.id = tetapkan_penerimaan.id for update;
  if row.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if row.jenis <> 'belum_teridentifikasi' or row.status <> 'terverifikasi' or row.id_jenis_dana is not null then
    raise exception 'Jenis dana penerimaan ini tidak bisa ditetapkan lagi.';
  end if;
  perform public.cek_dana_kategori(jenis_dana, program, array[kategori], 'masuk');
  if program is not null then
    perform public.cek_program(program);
    select * into g from public.program p where p.id = tetapkan_penerimaan.program;
    if g.id_divisi <> row.id_divisi or public.unit_pemilik(g.id_unit) is distinct from public.unit_pemilik(row.id_unit) then
      raise exception 'Program ini bukan milik divisi atau unit penerimaan.';
    end if;
    row.id_unit := coalesce(g.id_unit, row.id_unit);
  end if;
  update public.penerimaan p
  set id_jenis_dana = jenis_dana, id_kategori = kategori, id_program = program, id_unit = row.id_unit
  where p.id = row.id;
  insert into public.mutasi_dana (tanggal, id_divisi, id_unit, id_program, id_jenis_dana, id_kategori, nilai, sumber, id_sumber)
  values (public.hari_ini(), row.id_divisi, row.id_unit, program, jenis_dana, kategori, row.nilai, 'penerimaan', row.id);
end
$$;

create function public.batalkan_penerimaan(id uuid, alasan text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  row public.penerimaan;
begin
  perform public.wajib_peran('{bendahara}');
  select * into row from public.penerimaan p where p.id = batalkan_penerimaan.id for update;
  if row.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if row.status <> 'terverifikasi' then
    raise exception 'Hanya penerimaan terverifikasi yang bisa dibatalkan.';
  end if;
  if coalesce(btrim(alasan), '') = '' then
    raise exception 'Isi alasannya.';
  end if;
  perform public.balikkan_mutasi('penerimaan', row.id, 'Pembatalan ' || row.nomor_kwitansi);
  update public.penerimaan p set status = 'dibatalkan', alasan_batal = btrim(alasan) where p.id = row.id;
end
$$;

grant execute on function
  public.pilihan_rekening(uuid, uuid), public.simpan_penerimaan(jsonb), public.ajukan_penerimaan(uuid),
  public.verifikasi_penerimaan(uuid), public.kembalikan_penerimaan(uuid, text),
  public.tetapkan_penerimaan(uuid, uuid, uuid, uuid), public.batalkan_penerimaan(uuid, text)
to authenticated;

-- 'NaN' is greater than every number, so it would pass each "more than zero" check.
do $$
declare
  c record;
begin
  for c in
    select a.attrelid::regclass as tbl, a.attname as col
    from pg_attribute a join pg_class t on t.oid = a.attrelid
    where t.relnamespace = 'public'::regnamespace and t.relkind = 'r' and a.atttypid = 'numeric'::regtype
      and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
  loop
    execute format('alter table %s add constraint %I check (%I <> ''NaN'')', c.tbl, c.col || '_angka', c.col);
  end loop;
end
$$;
alter table public.pengaturan add constraint nilai_angka check (nilai <> '"NaN"');
