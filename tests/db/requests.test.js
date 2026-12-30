import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { attach, balance, call, createAccount, createProgram, createUser, insertRow, loadMaster, loadUnits, receive, setup } from './helpers.js'

let id, fund, category, staff, head, treasurer, chair, account

const request = (more) => ({
  id_klien: crypto.randomUUID(), jenis: 'langsung', keperluan: 'Uji', tanggal_dibutuhkan: '2026-07-01',
  id_divisi: id.SOS, id_jenis_dana: fund['Infaq rutin (GEBU)'], ...more,
})
const items = (...values) => values.map((v) => ({ uraian: 'Beras', id_kategori: category['keluar/Sembako'], jumlah: 1, harga_satuan: v }))
const save = async (user, value, more) => (await call(user, 'simpan_pengajuan', { data: request(more), rincian: items(value) })).id
const send = async (user, value, more) => {
  const row = await save(user, value, more)
  await call(user, 'ajukan_pengajuan', { id: row })
  return row
}
const decide = (user, row, hasil = 'setuju', catatan) => call(user, 'putuskan_pengajuan', { id: row, hasil, catatan })
const pay = (row, rekening = account.id, tanggal = '2026-07-02') => call(treasurer, 'cairkan_pengajuan', { id: row, rekening, tanggal })
const read = async (row) => (await setup.from('pengajuan').select().eq('id', row).single()).data
const approved = async (value, more) => {
  const row = await send(staff, value, more)
  await decide(head, row)
  assert.equal(await decide(treasurer, row), 'disetujui')
  return row
}
const fill = (box, value, more) =>
  receive(staff, treasurer, { nilai: value, id_divisi: id.SOS, id_rekening: box.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_kategori: category['masuk/Infaq transfer'], ...more })

before(async () => {
  ;[id, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  ;[staff, head, treasurer, chair, account] = await Promise.all([
    createUser('a-staf', [{ peran: 'staf', id_divisi: id.SOS }]),
    createUser('a-kepala', [{ peran: 'kepala', id_divisi: id.SOS }]),
    createUser('a-bendahara', [{ peran: 'bendahara' }]),
    createUser('a-ketua', [{ peran: 'ketua' }]),
    createAccount(id.SOS),
  ])
  await fill(account, 50_000_000)
})

test('UT-10 (6.4) Batas Ketua: 2.000.000 is approved, 2.000.001 needs ketua', async () => {
  const [low, high] = await Promise.all([send(staff, 2_000_000), send(staff, 2_000_001)])
  for (const row of [low, high]) assert.equal(await decide(head, row), 'menunggu_bendahara')
  assert.equal(await decide(treasurer, low), 'disetujui')
  assert.equal(await decide(treasurer, high), 'menunggu_ketua')
  await assert.rejects(pay(high), /belum disetujui/)
  await assert.rejects(decide(treasurer, high), /bukan wewenang/)
  assert.equal(await decide(chair, high), 'disetujui')
  assert.match(await pay(high), /^BKK\/2026\/\d{5}$/)
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: high }), await balance('mutasi_dana', { id_sumber: high })], [-2_000_001, -2_000_001])
  assert.equal((await read(high)).status, 'selesai')
  await assert.rejects(pay(high), /sudah dicairkan/)
})

test('UT-11 (AK-6) a request of kepala skips kepala and always needs ketua', async () => {
  const row = await send(head, 500_000)
  assert.equal((await read(row)).status, 'menunggu_bendahara')
  await assert.rejects(decide(head, row), /pengajuan sendiri/)
  assert.equal(await decide(treasurer, row), 'menunggu_ketua')
  assert.equal(await decide(chair, row), 'disetujui')
})

test('UT-12 (AK-6) bendahara cannot decide the own request, pays after ketua', async () => {
  const row = await send(treasurer, 300_000)
  assert.equal((await read(row)).status, 'menunggu_kepala')
  await assert.rejects(decide(treasurer, row), /pengajuan sendiri/)
  assert.equal(await decide(head, row), 'menunggu_ketua')
  await assert.rejects(decide(treasurer, row), /pengajuan sendiri/)
  assert.equal(await decide(chair, row), 'disetujui')
  await pay(row)

  // Every role at once does not help
  const all = await createUser('a-semua', [{ peran: 'bendahara' }, { peran: 'ketua' }, { peran: 'kepala', id_divisi: id.SOS }])
  const own = await send(all, 100_000)
  assert.equal((await read(own)).status, 'menunggu_ketua')
  await assert.rejects(decide(all, own), /pengajuan sendiri/)
})

test('UT-13 (UG-5) two parallel approvals, restricted money covers one', async () => {
  const box = await createAccount(id.SOS)
  for (let i = 0; i < 3; i++) {
    const program = await createProgram(id.SOS)
    const event = { id_jenis_dana: fund['Infaq per event'], id_program: program.id }
    await fill(box, 1_000_000, { ...event, id_kategori: category['masuk/Infaq kegiatan'] })
    const rows = await Promise.all([send(staff, 800_000, event), send(staff, 800_000, event)])
    await Promise.all(rows.map((r) => decide(head, r)))
    const results = await Promise.allSettled(rows.map((r) => decide(treasurer, r)))
    assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected'])
    assert.match(results.find((r) => r.reason).reason.message, /Dana tidak cukup. Tersedia Rp200.000/)
    assert.equal(await call(staff, 'dana_tersedia', { id_divisi: id.SOS, id_unit: null, id_jenis_dana: event.id_jenis_dana, id_program: program.id }), 200_000)
  }
})

test('UT-18 (UG-2) a request of SD cannot be paid from TK', async () => {
  const school = { id_divisi: id.PDK, id_unit: id['PDK/SD'], id_jenis_dana: fund['Penerimaan sekolah dan pesantren'] }
  const [sdStaff, sdHead, tk] = await Promise.all([
    createUser('a-staf-sd', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/SD'] }]),
    createUser('a-kepala-pdk', [{ peran: 'kepala', id_divisi: id.PDK }]),
    createAccount(id.PDK, id['PDK/TK']),
  ])
  const row = await send(sdStaff, 100_000, school)
  await decide(sdHead, row)
  await decide(treasurer, row)
  await assert.rejects(pay(row, tk.id), /milik divisi atau unit/)
  await assert.rejects(pay(row, account.id), /milik divisi atau unit/)
  await assert.rejects(call(sdStaff, 'dana_tersedia', { ...school, id_unit: id['PDK/TK'], id_program: null }), /tidak ditemukan/) // AK-5
  await assert.rejects(call(sdStaff, 'dana_tersedia', { ...school, id_divisi: id.SOS, id_program: null }), /tidak ditemukan/)
})

test('6.4 scope, notes, return and resend restart the flow', async () => {
  const outsider = await createUser('a-kepala-dkm', [{ peran: 'kepala', id_divisi: id.DKM }])
  const row = await send(staff, 10_000)
  await assert.rejects(decide(outsider, row), /tidak ditemukan/)
  await assert.rejects(decide(staff, row), /tidak berwenang/)
  await assert.rejects(decide(treasurer, row), /bukan wewenang/)
  await assert.rejects(decide(head, row, 'tolak'), /catatan/)
  await assert.rejects(decide(head, row, 'lain', 'x'), /keputusan/)
  await decide(head, row)
  await decide(treasurer, row, 'kembalikan', 'Lengkapi')
  assert.deepEqual([(await read(row)).status, (await read(row)).alasan], ['dikembalikan', 'Lengkapi'])
  await assert.rejects(call(outsider, 'simpan_pengajuan', { data: request({ id: row }), rincian: items(5) }), /tidak ditemukan/)
  await call(staff, 'simpan_pengajuan', { data: request({ id: row }), rincian: items(20_000, 5_000) })
  assert.equal((await read(row)).nilai, 25_000)
  await call(staff, 'ajukan_pengajuan', { id: row })
  assert.equal((await read(row)).status, 'menunggu_kepala')
  assert.equal(await decide(head, row, 'tolak', 'Tidak perlu'), 'ditolak')
  await assert.rejects(call(staff, 'ajukan_pengajuan', { id: row }), /sudah dikirim/)

  const { data: steps } = await staff.db.from('persetujuan').select('tahap, hasil').eq('id_pengajuan', row).order('pada')
  assert.deepEqual(steps.map((s) => `${s.tahap} ${s.hasil}`), ['kepala setuju', 'bendahara kembalikan', 'kepala tolak'])
})

test('FR-4.1 input rules, total comes from the items, UG-10', async () => {
  const bad = (more, list = items(1000)) => call(staff, 'simpan_pengajuan', { data: request(more), rincian: list })
  await assert.rejects(bad({ jenis: 'uang_muka' }), /tanggal selesai/)
  await assert.rejects(bad({ id_divisi: id.DKM }), /tidak bisa mencatat/)
  await assert.rejects(bad({ id_jenis_dana: fund['Infaq per event'] }), /Pilih program/)
  await assert.rejects(bad({}, []), /rincian/)
  await assert.rejects(bad({}, items(-1)), /Lengkapi/)
  await assert.rejects(bad({}, [{ ...items(5)[0], id_kategori: category['masuk/SPP'] }]), /kategori/)
  await assert.rejects(bad({}, items('NaN')), /_angka/)

  const id_klien = crypto.randomUUID()
  const list = [{ ...items(12_500)[0], jumlah: 2.5 }, items(100)[0]]
  const data = { ...request({ id_klien }), nilai: 1, status: 'disetujui', perlu_ketua: false, id_pemohon: head.id }
  const [a, b] = await Promise.all([1, 2].map(() => call(staff, 'simpan_pengajuan', { data, rincian: list })))
  assert.equal(a.id, b.id)
  const row = await read(a.id)
  assert.deepEqual([row.nilai, row.status, row.id_pemohon], [31_350, 'draf', staff.id])
})

test('UG-3 UG-4 FR-4.5 payout checks and proof', async () => {
  const [empty, bank] = await Promise.all([createAccount(id.SOS), createAccount(id.SOS, null, 'bank')])
  await fill(bank, 90_000)
  const row = await approved(80_000)
  await assert.rejects(pay(row, empty.id), /Saldo rekening tidak cukup/)
  await assert.rejects(pay(row, bank.id), /bukti transfer/)
  await assert.rejects(attach(staff, 'pencairan', row), /tidak ditemukan/)
  await attach(treasurer, 'pencairan', row)
  await assert.rejects(pay(row, bank.id, '2099-01-01'), /masa depan/)
  await assert.rejects(call(staff, 'cairkan_pengajuan', { id: row, rekening: bank.id, tanggal: '2026-07-02' }), /tidak berwenang/)
  const twice = await Promise.allSettled([pay(row, bank.id), pay(row, bank.id)])
  assert.equal(twice.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(await balance('mutasi_kas', { id_rekening: bank.id }), 10_000)

  // Two requests, money for one (UG-5 on the account)
  const rows = await Promise.all([approved(8_000), approved(8_000)])
  await Promise.all(rows.map((r) => attach(treasurer, 'pencairan', r)))
  const both = await Promise.allSettled(rows.map((r) => pay(r, bank.id)))
  assert.deepEqual(both.map((r) => r.status).sort(), ['fulfilled', 'rejected'])
})

test('A-3 UG-7 cancel a payout, pay again with a new number', async () => {
  const box = await createAccount(id.SOS)
  await fill(box, 100_000)
  const row = await approved(60_000)
  const first = await pay(row, box.id)
  await assert.rejects(call(staff, 'batalkan_pencairan', { id: row, alasan: 'x' }), /tidak berwenang/)
  await assert.rejects(call(treasurer, 'batalkan_pencairan', { id: row, alasan: '' }), /alasan/)
  await call(treasurer, 'batalkan_pencairan', { id: row, alasan: 'Salah rekening' })
  const back = await read(row)
  assert.deepEqual([back.status, back.nomor_bukti, back.id_rekening_asal], ['disetujui', null, null])
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: row }), await balance('mutasi_dana', { id_sumber: row })], [0, 0])
  assert.notEqual(await pay(row, box.id), first)
  assert.deepEqual([await balance('mutasi_kas', { id_rekening: box.id }), await balance('mutasi_dana', { id_sumber: row })], [40_000, -60_000])
  await call(treasurer, 'batalkan_pencairan', { id: row, alasan: 'Lagi' })
  assert.equal(await balance('mutasi_kas', { id_rekening: box.id }), 100_000)

  await assert.rejects(call(staff, 'batalkan_pengajuan', { id: row }), /tidak bisa dibatalkan/)
  await assert.rejects(call(treasurer, 'batalkan_pengajuan', { id: row }), /alasan/)
  await call(treasurer, 'batalkan_pengajuan', { id: row, alasan: 'Tidak jadi' })
  assert.equal((await read(row)).status, 'dibatalkan')
  const draft = await save(staff, 1000)
  await assert.rejects(call(treasurer, 'batalkan_pengajuan', { id: draft }), /tidak bisa dibatalkan/)
  await call(staff, 'batalkan_pengajuan', { id: draft })
})

test('FR-7.4 AK-3 only people who may act are notified', async () => {
  const other = await createUser('a-kepala-dkm', [{ peran: 'kepala', id_divisi: id.DKM }])
  const row = await send(staff, 5_000)
  const told = async (user) => (await user.db.from('notifikasi').select('judul').like('tautan', `%${row}`).order('dibuat_pada')).data.map((n) => n.judul)
  assert.deepEqual([await told(head), await told(other), await told(staff), await told(treasurer)], [['Menunggu persetujuan'], [], [], []])
  await decide(head, row)
  await decide(treasurer, row)
  await pay(row)
  assert.deepEqual([await told(staff), await told(other), await told(head)], [['Pengajuan disetujui', 'Dana sudah cair'], [], ['Menunggu persetujuan']])
})

test('a closed program takes no new payouts', async () => {
  const program = await createProgram(id.SOS)
  const row = await approved(1_000, { id_program: program.id })
  await insertRow('mutasi_dana', { tanggal: '2026-07-01', id_divisi: id.SOS, id_program: program.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], nilai: -1, sumber: 'pengajuan', id_sumber: row })
  await call(head, 'tutup_program', { id: program.id })
  await assert.rejects(pay(row), /sudah ditutup/)
})
