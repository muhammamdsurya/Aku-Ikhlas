-- T-10: report by program and by source, status for admin (FR-6.1 to FR-6.6, 8.3).

drop function public.laporan_ringkas(date, date, uuid, uuid);

/*
 * dana: saldo_akhir = saldo_awal + masuk - keluar + lain. A cancellation counts on the side it cancels,
 * and lain (allocations, cash count differences) adds up to the same total at every level.
 */
create function public.laporan_ringkas(
  dari date, sampai date, id_divisi uuid default null, id_unit uuid default null, id_program uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  all_rows boolean := public.lihat_semua();
  divisions uuid[] := public.divisi_penuh();
  units uuid[] := public.unit_terbatas();
  programs uuid[] := public.program_panitia();
  combined boolean := not all_rows and public.punya_peran('{pembina}') and laporan_ringkas.id_divisi is null and laporan_ringkas.id_program is null;
  result jsonb;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara,ketua,pengawas,pembina}');
  if dari is null or sampai is null or dari > sampai then
    raise exception 'Periksa tanggal awal dan akhir.';
  end if;

  with visible as (
    select m.*, u.nama as unit, u.pembukuan_terpisah
    from public.mutasi_dana m
    left join public.unit u on u.id = m.id_unit
    where m.tanggal <= sampai
      and (combined or all_rows or m.id_divisi = any (divisions) or m.id_unit = any (units) or m.id_program = any (programs))
      and (laporan_ringkas.id_divisi is null or m.id_divisi = laporan_ringkas.id_divisi)
      and (laporan_ringkas.id_unit is null or m.id_unit = laporan_ringkas.id_unit)
      and (laporan_ringkas.id_program is null or m.id_program = laporan_ringkas.id_program)
  ),
  detail as (
    select
      case
        when v.sumber = 'penerimaan' and p.jenis = 'saldo_awal' then 'saldo_awal'
        when v.sumber = 'penerimaan' then 'penerimaan'
        when v.sumber in ('pengajuan', 'lpj') then 'pengeluaran'
        when v.sumber = 'hitung_kas' then 'selisih'
        else 'alokasi'
      end as kelompok,
      case when combined then null else v.id_divisi end as id_divisi,
      case when combined then null else v.id_unit end as id_unit,
      case when combined then null else v.unit end as unit,
      v.id_kategori, v.id_jenis_dana, sum(v.nilai) as nilai
    from visible v
    left join public.penerimaan p on v.sumber = 'penerimaan' and p.id = v.id_sumber
    where v.tanggal >= dari
    group by 1, 2, 3, 4, 5, 6
    having sum(v.nilai) <> 0
  ),
  lines as (
    select d.kelompok, d.id_divisi, s.nama as divisi, d.id_unit, d.unit, d.id_kategori, k.nama as kategori,
      d.id_jenis_dana, j.nama as jenis_dana, j.sifat,
      case when d.kelompok = 'pengeluaran' then -d.nilai else d.nilai end as nilai
    from detail d
    join public.jenis_dana j on j.id = d.id_jenis_dana
    left join public.divisi s on s.id = d.id_divisi
    left join public.kategori k on k.id = d.id_kategori
  ),
  funds as (
    select
      case when combined then null else v.id_divisi end as id_divisi,
      case when not combined and v.pembukuan_terpisah then v.id_unit end as id_unit,
      case when not combined and v.pembukuan_terpisah then v.unit end as unit,
      v.id_jenis_dana,
      case when combined then null else v.id_program end as id_program,
      coalesce(sum(v.nilai) filter (where v.tanggal < dari), 0) as saldo_awal,
      coalesce(sum(v.nilai) filter (where v.tanggal >= dari and v.sumber = 'penerimaan'), 0) as masuk,
      coalesce(-sum(v.nilai) filter (where v.tanggal >= dari and v.sumber in ('pengajuan', 'lpj')), 0) as keluar,
      coalesce(sum(v.nilai) filter (where v.tanggal >= dari and v.sumber in ('alokasi_dana', 'hitung_kas')), 0) as lain,
      sum(v.nilai) as saldo_akhir
    from visible v
    group by 1, 2, 3, 4, 5
  ),
  cash as (
    select coalesce(sum(m.nilai) filter (where m.tanggal < dari), 0) as saldo_awal, coalesce(sum(m.nilai), 0) as saldo_akhir
    from public.mutasi_kas m
    where m.tanggal <= sampai
      and (combined or all_rows or m.id_divisi = any (divisions) or m.id_unit = any (units))
      and (laporan_ringkas.id_divisi is null or m.id_divisi = laporan_ringkas.id_divisi)
      and (laporan_ringkas.id_unit is null or m.id_unit = laporan_ringkas.id_unit)
  )
  select jsonb_build_object(
    'gabungan', combined,
    'total', (
      select jsonb_build_object(
        'penerimaan', coalesce(sum(l.nilai) filter (where l.kelompok = 'penerimaan' and l.sifat <> 'titipan'), 0),
        'pengeluaran', coalesce(sum(l.nilai) filter (where l.kelompok = 'pengeluaran' and l.sifat <> 'titipan'), 0),
        'titipan_masuk', coalesce(sum(l.nilai) filter (where l.kelompok = 'penerimaan' and l.sifat = 'titipan'), 0),
        'titipan_keluar', coalesce(sum(l.nilai) filter (where l.kelompok = 'pengeluaran' and l.sifat = 'titipan'), 0)
      ) from lines l
    ),
    'rincian', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.divisi, l.unit nulls first, l.kelompok, l.kategori, l.jenis_dana) from lines l
    ), '[]'),
    'dana', coalesce((
      select jsonb_agg(
        to_jsonb(f) || jsonb_build_object('divisi', s.nama, 'jenis_dana', j.nama, 'sifat', j.sifat, 'program', g.nama)
        order by s.nama, f.unit nulls first, j.nama, g.nama nulls first
      )
      from funds f
      join public.jenis_dana j on j.id = f.id_jenis_dana
      left join public.divisi s on s.id = f.id_divisi
      left join public.program g on g.id = f.id_program
    ), '[]'),
    -- Accounts have no program, and staff of a unit without its own books must not see them
    'kas', case when laporan_ringkas.id_program is null and (combined or all_rows or divisions <> '{}' or exists (
        select 1 from public.unit u where u.id = any (units) and u.pembukuan_terpisah
      )) then (select to_jsonb(c) from cash c) end
  ) into result;
  return result;
end
$$;
grant execute on function public.laporan_ringkas(date, date, uuid, uuid, uuid) to authenticated;

/* Home of admin (8.3): figures about the system, no money. The nightly backup reports as tindakan 'cadangan'. */
create function public.status_sistem() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.wajib_peran('{admin}');
  return jsonb_build_object(
    'pengguna_aktif', (select count(*) from public.pengguna p where p.aktif),
    'basis_data', pg_database_size(current_database()),
    'berkas', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o),
    'cadangan', (
      select jsonb_build_object('pada', a.pada, 'berhasil', coalesce((a.nilai_baru ->> 'berhasil')::boolean, false))
      from public.jejak_audit a where a.tindakan = 'cadangan' order by a.pada desc limit 1
    )
  );
end
$$;
grant execute on function public.status_sistem() to authenticated;
