-- Money in and out per month of one year, for the dashboard and the yearly report.

/*
 * Twelve rows. masuk and keluar follow the totals of laporan_ringkas (no titipan, no opening balance),
 * saldo is what all funds hold at the end of the month. Same scope rules as laporan_ringkas.
 */
create function public.arus_bulanan(
  tahun int, id_divisi uuid default null, id_unit uuid default null, id_program uuid default null
) returns table (bulan date, masuk numeric, keluar numeric, saldo numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  all_rows boolean := public.lihat_semua();
  divisions uuid[] := public.divisi_penuh();
  units uuid[] := public.unit_terbatas();
  programs uuid[] := public.program_panitia();
  combined boolean := not all_rows and public.punya_peran('{pembina}') and arus_bulanan.id_divisi is null and arus_bulanan.id_program is null;
  first_day date;
begin
  perform public.wajib_peran('{staf,panitia,kepala,sekretaris,bendahara,ketua,pengawas,pembina}');
  if (tahun between 2000 and 2100) is not true then
    raise exception 'Periksa tahunnya.';
  end if;
  first_day := make_date(tahun, 1, 1);

  return query
  with monthly as (
    select
      case when m.tanggal >= first_day then date_trunc('month', m.tanggal)::date end as start, -- null: before this year
      sum(m.nilai) filter (where j.sifat <> 'titipan' and m.sumber = 'penerimaan' and p.jenis <> 'saldo_awal') as income,
      -sum(m.nilai) filter (where j.sifat <> 'titipan' and m.sumber in ('pengajuan', 'lpj')) as expense,
      sum(m.nilai) as change
    from public.mutasi_dana m
    join public.jenis_dana j on j.id = m.id_jenis_dana
    left join public.penerimaan p on m.sumber = 'penerimaan' and p.id = m.id_sumber
    where m.tanggal < make_date(tahun + 1, 1, 1)
      and (combined or all_rows or m.id_divisi = any (divisions) or m.id_unit = any (units) or m.id_program = any (programs))
      and (arus_bulanan.id_divisi is null or m.id_divisi = arus_bulanan.id_divisi)
      and (arus_bulanan.id_unit is null or m.id_unit = arus_bulanan.id_unit)
      and (arus_bulanan.id_program is null or m.id_program = arus_bulanan.id_program)
    group by 1
  )
  select g.start, coalesce(t.income, 0), coalesce(t.expense, 0),
    coalesce((select b.change from monthly b where b.start is null), 0) + sum(coalesce(t.change, 0)) over (order by g.start)
  from (select (first_day + make_interval(months => n))::date as start from generate_series(0, 11) n) g
  left join monthly t on t.start = g.start
  order by g.start;
end
$$;
grant execute on function public.arus_bulanan(int, uuid, uuid, uuid) to authenticated;
