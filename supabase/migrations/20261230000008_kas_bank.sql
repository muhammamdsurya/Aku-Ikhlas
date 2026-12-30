-- T-09: accounts, transfers, allocations, cash counts, bank reconciliation (FR-5.1 to FR-5.7).

-- Reason of buka_rekonsiliasi, kept by the audit trail
alter table public.rekonsiliasi add column alasan_buka text;

-- FR-5.1. Running balance per account. RLS of mutasi_kas applies (AR-2).
create view public.buku_kas with (security_invoker = true) as
  select m.id, m.id_rekening, m.tanggal, m.nilai, m.sumber, m.id_sumber, m.keterangan, m.dibuat_pada,
    sum(m.nilai) over (partition by m.id_rekening order by m.tanggal, m.dibuat_pada, m.id) as saldo
  from public.mutasi_kas m;
revoke all on public.buku_kas from anon, authenticated;
grant select on public.buku_kas to authenticated;

/* Locks both accounts in one fixed order and checks that they can be used today. */
create function public.kunci_dua_rekening(satu uuid, dua uuid, tanggal date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.rekening r where r.id in (satu, dua) and r.aktif) <> (case when satu = dua then 1 else 2 end) then
    raise exception 'Pilih rekening yang aktif.';
  end if;
  perform public.cek_tanggal(tanggal, least(satu, dua));
  perform public.cek_tanggal(tanggal, greatest(satu, dua));
end
$$;

-- FR-5.2 ------------------------------------------------------------------------

create function public.pindah_kas(data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  input public.pemindahan_kas := jsonb_populate_record(null::public.pemindahan_kas, data);
  source public.rekening;
  target public.rekening;
  note text := nullif(btrim(input.keterangan), '');
begin
  perform public.wajib_peran('{bendahara}');
  if input.id_rekening_asal is null or input.id_rekening_tujuan is null or input.id_rekening_asal = input.id_rekening_tujuan then
    raise exception 'Pilih dua rekening yang berbeda.';
  end if;
  if (round(input.nilai, 2) > 0) is not true then
    raise exception 'Isi nilai lebih dari Rp0.';
  end if;
  perform public.kunci_dua_rekening(input.id_rekening_asal, input.id_rekening_tujuan, input.tanggal);
  select * into source from public.rekening r where r.id = input.id_rekening_asal;
  select * into target from public.rekening r where r.id = input.id_rekening_tujuan;
  if source.id_divisi <> target.id_divisi or source.id_unit is distinct from target.id_unit then
    raise exception 'Kedua rekening harus milik divisi atau unit yang sama. Gunakan alokasi dana.';
  end if;
  perform public.cek_saldo(source.id, input.nilai);

  insert into public.pemindahan_kas as p (tanggal, id_rekening_asal, id_rekening_tujuan, nilai, keterangan)
  values (input.tanggal, source.id, target.id, round(input.nilai, 2), note) returning p.* into input;
  insert into public.mutasi_kas (tanggal, id_rekening, id_divisi, id_unit, nilai, sumber, id_sumber, keterangan) values
    (input.tanggal, source.id, source.id_divisi, source.id_unit, -input.nilai, 'pemindahan_kas', input.id, coalesce(note, 'Pindah ke ' || target.nama)),
    (input.tanggal, target.id, target.id_divisi, target.id_unit, input.nilai, 'pemindahan_kas', input.id, coalesce(note, 'Pindah dari ' || source.nama));
  return input.id;
end
$$;

-- FR-5.6 ------------------------------------------------------------------------

/* Rules that must hold when an allocation is proposed and again when it is approved. */
create function public.cek_alokasi(a public.alokasi_dana) returns void
language plpgsql security definer set search_path = '' as $$
declare
  side record;
begin
  perform public.kunci_dua_rekening(a.id_rekening_asal, a.id_rekening_tujuan, public.hari_ini());
  for side in
    select r.id_divisi, r.id_unit, x.program
    from (values (a.id_rekening_asal, a.id_program_asal), (a.id_rekening_tujuan, a.id_program_tujuan)) as x (account, program)
    join public.rekening r on r.id = x.account
    order by x.program
  loop
    perform public.cek_program(side.program);
    perform public.cek_dana_kategori(a.id_jenis_dana, side.program, '{}', 'masuk');
    if side.program is not null and not exists (
      select 1 from public.program g
      where g.id = side.program and g.id_divisi = side.id_divisi and public.unit_pemilik(g.id_unit) is not distinct from side.id_unit
    ) then
      raise exception 'Program harus milik divisi atau unit rekeningnya.';
    end if;
  end loop;
  if a.id_program_asal is not distinct from a.id_program_tujuan and exists (
    select 1 from public.rekening s, public.rekening t
    where s.id = a.id_rekening_asal and t.id = a.id_rekening_tujuan and s.id_divisi = t.id_divisi and s.id_unit is not distinct from t.id_unit
  ) then
    raise exception 'Divisi, unit, atau program harus berbeda. Gunakan pindah kas.';
  end if;
end
$$;

create function public.usulkan_alokasi(data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  a public.alokasi_dana := jsonb_populate_record(null::public.alokasi_dana, data);
begin
  perform public.wajib_peran('{bendahara}');
  if a.id_rekening_asal is null or a.id_rekening_tujuan is null then
    raise exception 'Pilih rekening asal dan tujuan.';
  end if;
  if (round(a.nilai, 2) > 0) is not true then
    raise exception 'Isi nilai lebih dari Rp0.';
  end if;
  if coalesce(btrim(a.alasan), '') = '' then
    raise exception 'Isi alasannya.';
  end if;
  perform public.cek_alokasi(a);
  insert into public.alokasi_dana as x (id_rekening_asal, id_rekening_tujuan, id_jenis_dana, id_program_asal, id_program_tujuan, nilai, alasan)
  values (a.id_rekening_asal, a.id_rekening_tujuan, a.id_jenis_dana, a.id_program_asal, a.id_program_tujuan, round(a.nilai, 2), btrim(a.alasan))
  returning x.* into a;
  perform public.catat_notifikasi(public.pemegang_peran('{ketua}'), 'Alokasi dana menunggu persetujuan', public.rupiah(a.nilai), '/antrean');
  return a.id;
end
$$;

/* hasil: setuju or tolak. Each side sees only its own ledger row, so the texts never name the other side (AK-5). */
create function public.putuskan_alokasi(id uuid, hasil text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.alokasi_dana;
  today date := public.hari_ini();
begin
  perform public.wajib_peran('{ketua}');
  select * into a from public.alokasi_dana x where x.id = putuskan_alokasi.id for update;
  if a.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if a.status <> 'menunggu_ketua' then
    raise exception 'Alokasi ini sudah diputuskan.';
  end if;
  if a.dibuat_oleh = auth.uid() then
    raise exception 'Anda tidak bisa memutuskan usulan sendiri.' using errcode = '42501';
  end if;
  if (hasil in ('setuju', 'tolak')) is not true then
    raise exception 'Pilih keputusan.';
  end if;

  if hasil = 'setuju' then
    perform public.cek_alokasi(a);
    perform public.cek_saldo(a.id_rekening_asal, a.nilai);
    perform public.cek_dana(r.id_divisi, r.id_unit, a.id_jenis_dana, a.id_program_asal, a.nilai)
    from public.rekening r where r.id = a.id_rekening_asal;

    -- The same account needs no cash rows, the money stays where it is
    if a.id_rekening_asal <> a.id_rekening_tujuan then
      insert into public.mutasi_kas (tanggal, id_rekening, id_divisi, id_unit, nilai, sumber, id_sumber, keterangan)
      select today, r.id, r.id_divisi, r.id_unit, x.nilai, 'alokasi_dana', a.id, x.note
      from (values (a.id_rekening_asal, -a.nilai, 'Alokasi dana keluar'), (a.id_rekening_tujuan, a.nilai, 'Alokasi dana masuk')) as x (account, nilai, note)
      join public.rekening r on r.id = x.account;
    end if;
    insert into public.mutasi_dana (tanggal, id_divisi, id_unit, id_program, id_jenis_dana, nilai, sumber, id_sumber)
    select today, r.id_divisi, coalesce(r.id_unit, g.id_unit), x.program, a.id_jenis_dana, x.nilai, 'alokasi_dana', a.id
    from (values (a.id_rekening_asal, a.id_program_asal, -a.nilai), (a.id_rekening_tujuan, a.id_program_tujuan, a.nilai)) as x (account, program, nilai)
    join public.rekening r on r.id = x.account
    left join public.program g on g.id = x.program;
  end if;

  update public.alokasi_dana x set status = case hasil when 'setuju' then 'disetujui' else 'ditolak' end where x.id = a.id;
  perform public.catat_notifikasi(array[a.dibuat_oleh], case hasil when 'setuju' then 'Alokasi dana disetujui' else 'Alokasi dana ditolak' end,
    public.rupiah(a.nilai), '/rekening');
end
$$;

-- FR-5.5 ------------------------------------------------------------------------

/* The count is always of today, because it is compared with the balance of this moment. */
create function public.simpan_hitung_kas(data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  input public.hitung_kas := jsonb_populate_record(null::public.hitung_kas, data);
  account public.rekening;
  today date := public.hari_ini();
begin
  perform public.wajib_peran('{bendahara}');
  select * into account from public.rekening r where r.id = input.id_rekening and r.aktif and r.jenis in ('kas_tunai', 'kas_kecil');
  if account.id is null then
    raise exception 'Pilih kas tunai atau kas kecil yang aktif.';
  end if;
  if (round(input.saldo_fisik, 2) >= 0) is not true then
    raise exception 'Isi hasil hitungan.';
  end if;
  perform public.cek_tanggal(today, account.id);
  input.saldo_fisik := round(input.saldo_fisik, 2);
  input.saldo_catatan := public.saldo_rekening(account.id);
  input.penjelasan := nullif(btrim(input.penjelasan), '');
  if input.saldo_fisik = input.saldo_catatan then
    input.id_jenis_dana := null;
  else
    if input.penjelasan is null then
      raise exception 'Jelaskan selisihnya.';
    end if;
    perform public.cek_dana_kategori(input.id_jenis_dana, null, '{}', 'masuk');
  end if;

  insert into public.hitung_kas as h (id_rekening, tanggal, saldo_catatan, saldo_fisik, id_jenis_dana, penjelasan)
  values (account.id, today, input.saldo_catatan, input.saldo_fisik, input.id_jenis_dana, input.penjelasan) returning h.* into input;
  if input.selisih <> 0 then
    if input.selisih < 0 then
      perform public.cek_dana(account.id_divisi, account.id_unit, input.id_jenis_dana, null, -input.selisih);
    end if;
    insert into public.mutasi_kas (tanggal, id_rekening, id_divisi, id_unit, nilai, sumber, id_sumber, keterangan)
    values (today, account.id, account.id_divisi, account.id_unit, input.selisih, 'hitung_kas', input.id, 'Selisih hitung kas');
    insert into public.mutasi_dana (tanggal, id_divisi, id_unit, id_jenis_dana, nilai, sumber, id_sumber)
    values (today, account.id_divisi, account.id_unit, input.id_jenis_dana, input.selisih, 'hitung_kas', input.id);
  end if;
  return input.id;
end
$$;

-- FR-5.4 ------------------------------------------------------------------------

/* Closed months refuse every change to their bank rows. */
create function public.cek_bulan_terbuka(id_rekening uuid, tanggal date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.kunci_rekening(id_rekening);
  if exists (
    select 1 from public.rekonsiliasi r
    where r.id_rekening = cek_bulan_terbuka.id_rekening and r.status = 'disahkan' and tanggal < r.bulan + interval '1 month'
  ) then
    raise exception 'Bulan ini sudah disahkan. Minta Ketua membukanya.';
  end if;
end
$$;

/* baris: [{ tanggal, keterangan, nilai }]. Importing the same file again adds nothing. */
create function public.impor_mutasi_bank(id_rekening uuid, baris jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  total int;
  added int;
  closed date;
begin
  perform public.wajib_peran('{bendahara}');
  if not exists (select 1 from public.rekening r where r.id = impor_mutasi_bank.id_rekening and r.jenis = 'bank') then
    raise exception 'Pilih rekening bank.';
  end if;
  if jsonb_typeof(baris) is distinct from 'array' or jsonb_array_length(baris) not between 1 and 5000 then
    raise exception 'Impor 1 sampai 5.000 baris.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(baris) as b (tanggal date, nilai numeric)
    where (b.tanggal between '2000-01-01' and public.hari_ini() and round(b.nilai, 2) <> 0 and b.nilai <> 'NaN') is not true
  ) then
    raise exception 'Ada baris dengan tanggal atau nilai yang salah.';
  end if;
  total := jsonb_array_length(baris);
  perform public.kunci_rekening(impor_mutasi_bank.id_rekening);
  select max(r.bulan) + interval '1 month' into closed
  from public.rekonsiliasi r where r.id_rekening = impor_mutasi_bank.id_rekening and r.status = 'disahkan';

  insert into public.mutasi_bank_impor (id_rekening, tanggal, keterangan, nilai)
  select impor_mutasi_bank.id_rekening, n.tanggal, n.keterangan, n.nilai
  from (
    select b.*, row_number() over (partition by b.tanggal, b.keterangan, b.nilai) as copy
    from (
      select x.tanggal, left(btrim(coalesce(x.keterangan, '')), 300) as keterangan, round(x.nilai, 2) as nilai
      from jsonb_to_recordset(baris) as x (tanggal date, keterangan text, nilai numeric)
    ) b
  ) n
  where (closed is null or n.tanggal >= closed) and n.copy > (
    select count(*) from public.mutasi_bank_impor i
    where i.id_rekening = impor_mutasi_bank.id_rekening and i.tanggal = n.tanggal and i.keterangan = n.keterangan and i.nilai = n.nilai
  );
  get diagnostics added = row_count;
  return jsonb_build_object('masuk', added, 'dilewati', total - added);
end
$$;

/* Pairs rows with the same amount, at most 3 days apart, when each has exactly one candidate. Returns the number of pairs. */
create function public.cocokkan_mutasi(id_rekening uuid, bulan date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  first_day date := date_trunc('month', bulan)::date;
  paired int;
begin
  perform public.wajib_peran('{bendahara}');
  perform public.cek_bulan_terbuka(cocokkan_mutasi.id_rekening, first_day);
  with candidate as (
    select i.id as bank, i.tanggal, m.id as book
    from public.mutasi_bank_impor i
    join public.mutasi_kas m on m.id_rekening = i.id_rekening and m.nilai = i.nilai and m.tanggal between i.tanggal - 3 and i.tanggal + 3
    where i.id_rekening = cocokkan_mutasi.id_rekening and i.status = 'belum'
      and i.tanggal >= first_day - 6 and i.tanggal < first_day + interval '1 month 6 days'
      and not exists (select 1 from public.mutasi_bank_impor used where used.id_mutasi_kas = m.id)
  ), pair as (
    select c.*, count(*) over (partition by c.bank) as books, count(*) over (partition by c.book) as banks from candidate c
  )
  update public.mutasi_bank_impor i set status = 'cocok', id_mutasi_kas = p.book
  from pair p
  where i.id = p.bank and p.books = 1 and p.banks = 1 and p.tanggal >= first_day and p.tanggal < first_day + interval '1 month';
  get diagnostics paired = row_count;
  return paired;
end
$$;

/* Manual step: pair with a ledger row, ignore (abaikan), or undo when both are empty. */
create function public.cocokkan_manual(id uuid, id_mutasi_kas uuid default null, abaikan boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  line public.mutasi_bank_impor;
begin
  perform public.wajib_peran('{bendahara}');
  select * into line from public.mutasi_bank_impor i where i.id = cocokkan_manual.id;
  if line.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  perform public.cek_bulan_terbuka(line.id_rekening, line.tanggal);
  if cocokkan_manual.id_mutasi_kas is not null then
    if not exists (
      select 1 from public.mutasi_kas m
      where m.id = cocokkan_manual.id_mutasi_kas and m.id_rekening = line.id_rekening and m.nilai = line.nilai
    ) then
      raise exception 'Pilih mutasi dengan nilai yang sama.';
    end if;
    if exists (
      select 1 from public.mutasi_bank_impor i where i.id_mutasi_kas = cocokkan_manual.id_mutasi_kas and i.id <> line.id
    ) then
      raise exception 'Mutasi ini sudah dicocokkan.';
    end if;
  end if;
  update public.mutasi_bank_impor i set
    id_mutasi_kas = cocokkan_manual.id_mutasi_kas,
    status = case when cocokkan_manual.id_mutasi_kas is not null then 'cocok' when abaikan then 'diabaikan' else 'belum' end
  where i.id = line.id;
end
$$;

/* Draft for one ended month. */
create function public.simpan_rekonsiliasi(id_rekening uuid, bulan date, saldo_bank numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  first_day date := date_trunc('month', bulan)::date;
  saved uuid;
begin
  perform public.wajib_peran('{bendahara}');
  if not exists (select 1 from public.rekening r where r.id = simpan_rekonsiliasi.id_rekening and r.jenis = 'bank') then
    raise exception 'Pilih rekening bank.';
  end if;
  if (first_day + interval '1 month' <= public.hari_ini()) is not true then
    raise exception 'Bulan ini belum berakhir.';
  end if;
  if simpan_rekonsiliasi.saldo_bank is null then
    raise exception 'Isi saldo akhir di bank.';
  end if;
  perform public.cek_bulan_terbuka(simpan_rekonsiliasi.id_rekening, first_day);
  insert into public.rekonsiliasi as r (id_rekening, bulan, saldo_bank, saldo_catatan)
  select simpan_rekonsiliasi.id_rekening, first_day, round(simpan_rekonsiliasi.saldo_bank, 2), coalesce(sum(m.nilai), 0)
  from public.mutasi_kas m
  where m.id_rekening = simpan_rekonsiliasi.id_rekening and m.tanggal < first_day + interval '1 month'
  on conflict on constraint rekonsiliasi_id_rekening_bulan_key do update
    set saldo_bank = excluded.saldo_bank, saldo_catatan = excluded.saldo_catatan
  returning r.id into saved;
  return saved;
end
$$;

create function public.sahkan_rekonsiliasi(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target public.rekonsiliasi;
begin
  perform public.wajib_peran('{bendahara}');
  -- Account first, the same order as simpan_rekonsiliasi
  perform public.kunci_rekening((select r.id_rekening from public.rekonsiliasi r where r.id = sahkan_rekonsiliasi.id));
  select * into target from public.rekonsiliasi r where r.id = sahkan_rekonsiliasi.id;
  if target.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  perform public.cek_bulan_terbuka(target.id_rekening, target.bulan);
  select coalesce(sum(m.nilai), 0) into target.saldo_catatan from public.mutasi_kas m
  where m.id_rekening = target.id_rekening and m.tanggal < target.bulan + interval '1 month';
  if target.saldo_bank <> target.saldo_catatan then
    raise exception 'Saldo bank dan catatan selisih %.', public.rupiah(abs(target.saldo_bank - target.saldo_catatan));
  end if;
  update public.rekonsiliasi r set status = 'disahkan', saldo_catatan = target.saldo_catatan, alasan_buka = null where r.id = target.id;
end
$$;

create function public.buka_rekonsiliasi(id uuid, alasan text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target public.rekonsiliasi;
  account public.rekening;
begin
  perform public.wajib_peran('{ketua}');
  perform public.kunci_rekening((select r.id_rekening from public.rekonsiliasi r where r.id = buka_rekonsiliasi.id));
  select * into target from public.rekonsiliasi r where r.id = buka_rekonsiliasi.id;
  if target.id is null then
    raise exception 'Data tidak ditemukan.';
  end if;
  if coalesce(btrim(alasan), '') = '' then
    raise exception 'Isi alasannya.';
  end if;
  if target.status <> 'disahkan' then
    raise exception 'Bulan ini tidak sedang disahkan.';
  end if;
  -- A later closed month would keep this one shut (UG-9)
  if exists (
    select 1 from public.rekonsiliasi r where r.id_rekening = target.id_rekening and r.status = 'disahkan' and r.bulan > target.bulan
  ) then
    raise exception 'Buka bulan yang lebih baru dulu.';
  end if;
  update public.rekonsiliasi r set status = 'draf', alasan_buka = btrim(alasan) where r.id = target.id;
  select * into account from public.rekening r where r.id = target.id_rekening;
  perform public.catat_notifikasi(public.pemegang_peran('{bendahara}'), 'Rekonsiliasi dibuka', account.nama,
    format('/rekening/rekonsiliasi?id=%s&bulan=%s', account.id, to_char(target.bulan, 'YYYY-MM')));
end
$$;

grant execute on function
  public.pindah_kas(jsonb), public.usulkan_alokasi(jsonb), public.putuskan_alokasi(uuid, text), public.simpan_hitung_kas(jsonb),
  public.impor_mutasi_bank(uuid, jsonb), public.cocokkan_mutasi(uuid, date), public.cocokkan_manual(uuid, uuid, boolean),
  public.simpan_rekonsiliasi(uuid, date, numeric), public.sahkan_rekonsiliasi(uuid), public.buka_rekonsiliasi(uuid, text)
to authenticated;
