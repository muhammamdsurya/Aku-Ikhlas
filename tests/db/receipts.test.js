import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { attach, balance, call, createAccount, createProgram, createUser, insertRow, loadMaster, loadUnits, receive, setup } from './helpers.js'

let id, fund, category, staff, tk, treasurer, account, program

const receipt = (more) => ({
  id_klien: crypto.randomUUID(), jenis: 'uang', tanggal: '2026-06-01', cara_bayar: 'tunai', nilai: 100000, id_divisi: id.SOS,
  id_rekening: account.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_kategori: category['masuk/Infaq transfer'], ...more,
})
const save = (more, user = staff) => call(user, 'simpan_penerimaan', { data: receipt(more) })
const read = async (rowId) => (await setup.from('penerimaan').select().eq('id', rowId).single()).data
const waiting = async (more, user = staff) => {
  const { id: rowId } = await save(more, user)
  await call(user, 'ajukan_penerimaan', { id: rowId })
  return rowId
}

before(async () => {
  ;[id, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  ;[staff, tk, treasurer, account, program] = await Promise.all([
    createUser('p-staf', [{ peran: 'staf', id_divisi: id.SOS }]),
    createUser('p-staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }]),
    createUser('p-bendahara', [{ peran: 'bendahara' }]),
    createAccount(id.SOS),
    createProgram(id.SOS),
  ])
})

test('UT-14 (UG-6) 20 parallel verifications, 3 fail, receipt numbers have no gap', async () => {
  const closed = await createAccount(id.SOS)
  const last = async () => (await setup.from('nomor_urut').select('terakhir').match({ jenis: 'KW', tahun: 2024 }).maybeSingle()).data?.terakhir ?? 0
  const rows = await Promise.all(Array.from({ length: 20 }, (_, i) => waiting({ tanggal: '2024-05-01', ...(i % 7 === 0 && { id_rekening: closed.id }) })))
  await insertRow('rekonsiliasi', { id_rekening: closed.id, bulan: '2024-05-01', saldo_bank: 0, saldo_catatan: 0, status: 'disahkan' })
  const start = await last()

  const results = await Promise.allSettled(rows.map((r) => call(treasurer, 'verifikasi_penerimaan', { id: r })))
  assert.deepEqual(results.filter((r) => r.status === 'rejected').map((r) => /direkonsiliasi/.test(r.reason.message)), [true, true, true])
  const numbers = results.filter((r) => r.status === 'fulfilled').map((r) => r.value).sort()
  assert.deepEqual(numbers, Array.from({ length: 17 }, (_, i) => `KW/2024/${String(start + i + 1).padStart(5, '0')}`))
  assert.equal(await last(), start + 17)
})

test('UT-19 (UG-10) the same id_klien gives one row', async () => {
  const id_klien = crypto.randomUUID()
  const [a, b] = await Promise.all([save({ id_klien }), save({ id_klien })])
  assert.equal(a.id, b.id)
  assert.equal((await setup.from('penerimaan').select('id').eq('id_klien', id_klien)).data.length, 1)
  await call(staff, 'ajukan_penerimaan', { id: a.id })
  assert.deepEqual(await save({ id_klien, nilai: 5 }), { id: a.id, status: 'menunggu_verifikasi', dugaan_ganda: false })
  assert.equal((await read(a.id)).nilai, 100000)
  await assert.rejects(save({ id_klien }, treasurer), /tidak ditemukan/)
  await assert.rejects(save({ id: a.id, id_klien }), /tidak bisa diubah/)
})

test('UT-21 (UG-8) used restricted money cannot be cancelled', async () => {
  const box = await createAccount(id.SOS)
  const event = { id_jenis_dana: fund['Infaq per event'], id_kategori: category['masuk/Infaq kegiatan'], id_program: program.id, id_rekening: box.id }
  const used = await receive(staff, treasurer, receipt({ ...event, nilai: 500000 }))
  await insertRow('mutasi_dana', {
    tanggal: '2026-06-02', id_divisi: id.SOS, id_program: program.id, id_jenis_dana: event.id_jenis_dana, nilai: -500000, sumber: 'pengajuan', id_sumber: crypto.randomUUID(),
  })
  await assert.rejects(call(treasurer, 'batalkan_penerimaan', { id: used, alasan: 'Salah' }), /sudah terpakai/)

  // The account may not go below zero either
  const free = await receive(staff, treasurer, receipt({ id_rekening: account.id, nilai: 70000 }))
  const total = await balance('mutasi_kas', { id_rekening: account.id })
  await insertRow('mutasi_kas', { tanggal: '2026-06-02', id_rekening: account.id, id_divisi: id.SOS, nilai: -total, sumber: 'pengajuan', id_sumber: crypto.randomUUID() })
  await assert.rejects(call(treasurer, 'batalkan_penerimaan', { id: free, alasan: 'Salah' }), /Saldo rekening tidak cukup/)
  assert.equal((await read(free)).status, 'terverifikasi')
})

test('UG-7 (6.3) verify writes both ledgers, cancel writes the opposite', async () => {
  const box = await createAccount(id.SOS)
  const rowId = await waiting({ id_rekening: box.id })
  await assert.rejects(call(staff, 'verifikasi_penerimaan', { id: rowId }), /tidak berwenang/)
  const twice = await Promise.allSettled([1, 2].map(() => call(treasurer, 'verifikasi_penerimaan', { id: rowId })))
  assert.equal(twice.filter((r) => r.status === 'fulfilled').length, 1)
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: rowId }), await balance('mutasi_dana', { id_sumber: rowId })], [100000, 100000])

  await assert.rejects(call(treasurer, 'batalkan_penerimaan', { id: rowId, alasan: ' ' }), /alasan/)
  await assert.rejects(call(staff, 'batalkan_penerimaan', { id: rowId, alasan: 'Salah' }), /tidak berwenang/)
  await call(treasurer, 'batalkan_penerimaan', { id: rowId, alasan: 'Salah nilai' })
  await assert.rejects(call(treasurer, 'batalkan_penerimaan', { id: rowId, alasan: 'Lagi' }), /terverifikasi/)
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: rowId }), await balance('mutasi_dana', { id_sumber: rowId })], [0, 0])
  const { data } = await setup.from('mutasi_kas').select('nilai').eq('id_sumber', rowId).order('dibuat_pada')
  assert.deepEqual(data.map((m) => m.nilai), [100000, -100000])
  assert.match((await read(rowId)).nomor_kwitansi, /^KW\/2026\/\d{5}$/)
})

test('6.4 return with a reason, only the creator edits, the creator is told', async () => {
  const rowId = await waiting()
  await assert.rejects(call(treasurer, 'kembalikan_penerimaan', { id: rowId, alasan: '' }), /alasan/)
  await call(treasurer, 'kembalikan_penerimaan', { id: rowId, alasan: 'Nilai salah' })
  assert.deepEqual([(await read(rowId)).status, (await read(rowId)).alasan_batal], ['draf', 'Nilai salah'])
  const { data: notes } = await staff.db.from('notifikasi').select('judul, isi, tautan').like('tautan', `%${rowId}`)
  assert.equal(notes.length, 1)
  assert.equal((await treasurer.db.from('notifikasi').select('id').like('tautan', `%${rowId}`)).data.length, 0)
  await assert.rejects(call(treasurer, 'ajukan_penerimaan', { id: rowId }), /tidak ditemukan/)
  await save({ id: rowId, nilai: 90000 })
  await call(staff, 'ajukan_penerimaan', { id: rowId })
  assert.deepEqual([(await read(rowId)).nilai, (await read(rowId)).alasan_batal], [90000, null])
})

test('FR-3.2 infaq box: total from banknotes, two different witnesses', async () => {
  const box = { jenis: 'kotak_infaq', id_kategori: category['masuk/Kotak infaq'], nilai: 1, pecahan: { 100000: 3, 50000: 10, 7: 5, 1000: 'x' } }
  await assert.rejects(save({ ...box, saksi_1: 'Ali', saksi_2: ' ali ' }), /dua saksi/)
  await assert.rejects(save({ ...box, pecahan: { 1000: -5 } }), /lebih dari nol/)
  const { id: rowId } = await save({ ...box, saksi_1: 'Ali' })
  await assert.rejects(call(staff, 'ajukan_penerimaan', { id: rowId }), /dua saksi/)
  await save({ ...box, id: rowId, saksi_1: 'Ali', saksi_2: 'Budi', nama_donatur: 'X' })
  const row = await read(rowId)
  assert.deepEqual([row.nilai, row.cara_bayar, row.nama_donatur], [800000, 'tunai', null])
  const { data } = await setup.from('hitung_kotak_infaq').select('pecahan').eq('id_penerimaan', rowId).single()
  assert.deepEqual(data.pecahan, { 100000: 3, 50000: 10 })
  await call(staff, 'ajukan_penerimaan', { id: rowId })
})

test('FR-3.1 FR-3.4 FR-3.5 UG-2 UG-9 input rules', async () => {
  const other = await createAccount(id.DKM)
  const event = { id_jenis_dana: fund['Infaq per event'] }
  await assert.rejects(save({ id_divisi: id.DKM, id_rekening: other.id }), /tidak bisa mencatat/)
  await assert.rejects(save({ id_rekening: other.id }), /rekening aktif/)
  await assert.rejects(save({ ...event }), /Pilih program/)
  await assert.rejects(save({ nilai: -5 }), /lebih dari nol/)
  await assert.rejects(save({ nilai: 'NaN' }), /_angka/)
  await assert.rejects(save({ tanggal: '2099-01-01' }), /paling lambat hari ini/)
  await assert.rejects(save({ id_kategori: category['keluar/Konsumsi'] }), /kategori/)
  await assert.rejects(save({ id_jenis_dana: fund['Wakaf uang'] }), /jenis dana yang aktif/)
  await assert.rejects(save({ cara_bayar: null }), /cara bayar/)
  const forged = await read((await save({ status: 'terverifikasi', nomor_kwitansi: 'KW/1', dibuat_oleh: treasurer.id })).id)
  assert.deepEqual([forged.status, forged.nomor_kwitansi, forged.dibuat_oleh], ['draf', null, staff.id])

  const [sd, own] = await Promise.all([createAccount(id.PDK, id['PDK/SD']), createAccount(id.PDK, id['PDK/TK'])])
  const school = { id_divisi: id.PDK, id_unit: id['PDK/TK'], id_kategori: category['masuk/SPP'], id_jenis_dana: fund['Penerimaan sekolah dan pesantren'] }
  await assert.rejects(save({ ...school, id_rekening: sd.id }, tk), /rekening aktif/)
  await assert.rejects(save({ ...school, id_unit: id['PDK/SD'], id_rekening: sd.id }, tk), /tidak bisa mencatat/)
  assert.equal((await save({ ...school, id_rekening: own.id }, tk)).dugaan_ganda, false)
  assert.equal((await save({ ...school, id_rekening: own.id }, tk)).dugaan_ganda, true)

  const goods = await read((await save({ jenis: 'barang' })).id)
  assert.deepEqual([goods.id_rekening, goods.cara_bayar], [null, null])
  const { id: transfer } = await save({ cara_bayar: 'transfer' })
  await assert.rejects(call(staff, 'ajukan_penerimaan', { id: transfer }), /bukti/)
  await attach(staff, 'penerimaan', transfer)
  await call(staff, 'ajukan_penerimaan', { id: transfer })
})

test('6.3 goods write no ledger, unidentified money is assigned later, one opening balance', async () => {
  const goods = await receive(staff, treasurer, receipt({ jenis: 'barang' }))
  assert.equal(await balance('mutasi_kas', { id_sumber: goods }), 0)
  assert.match((await read(goods)).nomor_kwitansi, /^KW/)

  const unknown = await receive(staff, treasurer, receipt({ jenis: 'belum_teridentifikasi' }))
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: unknown }), await balance('mutasi_dana', { id_sumber: unknown })], [100000, 0])
  const assign = (more, user = treasurer) =>
    call(user, 'tetapkan_penerimaan', { id: unknown, jenis_dana: fund['Zakat maal'], kategori: category['masuk/Zakat maal'], ...more })
  await assert.rejects(assign({}, staff), /tidak berwenang/)
  await assert.rejects(assign({ jenis_dana: fund['Infaq per event'] }), /Pilih program/)
  await assert.rejects(assign({ program: (await createProgram(id.DKM)).id }), /bukan milik/)
  await assign()
  await assert.rejects(assign(), /tidak bisa ditetapkan/)
  assert.equal(await balance('mutasi_dana', { id_sumber: unknown, id_jenis_dana: fund['Zakat maal'] }), 100000)
  await call(treasurer, 'batalkan_penerimaan', { id: unknown, alasan: 'Uji' })

  const box = await createAccount(id.SOS)
  const opening = { jenis: 'saldo_awal', id_rekening: box.id }
  await receive(staff, treasurer, receipt(opening))
  await assert.rejects(save(opening), /sudah memiliki saldo awal/)
})

test('UT-05 the committee records for its own program only', async () => {
  const committee = await createUser('p-panitia', [{ peran: 'panitia', id_program: program.id }])
  const event = { id_jenis_dana: fund['Infaq per event'], id_kategori: category['masuk/Infaq kegiatan'] }
  await assert.rejects(save({ ...event }, committee), /tidak bisa mencatat/)
  await assert.rejects(save({ ...event, id_program: (await createProgram(id.SOS)).id }, committee), /tidak bisa mencatat/)
  await save({ ...event, id_program: program.id, id_divisi: id.DKM }, committee)

  const names = await call(committee, 'pilihan_rekening', { id_divisi: id.SOS })
  assert.ok(names.some((r) => r.id === account.id) && names.every((r) => Object.keys(r).join() === 'id,nama'))
  assert.deepEqual(await call(committee, 'pilihan_rekening', { id_divisi: id.DKM }), [])
  assert.deepEqual(await call(tk, 'pilihan_rekening', { id_divisi: id.PDK, id_unit: id['PDK/SD'] }), []) // AK-5
  assert.deepEqual(await call(tk, 'pilihan_rekening', { id_divisi: id.SOS, id_unit: id['PDK/TK'] }), [])
})
