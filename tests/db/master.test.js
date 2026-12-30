import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { createUser, loadUnits, setup } from './helpers.js'

const unique = (name) => `${name} ${crypto.randomUUID().slice(0, 8)}`
let id, treasurer, chair, headDkm, headSos, staffTk
before(async () => {
  id = await loadUnits()
  ;[treasurer, chair, headDkm, headSos, staffTk] = await Promise.all([
    createUser('m-bendahara', [{ peran: 'bendahara' }]),
    createUser('m-ketua', [{ peran: 'ketua' }]),
    createUser('m-kepala-dkm', [{ peran: 'kepala', id_divisi: id.DKM }]),
    createUser('m-kepala-sos', [{ peran: 'kepala', id_divisi: id.SOS }]),
    createUser('m-staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }]),
  ])
})
const program = (over = {}) => ({ nama: unique('Program'), id_divisi: id.DKM, id_unit: null, mulai: '2026-01-01', selesai: '2026-12-31', ...over })

test('UT-24 (FR-2.2) only ketua changes Batas Ketua, and it is audited', async () => {
  const read = async () => (await staffTk.db.from('pengaturan').select('nilai').eq('kunci', 'batas_ketua').single()).data.nilai
  const old = await read()
  assert.match((await treasurer.db.rpc('ubah_batas_ketua', { nilai: 9_000_000 })).error.message, /tidak berwenang/)
  assert.equal((await treasurer.db.from('pengaturan').update({ nilai: 1 }).eq('kunci', 'batas_ketua')).error?.code, '42501')
  assert.equal(await read(), old)

  assert.match((await chair.db.rpc('ubah_batas_ketua', { nilai: 0 })).error.message, /lebih dari nol/)
  assert.equal((await chair.db.rpc('ubah_batas_ketua', { nilai: 3_500_000 })).error, null)
  assert.equal(await read(), 3_500_000)
  const { data: audit } = await chair.db.from('jejak_audit').select('nilai_lama, nilai_baru').eq('tabel', 'pengaturan').eq('id_pengguna', chair.id)
  assert.deepEqual(audit.map((a) => [a.nilai_lama.nilai, a.nilai_baru.nilai]), [[old, 3_500_000]])
  assert.equal((await chair.db.rpc('ubah_batas_ketua', { nilai: old })).error, null)
})

test('FR-2.1 only bendahara edits master data, used rows cannot be deleted', async () => {
  const { data: account } = await staffTk.db.from('akun').select('id').eq('kode', '4101').single()
  const row = { nama: unique('Kategori'), arah: 'masuk', id_akun: account.id }
  for (const user of [chair, headDkm, staffTk]) {
    assert.equal((await user.db.from('kategori').insert(row)).error?.code, '42501')
    assert.equal((await user.db.from('kategori').update({ aktif: false }).neq('nama', '').select('id')).data?.length, 0)
  }
  const { data: added } = await treasurer.db.from('kategori').insert(row).select('id').single()
  assert.equal((await treasurer.db.from('kategori').update({ arah: 'keluar' }).eq('id', added.id)).error?.code, '42501')
  assert.equal((await treasurer.db.from('akun').delete().eq('id', account.id)).error?.code, '23503')
  assert.equal((await treasurer.db.from('kategori').delete().eq('id', added.id).select('id').single()).error, null)
})

test('AK-7 only bendahara reads a full account number, the audit trail masks it', async () => {
  const number = '990012345678'
  const { data: payee, error } = await treasurer.db
    .from('penerima_pembayaran').insert({ nama: unique('Toko Uji'), jenis: 'vendor', nama_bank: 'Bank Uji', nomor_rekening: number })
    .select('id, empat_digit_akhir').single()
  assert.equal(error, null)
  assert.equal(payee.empat_digit_akhir, '5678')
  for (const user of [treasurer, chair, staffTk]) {
    assert.equal((await user.db.from('penerima_pembayaran').select('nomor_rekening')).error?.code, '42501')
    assert.equal((await user.db.from('penerima_pembayaran').select('empat_digit_akhir').eq('id', payee.id)).data.length, 1)
  }
  assert.equal((await treasurer.db.rpc('nomor_rekening_penuh', { id: payee.id })).data, number)
  for (const user of [chair, staffTk]) {
    assert.match((await user.db.rpc('nomor_rekening_penuh', { id: payee.id })).error.message, /tidak berwenang/)
  }
  const { data: audit } = await chair.db.from('jejak_audit').select('nilai_baru').eq('id_baris', payee.id).single()
  assert.equal(audit.nilai_baru.nomor_rekening, '***')
  assert.ok(!JSON.stringify(audit).includes(number))
})

test('AK-5 UG-2 accounts stay inside their owner', async () => {
  const add = (row) => treasurer.db.from('rekening').insert({ nama: unique('Kas'), jenis: 'kas_tunai', ...row }).select('id').single()
  const tk = await add({ id_divisi: id.PDK, id_unit: id['PDK/TK'] })
  const sd = await add({ id_divisi: id.PDK, id_unit: id['PDK/SD'] })
  assert.match((await add({ id_divisi: id.DKM, id_unit: id['DKM/Ibadah'] })).error.message, /rekening divisinya/)
  assert.equal((await add({ id_divisi: id.DKM, pagu: 100 })).error?.code, '23514')
  const seen = (await staffTk.db.from('rekening').select('id')).data.map((r) => r.id)
  assert.ok(seen.includes(tk.data.id) && !seen.includes(sd.data.id))
  assert.equal((await headSos.db.from('rekening').select('id').eq('id', tk.data.id)).data.length, 0)
  assert.equal((await treasurer.db.from('rekening').update({ id_unit: null }).eq('id', tk.data.id)).error?.code, '42501')
})

test('FR-2.4 kepala manages programs of the own division only', async () => {
  const save = (user, data) => user.db.rpc('simpan_program', { data })
  assert.match((await save(headSos, program())).error.message, /tidak ditemukan/)
  assert.match((await save(staffTk, program())).error.message, /tidak berwenang/)
  assert.match((await save(headDkm, program({ selesai: '2025-01-01' }))).error.message, /tanggal selesai/)
  assert.match((await save(headDkm, program({ id_unit: id['PDK/TK'] }))).error.message, /tidak cocok/)
  const { data: made } = await save(headDkm, program())
  assert.ok(made)
  assert.match((await save(headSos, program({ id: made }))).error.message, /tidak ditemukan/)
  assert.match((await save(headDkm, program({ id: made, id_divisi: id.SOS }))).error.message, /tidak bisa diubah/)
  assert.equal((await save(treasurer, program({ id: made, target: 5_000_000 }))).error, null)
  assert.equal((await headSos.db.from('program').select('id').eq('id', made)).data.length, 0)
  assert.equal((await headDkm.db.from('program').insert(program())).error?.code, '42501')
})

test('FR-2.4 UT-05 the committee sees only its own open program', async () => {
  const [mine, other] = await Promise.all([1, 2].map(async () => (await headDkm.db.rpc('simpan_program', { data: program() })).data))
  const [a, b] = await Promise.all([createUser('panitia-a'), createUser('panitia-b')])
  const setTeam = (user, list, berakhir) => user.db.rpc('atur_panitia', { id_program: mine, daftar_pengguna: list, berakhir })
  const seen = async (user) => (await user.db.from('program').select('id')).data.map((p) => p.id)

  assert.match((await setTeam(headSos, [a.id])).error.message, /tidak ditemukan/)
  assert.match((await setTeam(headDkm, [a.id], '2020-01-01')).error.message, /sudah lewat/)
  assert.equal((await setTeam(headDkm, [a.id, b.id, a.id])).error, null)
  assert.deepEqual(await seen(a), [mine])
  assert.ok(!(await seen(a)).includes(other))
  assert.equal((await headDkm.db.from('penugasan').select('id').eq('id_program', mine)).data.length, 2)
  assert.equal((await headSos.db.from('penugasan').select('id').eq('id_program', mine)).data.length, 0)

  assert.equal((await setTeam(treasurer, [a.id])).error, null)
  assert.deepEqual([await seen(a), await seen(b)], [[mine], []])
  await setup.from('program').update({ status: 'ditutup' }).eq('id', mine)
  assert.deepEqual(await seen(a), [])
  assert.match((await setTeam(headDkm, [])).error.message, /sudah ditutup/)
})
