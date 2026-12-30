import { remember } from './offline-cache'
import { must, rpc } from './rpc'
import { supabase } from './supabase'

/** Choices of both input forms, kept for offline use. Accounts carry id and name only (pilihan_rekening). */
export const loadOptions = (scope) => remember(`options ${scope.id}`, () => fetchOptions(scope))

async function fetchOptions({ divisionId, unitIds }) {
  const [divisions, programs, funds, categories, payees] = await Promise.all([
    must(supabase.from('divisi').select('id, nama, unit(id, nama, aktif, pembukuan_terpisah)').eq('aktif', true).order('nama')),
    must(supabase.from('program').select('id, nama, id_divisi, id_unit').eq('status', 'berjalan').order('nama')),
    must(supabase.from('jenis_dana').select('id, nama, sifat, wajib_program').eq('aktif', true).order('nama')),
    must(supabase.from('kategori').select('id, nama, arah, akun(kelompok)').eq('aktif', true).order('nama')),
    must(supabase.from('penerima_pembayaran').select('id, nama').eq('aktif', true).order('nama')),
  ])
  for (const d of divisions) d.unit = d.unit.filter((u) => u.aktif).sort((a, b) => a.nama.localeCompare(b.nama))
  const owners = divisions
    .filter((d) => !divisionId || d.id === divisionId)
    .flatMap((d) => (unitIds ?? [null, ...d.unit.filter((u) => u.pembukuan_terpisah).map((u) => u.id)]).map((unit) => [d.id, unit]))
  const lists = await Promise.all(owners.map(([id_divisi, id_unit]) => rpc('pilihan_rekening', { id_divisi, id_unit })))
  return { divisions, programs, funds, categories, payees, accounts: Object.fromEntries(owners.map(([d, u], i) => [`${d}/${u ?? ''}`, lists[i]])) }
}

/** Units without their own books use the accounts of the division (UG-2). */
export const accountsOf = ({ accounts }, divisionId, unitId) => accounts[`${divisionId}/${unitId ?? ''}`] ?? accounts[`${divisionId}/`] ?? []

/** Titipan is not income, so it only takes liability categories (FR-6.2). */
export const categoriesOf = ({ categories }, direction, fund) =>
  categories.filter((c) => c.arah === direction && (!fund || (fund.sifat === 'titipan') === (c.akun.kelompok === 'liabilitas')))

/** Keeps the value while it is still on the list, picks it when there is only one. */
export const pick = (list, value) => (list.some((x) => x.id === value) ? value : list.length === 1 ? list[0].id : '')
