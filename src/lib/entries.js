/** Limits a mutasi_dana query to the rows behind one report figure (FR-6.8). `filter` comes from buildReport. */
export function filterEntries(query, { from, to, divisionId, unitId, programId }, filter) {
  query = query.gte('tanggal', from).lte('tanggal', to)
  if (divisionId) query = query.eq('id_divisi', divisionId)
  if (unitId) query = query.eq('id_unit', unitId)
  if (programId) query = query.eq('id_program', programId)
  if (filter.sources) query = query.in('sumber', filter.sources)
  if (filter.fund) query = query.eq('id_jenis_dana', filter.fund)
  if (filter.held !== undefined) query = filter.held ? query.eq('jenis_dana.sifat', 'titipan') : query.neq('jenis_dana.sifat', 'titipan')
  for (const [column, value] of [['id_kategori', filter.category], ['id_program', filter.program]]) {
    if (value === null) query = query.is(column, null)
    else if (value) query = query.eq(column, value)
  }
  return query
}
/** The inner join makes the filter on jenis_dana.sifat drop rows. */
export const ENTRY_COLUMNS =
  'id, tanggal, nilai, sumber, id_sumber, kategori(nama), jenis_dana!inner(nama, sifat), divisi(nama), unit(nama), program(nama)'
