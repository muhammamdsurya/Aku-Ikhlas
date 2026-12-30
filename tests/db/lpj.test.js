import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { attach, balance, call, createAccount, createProgram, createUser, loadMaster, loadUnits, receive, setup } from './helpers.js'

let id, fund, category, staff, head, treasurer, account

const read = async (table, match) => (await setup.from(table).select().match(match)).data
/** Paid advance of `value`. Returns the request id. */
async function advance(value, more) {
  const { id: row } = await call(staff, 'simpan_pengajuan', {
    data: {
      id_klien: crypto.randomUUID(), jenis: 'uang_muka', keperluan: 'Bakti sosial', tanggal_dibutuhkan: '2026-12-01', tanggal_selesai_kegiatan: '2027-12-01',
      id_divisi: id.SOS, id_jenis_dana: fund['Infaq rutin (GEBU)'], ...more,
    },
    rincian: [{ uraian: 'Paket', id_kategori: category['keluar/Sembako'], jumlah: 1, harga_satuan: value }],
  })
  await call(staff, 'ajukan_pengajuan', { id: row })
  await call(head, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await call(treasurer, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await call(treasurer, 'cairkan_pengajuan', { id: row, rekening: account.id, tanggal: '2026-12-02' })
  return row
}
const notes = (...values) => values.map((nilai, i) => ({ tanggal: '2026-12-03', uraian: `Nota ${i + 1}`, id_kategori: category[i % 2 ? 'keluar/Transportasi' : 'keluar/Sembako'], nilai }))
const save = (row, ...values) => call(staff, 'simpan_lpj', { id_pengajuan: row, data: {}, rincian: notes(...values) })
async function send(row, ...values) {
  const lpj = await save(row, ...values)
  await attach(staff, 'lpj', lpj)
  await call(staff, 'ajukan_lpj', { id: lpj })
  return lpj
}
const accept = (lpj, more) => call(treasurer, 'putuskan_lpj', { id: lpj, hasil: 'setuju', ...more })

before(async () => {
  ;[id, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  ;[staff, head, treasurer, account] = await Promise.all([
    createUser('l-staf', [{ peran: 'staf', id_divisi: id.SOS }]),
    createUser('l-kepala', [{ peran: 'kepala', id_divisi: id.SOS }]),
    createUser('l-bendahara', [{ peran: 'bendahara' }]),
    createAccount(id.SOS),
  ])
  await receive(staff, treasurer, { nilai: 20_000_000, id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_kategori: category['masuk/Infaq transfer'] })
})

test('UT-15 (6.3) notes below the advance: the rest comes back, the fund pays the notes', async () => {
  const row = await advance(1_000_000)
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: row }), await balance('mutasi_dana', { id_sumber: row })], [-1_000_000, 0])
  const lpj = await send(row, 400_000, 300_000)
  await assert.rejects(accept(lpj), /Pilih rekening/)
  await assert.rejects(accept(lpj, { rekening_kembali: (await createAccount(id.DKM)).id }), /Pilih rekening/)
  await assert.rejects(call(staff, 'putuskan_lpj', { id: lpj, hasil: 'setuju' }), /tidak berwenang/)
  const twice = await Promise.allSettled([1, 2].map(() => accept(lpj, { rekening_kembali: account.id })))
  assert.equal(twice.filter((r) => r.status === 'fulfilled').length, 1)
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: lpj }), await balance('mutasi_dana', { id_sumber: lpj })], [300_000, -700_000])
  assert.equal((await read('mutasi_dana', { id_sumber: lpj })).length, 2)
  assert.deepEqual([(await read('pengajuan', { id: row }))[0].status, (await read('lpj', { id: lpj }))[0].status], ['selesai', 'diterima'])
  await assert.rejects(call(treasurer, 'batalkan_pencairan', { id: row, alasan: 'x' }), /tidak bisa dibatalkan/)
})

test('UT-16 (6.3) notes above the advance: fund -U and a draft for the rest', async () => {
  const row = await advance(1_000_000)
  const lpj = await send(row, 600_000, 550_000, 100_000)
  await accept(lpj)
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: lpj }), await balance('mutasi_dana', { id_sumber: lpj })], [0, -1_000_000])
  assert.deepEqual((await read('mutasi_dana', { id_sumber: lpj })).map((m) => m.nilai).sort(), [-400_000, -600_000])
  const [extra] = await read('pengajuan', { id_lpj_asal: lpj })
  assert.deepEqual([extra.jenis, extra.status, extra.nilai, extra.id_pemohon], ['penggantian', 'draf', 250_000, staff.id])
  assert.deepEqual((await read('rincian_pengajuan', { id_pengajuan: extra.id })).map((r) => [r.uraian, r.nilai]), [['Nota 2', 150_000], ['Nota 3', 100_000]])

  // The amount cannot be raised afterwards
  const edit = (harga_satuan) =>
    call(staff, 'simpan_pengajuan', { data: { ...extra, keperluan: 'Kurang bayar' }, rincian: [{ uraian: 'Semua', id_kategori: category['keluar/Sembako'], jumlah: 1, harga_satuan }] })
  await assert.rejects(edit(900_000), /mengikuti LPJ/)
  await edit(250_000)
  await call(staff, 'ajukan_pengajuan', { id: extra.id })

  const exact = await advance(500_000)
  const even = await send(exact, 500_000)
  await accept(even)
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: even }), await balance('mutasi_dana', { id_sumber: even })], [0, -500_000])
  assert.equal((await read('pengajuan', { id_lpj_asal: even })).length, 0)
})

test('UT-20 (6.4) a late LPJ blocks new advances only', async () => {
  const slow = await createUser('l-telat', [{ peran: 'staf', id_divisi: id.SOS }])
  const own = staff
  staff = slow
  try {
    await advance(50_000, { tanggal_selesai_kegiatan: '2026-11-01' })
    await assert.rejects(advance(50_000), /LPJ terlambat/)
    const { id: direct } = await call(slow, 'simpan_pengajuan', {
      data: { id_klien: crypto.randomUUID(), jenis: 'langsung', keperluan: 'Listrik', tanggal_dibutuhkan: '2026-12-01', id_divisi: id.SOS, id_jenis_dana: fund['Infaq rutin (GEBU)'] },
      rincian: [{ uraian: 'Token', id_kategori: category['keluar/Listrik dan air'], jumlah: 1, harga_satuan: 1000 }],
    })
    assert.equal(await call(slow, 'ajukan_pengajuan', { id: direct }), 'menunggu_kepala')
  } finally {
    staff = own
  }
  assert.ok(await advance(50_000), 'others are not blocked')
})

test('6.4 FR-4.6 proof is required, return, edit, cancelled payout', async () => {
  const row = await advance(200_000)
  await assert.rejects(call(head, 'simpan_lpj', { id_pengajuan: row, data: {}, rincian: notes(1) }), /tidak ditemukan/)
  await assert.rejects(save(row), /nota/)
  await assert.rejects(save(row, 0), /Lengkapi/)
  await assert.rejects(call(staff, 'simpan_lpj', { id_pengajuan: row, data: {}, rincian: [{ ...notes(5)[0], tanggal: '2099-01-01' }] }), /Lengkapi/)
  await assert.rejects(save(row, 'NaN'), /_angka/)
  const lpj = await save(row, 150_000)
  assert.equal(await save(row, 180_000), lpj)
  await assert.rejects(call(staff, 'ajukan_lpj', { id: lpj }), /foto nota/)
  await assert.rejects(attach(head, 'lpj', lpj), /tidak ditemukan/)
  await attach(staff, 'lpj', lpj)
  await call(staff, 'ajukan_lpj', { id: lpj })
  await assert.rejects(save(row, 1), /sudah cair/)
  await assert.rejects(call(treasurer, 'putuskan_lpj', { id: lpj, hasil: 'kembalikan' }), /alasan/)
  await call(treasurer, 'putuskan_lpj', { id: lpj, hasil: 'kembalikan', catatan: 'Nota buram' })
  assert.deepEqual([(await read('pengajuan', { id: row }))[0].status, (await read('lpj', { id: lpj }))[0].catatan], ['dicairkan', 'Nota buram'])
  const { data: told } = await staff.db.from('notifikasi').select('judul').like('tautan', `%lpj?id=${row}`)
  assert.deepEqual(told.map((n) => n.judul), ['LPJ dikembalikan'])

  await call(staff, 'ajukan_lpj', { id: lpj })
  await call(treasurer, 'batalkan_pencairan', { id: row, alasan: 'Keliru' }) // A-3
  assert.deepEqual([(await read('pengajuan', { id: row }))[0].status, (await read('lpj', { id: lpj }))[0].status], ['disetujui', 'draf'])
  assert.equal(await balance('mutasi_kas', { id_sumber: row }), 0)
  await assert.rejects(accept(lpj, { rekening_kembali: account.id }), /tidak sedang menunggu/)
})

test('UG-3 an open advance keeps restricted money reserved until the LPJ', async () => {
  const program = await createProgram(id.SOS)
  const event = { id_jenis_dana: fund['Infaq per event'], id_program: program.id }
  await receive(staff, treasurer, { nilai: 1_000_000, id_divisi: id.SOS, id_rekening: account.id, id_kategori: category['masuk/Infaq kegiatan'], ...event })
  const left = () => call(staff, 'dana_tersedia', { id_divisi: id.SOS, id_unit: null, ...event })
  const row = await advance(700_000, event)
  assert.equal(await left(), 300_000)
  await accept(await send(row, 500_000), { rekening_kembali: account.id })
  assert.equal(await left(), 500_000)
})
