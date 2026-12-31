import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { today } from '../../src/lib/format.js'
import { attach, balance, call, createAccount, createProgram, createUser, loadMaster, loadUnits, receive, setup } from './helpers.js'

let id, fund, category, staff, treasurer, chair, bank, cash
const GEBU = 'Infaq rutin (GEBU)'
const read = async (table, match) => (await setup.from(table).select().match(match)).data
const income = (value, account, more) =>
  receive(staff, treasurer, { nilai: value, id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: fund[GEBU], id_kategori: category['masuk/Infaq transfer'], ...more })
const move = (from, to, nilai, tanggal = '2026-06-10') =>
  call(treasurer, 'pindah_kas', { data: { id_rekening_asal: from.id, id_rekening_tujuan: to.id, nilai, tanggal } })

before(async () => {
  ;[id, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  ;[staff, treasurer, chair, bank, cash] = await Promise.all([
    createUser('k-staf', [{ peran: 'staf', id_divisi: id.SOS }]),
    createUser('k-bendahara', [{ peran: 'bendahara' }]),
    createUser('k-ketua', [{ peran: 'ketua' }]),
    createAccount(id.SOS, null, 'bank'),
    createAccount(id.SOS, null, 'kas_tunai'),
  ])
  await income(10_000_000, bank)
})

test('FR-5.1 FR-5.2 transfer inside one owner, running balance', async () => {
  const [from, to] = await Promise.all([createAccount(id.SOS), createAccount(id.SOS)])
  await income(500_000, from)
  await move(from, to, 200_000)
  await move(from, to, 100_000, '2026-06-05')
  const { data } = await staff.db.from('buku_kas').select('nilai, saldo').eq('id_rekening', from.id).order('tanggal').order('dibuat_pada')
  assert.deepEqual(data, [{ nilai: 500_000, saldo: 500_000 }, { nilai: -100_000, saldo: 400_000 }, { nilai: -200_000, saldo: 200_000 }])
  await assert.rejects(move(from, to, 200_001), /Saldo rekening tidak cukup/)
  await assert.rejects(move(from, from, 1), /berbeda/)
  await assert.rejects(move(from, to, 0), /lebih dari/)
  await assert.rejects(move(from, to, 'NaN'), /_angka|cukup/)
  await assert.rejects(move(from, to, 1, '2099-01-01'), /masa depan/)
  await assert.rejects(move(from, await createAccount(id.DKM), 1), /milik divisi/)
  await assert.rejects(call(chair, 'pindah_kas', { data: { id_rekening_asal: from.id, id_rekening_tujuan: to.id, nilai: 1, tanggal: '2026-06-10' } }), /berwenang/)
  // UG-5: only one of two transfers of the whole balance wins
  const both = await Promise.allSettled([1, 2].map(() => move(from, to, 150_000)))
  assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(await balance('mutasi_kas', { id_rekening: from.id }), 50_000)
})

test('FR-5.6 A-4 AK-5 allocation: ketua decides, each side sees only its own row', async () => {
  const tk = await createAccount(id.PDK, id['PDK/TK'])
  const tkStaff = await createUser('k-staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }])
  const propose = (more) =>
    call(treasurer, 'usulkan_alokasi', { data: { id_rekening_asal: bank.id, id_rekening_tujuan: tk.id, id_jenis_dana: fund[GEBU], nilai: 1_000_000, alasan: 'Bantuan alat dari Sosmas', ...more } })
  await assert.rejects(propose({ alasan: ' ' }), /alasan/)
  await assert.rejects(propose({ id_rekening_tujuan: cash.id }), /harus berbeda/)
  await assert.rejects(propose({ id_program_tujuan: (await createProgram(id.SOS)).id }), /milik divisi/)
  await assert.rejects(call(chair, 'usulkan_alokasi', { data: {} }), /berwenang/)
  const row = await propose()
  await assert.rejects(call(treasurer, 'putuskan_alokasi', { id: row, hasil: 'setuju' }), /berwenang/)
  const twice = await Promise.allSettled([1, 2].map(() => call(chair, 'putuskan_alokasi', { id: row, hasil: 'setuju' })))
  assert.equal(twice.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(await balance('mutasi_kas', { id_sumber: row }), 0)
  assert.equal(await balance('mutasi_dana', { id_sumber: row }), 0)
  assert.equal(await balance('mutasi_dana', { id_sumber: row, id_unit: id['PDK/TK'] }), 1_000_000)

  const { data: seen } = await tkStaff.db.from('mutasi_kas').select('id_rekening, nilai, keterangan').eq('id_sumber', row)
  assert.deepEqual(seen, [{ id_rekening: tk.id, nilai: 1_000_000, keterangan: 'Alokasi dana masuk' }])
  assert.equal((await tkStaff.db.from('alokasi_dana').select('id')).data.length, 0)

  const both = await createUser('k-rangkap', [{ peran: 'ketua' }, { peran: 'bendahara' }])
  const own = await call(both, 'usulkan_alokasi', { data: { id_rekening_asal: bank.id, id_rekening_tujuan: tk.id, id_jenis_dana: fund[GEBU], nilai: 5, alasan: 'x' } })
  await assert.rejects(call(both, 'putuskan_alokasi', { id: own, hasil: 'setuju' }), /usulan sendiri/) // AK-6
  await call(chair, 'putuskan_alokasi', { id: own, hasil: 'tolak' })
  assert.equal((await read('mutasi_kas', { id_sumber: own })).length, 0)
})

test('UG-3 UG-4 allocation between programs of one account, and money that is not there', async () => {
  const [a, b] = await Promise.all([createProgram(id.SOS), createProgram(id.SOS)])
  const event = fund['Infaq per event']
  await income(300_000, bank, { id_jenis_dana: event, id_program: a.id, id_kategori: category['masuk/Infaq kegiatan'] })
  const propose = (nilai, more) =>
    call(treasurer, 'usulkan_alokasi', { data: { id_rekening_asal: bank.id, id_rekening_tujuan: bank.id, id_jenis_dana: event, id_program_asal: a.id, id_program_tujuan: b.id, nilai, alasan: 'x', ...more } })
  await assert.rejects(propose(1, { id_program_tujuan: null }), /Pilih program/)
  const big = await propose(300_001)
  await assert.rejects(call(chair, 'putuskan_alokasi', { id: big, hasil: 'setuju' }), /Dana tidak cukup/)
  const fits = await propose(300_000)
  await call(chair, 'putuskan_alokasi', { id: fits, hasil: 'setuju' })
  assert.deepEqual([await balance('mutasi_dana', { id_program: a.id }), await balance('mutasi_dana', { id_program: b.id })], [0, 300_000])
  assert.equal((await read('mutasi_kas', { id_sumber: fits })).length, 0)
  const poor = await call(treasurer, 'usulkan_alokasi', { data: { id_rekening_asal: (await createAccount(id.DKM)).id, id_rekening_tujuan: bank.id, id_jenis_dana: fund[GEBU], nilai: 1, alasan: 'x' } })
  await assert.rejects(call(chair, 'putuskan_alokasi', { id: poor, hasil: 'setuju' }), /Saldo rekening/)
})

test('FR-5.5 cash count books the difference', async () => {
  const count = (saldo_fisik, more) => call(treasurer, 'simpan_hitung_kas', { data: { id_rekening: cash.id, saldo_fisik, ...more } })
  await income(100_000, cash)
  const same = await count(100_000)
  assert.equal((await read('mutasi_kas', { id_sumber: same })).length, 0)
  await assert.rejects(count(90_000), /Jelaskan/)
  await assert.rejects(count(90_000, { penjelasan: 'Kurang' }), /jenis dana/)
  await assert.rejects(count(90_000, { penjelasan: 'Kurang', id_jenis_dana: fund['Zakat maal'] }), /Dana tidak cukup/)
  await assert.rejects(count(-1, { penjelasan: 'x', id_jenis_dana: fund[GEBU] }), /hitungan/)
  await assert.rejects(count('NaN', { penjelasan: 'x', id_jenis_dana: fund[GEBU] }), /_angka/)
  const less = await count(90_000, { penjelasan: 'Uang kembalian', id_jenis_dana: fund[GEBU] })
  assert.deepEqual([await balance('mutasi_kas', { id_sumber: less }), await balance('mutasi_dana', { id_sumber: less })], [-10_000, -10_000])
  assert.equal(await balance('mutasi_kas', { id_rekening: cash.id }), 90_000)
  await assert.rejects(call(treasurer, 'simpan_hitung_kas', { data: { id_rekening: bank.id, saldo_fisik: 1 } }), /kas tunai/)
})

test('FR-5.4 import twice adds nothing, matching needs exactly one candidate within 3 days', async () => {
  const account = await createAccount(id.SOS, null, 'bank')
  for (const [nilai, tanggal] of [[100, '2026-05-10'], [200, '2026-05-10'], [200, '2026-05-11'], [300, '2026-05-10'], [400, '2026-05-10'], [500, '2026-05-31']]) await income(nilai, account, { tanggal })
  const lines = [
    { tanggal: '2026-05-13', keterangan: 'three days', nilai: 100 },
    { tanggal: '2026-05-11', keterangan: 'two candidates', nilai: 200 },
    { tanggal: '2026-05-14', keterangan: 'four days', nilai: 300 },
    { tanggal: '2026-05-10', keterangan: 'twin', nilai: 400 },
    { tanggal: '2026-05-10', keterangan: 'twin', nilai: 400 },
    { tanggal: '2026-06-01', keterangan: 'next month', nilai: 500 },
  ]
  const load = (baris) => call(treasurer, 'impor_mutasi_bank', { id_rekening: account.id, baris })
  assert.deepEqual(await load(lines), { masuk: 6, dilewati: 0 })
  assert.deepEqual(await load([...lines, { tanggal: '2026-05-20', keterangan: '', nilai: -7 }]), { masuk: 1, dilewati: 6 })
  await assert.rejects(load([{ tanggal: '2099-01-01', nilai: 1 }]), /salah/)
  await assert.rejects(load([{ tanggal: '2026-05-01', nilai: 0 }]), /salah/)
  await assert.rejects(load([]), /baris/)

  const match = (bulan) => call(treasurer, 'cocokkan_mutasi', { id_rekening: account.id, bulan })
  assert.equal(await match('2026-05-01'), 1)
  assert.equal(await match('2026-06-01'), 1, 'pairs across the end of a month')
  const { data: rows } = await staff.db.from('mutasi_bank_impor').select('id, keterangan, status').eq('id_rekening', account.id)
  assert.deepEqual(rows.filter((r) => r.status === 'cocok').map((r) => r.keterangan).sort(), ['next month', 'three days'])

  const by = (note) => rows.find((r) => r.keterangan === note).id
  const books = await read('mutasi_kas', { id_rekening: account.id })
  const book = (nilai) => books.find((m) => m.nilai === nilai).id
  const pair = (line, more) => call(treasurer, 'cocokkan_manual', { id: line, ...more })
  await assert.rejects(pair(by('four days'), { id_mutasi_kas: book(200) }), /nilai yang sama/)
  await pair(by('four days'), { id_mutasi_kas: book(300) })
  await pair(by('two candidates'), { id_mutasi_kas: book(200) })
  await assert.rejects(pair(by('twin'), { id_mutasi_kas: book(100) }), /nilai yang sama/)
  const twins = rows.filter((r) => r.keterangan === 'twin')
  await pair(twins[0].id, { id_mutasi_kas: book(400) })
  await assert.rejects(pair(twins[1].id, { id_mutasi_kas: book(400) }), /sudah dicocokkan/)
  await pair(twins[1].id, { abaikan: true })
  await pair(twins[0].id)
  assert.deepEqual((await read('mutasi_bank_impor', { id: twins[0].id }))[0].status, 'belum')
  await assert.rejects(call(staff, 'cocokkan_manual', { id: twins[0].id }), /berwenang/)
})

test('UT-25 (UG-9) a closed month refuses new transactions until ketua opens it', async () => {
  const account = await createAccount(id.SOS, null, 'bank')
  await income(1_000_000, account, { tanggal: '2026-01-15' })
  await income(50_000, account, { tanggal: '2026-02-02' })
  const save = (saldo_bank, bulan = '2026-01-01') => call(treasurer, 'simpan_rekonsiliasi', { id_rekening: account.id, bulan, saldo_bank })
  const draft = await save(999_999)
  await assert.rejects(call(treasurer, 'sahkan_rekonsiliasi', { id: draft }), /selisih Rp1\b/)
  await assert.rejects(save(1, today()), /belum berakhir/)
  await assert.rejects(save('NaN'), /_angka/)
  assert.equal(await save(1_000_000), draft)

  const { id: waiting } = await call(staff, 'simpan_penerimaan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'uang', tanggal: '2026-01-20', cara_bayar: 'tunai', nilai: 5, id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: fund[GEBU], id_kategori: category['masuk/Infaq transfer'] },
  })
  await call(staff, 'ajukan_penerimaan', { id: waiting })
  await call(treasurer, 'sahkan_rekonsiliasi', { id: draft })
  await assert.rejects(call(treasurer, 'verifikasi_penerimaan', { id: waiting }), /sudah direkonsiliasi/)
  await assert.rejects(move(account, bank, 1, '2026-01-20'), /sudah direkonsiliasi/)
  await assert.rejects(save(2), /sudah disahkan/)
  assert.deepEqual(await call(treasurer, 'impor_mutasi_bank', { id_rekening: account.id, baris: [{ tanggal: '2026-01-31', nilai: 5 }, { tanggal: '2026-02-01', nilai: 5 }] }), { masuk: 1, dilewati: 1 })

  const next = await save(1_050_000, '2026-02-01')
  await call(treasurer, 'sahkan_rekonsiliasi', { id: next })
  const open = (row, alasan = 'Ada yang tertinggal') => call(chair, 'buka_rekonsiliasi', { id: row, alasan })
  await assert.rejects(open(draft), /lebih baru/)
  await assert.rejects(open(next, ''), /alasan/)
  await assert.rejects(call(treasurer, 'buka_rekonsiliasi', { id: next, alasan: 'x' }), /berwenang/)
  await open(next)
  await open(draft)
  await call(treasurer, 'verifikasi_penerimaan', { id: waiting })
  const { data: audit } = await setup.from('jejak_audit').select('nilai_baru').eq('id_baris', draft).order('pada', { ascending: false }).limit(1)
  assert.equal(audit[0].nilai_baru.alasan_buka, 'Ada yang tertinggal')
})

test('UT-17 (UG-1) 200 random events keep money and cash equal for every owner', { timeout: 150_000 }, async () => {
  // Own divisions, so other tests cannot change the figures
  const code = () => `U${Math.random().toString(36).slice(2, 7).toUpperCase()}`
  const make = async (table, row) => (await setup.from(table).insert(row).select().single().throwOnError()).data
  const [a, b] = await Promise.all([1, 2].map(() => make('divisi', { kode: code(), nama: `Acak ${code()}` })))
  const unit = await make('unit', { id_divisi: b.id, nama: `Acak ${code()}`, pembukuan_terpisah: true })
  const input = await createUser('acak', [{ peran: 'staf', id_divisi: a.id }, { peran: 'staf', id_divisi: b.id }])
  const heads = await createUser('acak-kepala', [{ peran: 'kepala', id_divisi: a.id }, { peran: 'kepala', id_divisi: b.id }])
  const owners = await Promise.all(
    [[a.id, null], [b.id, null], [b.id, unit.id]].map(async ([d, u]) => ({
      key: { id_divisi: d, id_unit: u },
      accounts: await Promise.all([createAccount(d, u, 'bank'), createAccount(d, u, 'kas_tunai')]),
      program: await createProgram(d, u),
    })),
  )
  let seed = Number(process.env.SEED ?? Date.now() % 1e6)
  console.log(`UT-17 seed ${seed}`)
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const pick = (list) => list[Math.floor(random() * list.length)]
  const amount = (max) => 1 + Math.floor(random() * max * 100) / 100
  const funds = (o) => pick([{ id_jenis_dana: fund[GEBU] }, { id_jenis_dana: fund['Zakat maal'] }, { id_jenis_dana: fund['Infaq per event'], id_program: o.program.id }])
  const open = { receipts: [], unknown: [], paid: [], advances: [] }
  const take = (list) => {
    if (!list.length) throw new Error('Nothing to take')
    return list.splice(Math.floor(random() * list.length), 1)[0]
  }
  const day = () => `2026-0${1 + Math.floor(random() * 6)}-1${Math.floor(random() * 9)}`

  async function pay(jenis) {
    const o = pick(owners)
    const lines = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({ uraian: 'Uji', id_kategori: category['keluar/Sembako'], jumlah: 1, harga_satuan: amount(300_000) }))
    const { id: row } = await call(input, 'simpan_pengajuan', {
      data: { id_klien: crypto.randomUUID(), jenis, keperluan: 'Uji', tanggal_dibutuhkan: '2026-07-01', tanggal_selesai_kegiatan: jenis === 'uang_muka' ? '2027-07-01' : null, nama_penerima: 'Toko', ...o.key, ...funds(o) },
      rincian: lines,
    })
    await call(input, 'ajukan_pengajuan', { id: row })
    await call(heads, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
    await call(treasurer, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
    await attach(treasurer, 'pencairan', row)
    await call(treasurer, 'cairkan_pengajuan', { id: row, rekening: pick(o.accounts).id, tanggal: '2026-08-01' })
    const total = Math.round(lines.reduce((sum, l) => sum + l.harga_satuan, 0) * 100) / 100
    ;(jenis === 'uang_muka' ? open.advances : open.paid).push({ row, total, o })
  }
  const events = {
    async income() {
      const o = pick(owners)
      open.receipts.push(await receive(input, treasurer, { nilai: amount(2_000_000), tanggal: day(), id_rekening: pick(o.accounts).id, id_kategori: category['masuk/Infaq transfer'], ...o.key, ...funds(o) }))
    },
    async unknown() {
      const o = pick(owners)
      open.unknown.push({ o, row: await receive(input, treasurer, { jenis: 'belum_teridentifikasi', nilai: amount(500_000), tanggal: day(), id_rekening: o.accounts[0].id, ...o.key }) })
    },
    async assign() {
      const { o, row } = take(open.unknown)
      const { id_jenis_dana, id_program = null } = funds(o)
      await call(treasurer, 'tetapkan_penerimaan', { id: row, jenis_dana: id_jenis_dana, kategori: category['masuk/Infaq transfer'], program: id_program })
      open.receipts.push(row)
    },
    cancelReceipt: () => call(treasurer, 'batalkan_penerimaan', { id: random() < 0.3 && open.unknown.length ? take(open.unknown).row : take(open.receipts), alasan: 'Uji' }),
    direct: () => pay('langsung'),
    advance: () => pay('uang_muka'),
    cancelPayout: () => call(treasurer, 'batalkan_pencairan', { id: take(random() < 0.5 ? open.paid : open.advances).row, alasan: 'Uji' }),
    async report() {
      const { row, total, o } = take(open.advances)
      const share = random() < 0.5 ? 0.6 : 1.4
      const lpj = await call(input, 'simpan_lpj', {
        id_pengajuan: row, data: {},
        rincian: [0.5, 0.5].map((part) => ({ tanggal: '2026-08-02', uraian: 'Nota', id_kategori: category['keluar/Sembako'], nilai: Math.max(0.01, Math.round(total * share * part * 100) / 100) })),
      })
      await attach(input, 'lpj', lpj)
      await call(input, 'ajukan_lpj', { id: lpj })
      await call(treasurer, 'putuskan_lpj', { id: lpj, hasil: 'setuju', rekening_kembali: pick(o.accounts).id })
    },
    move: () => { const [x, y] = pick(owners).accounts; return move(...pick([[x, y], [y, x]]), amount(500_000), day()) },
    async allocate() {
      const from = pick(owners), to = pick(owners.filter((o) => o !== from))
      const row = await call(treasurer, 'usulkan_alokasi', { data: { id_rekening_asal: pick(from.accounts).id, id_rekening_tujuan: pick(to.accounts).id, id_jenis_dana: fund[pick([GEBU, 'Zakat maal'])], nilai: amount(300_000), alasan: 'Uji' } })
      await call(chair, 'putuskan_alokasi', { id: row, hasil: 'setuju' })
    },
    async count() {
      const account = pick(owners).accounts[1]
      const now = await balance('mutasi_kas', { id_rekening: account.id })
      await call(treasurer, 'simpan_hitung_kas', { data: { id_rekening: account.id, saldo_fisik: Math.max(0, Math.round((now + (random() - 0.5) * 10_000) * 100) / 100), id_jenis_dana: fund[GEBU], penjelasan: 'Uji' } })
    },
  }
  const weighted = Object.entries({ income: 6, unknown: 2, assign: 1, cancelReceipt: 1, direct: 2, advance: 3, cancelPayout: 1, report: 2, move: 2, allocate: 2, count: 2 }).flatMap(([name, n]) => Array(n).fill(name))

  const cents = (n) => Math.round(n * 100)
  async function check(after) {
    const [cashRows, fundRows, requests, receipts] = await Promise.all(
      [['mutasi_kas', 'id_unit, nilai'], ['mutasi_dana', 'id_unit, nilai'], ['pengajuan', 'id_unit, nilai, jenis, status'], ['penerimaan', 'id_unit, nilai, jenis, status, id_jenis_dana']].map(
        async ([table, columns]) => (await setup.from(table).select(`id_divisi, ${columns}`).in('id_divisi', [a.id, b.id]).limit(1000).throwOnError()).data,
      ),
    )
    for (const { key } of owners) {
      const sum = (rows, keep = () => true) => cents(rows.filter((r) => r.id_divisi === key.id_divisi && r.id_unit === key.id_unit && keep(r)).reduce((n, r) => n + r.nilai, 0))
      const out = sum(requests, (r) => r.jenis === 'uang_muka' && ['dicairkan', 'lpj_diajukan'].includes(r.status))
      const unknown = sum(receipts, (r) => r.jenis === 'belum_teridentifikasi' && r.status === 'terverifikasi' && !r.id_jenis_dana)
      assert.equal(sum(fundRows), sum(cashRows) + out - unknown, `UG-1 broken after ${after}`)
    }
    return cashRows.length + fundRows.length
  }

  const done = {}
  for (let n = 0, tries = 0; n < 200; tries++) {
    assert.ok(tries < 600, 'too many refused events')
    const name = pick(weighted)
    try {
      await events[name]()
    } catch (e) {
      // Refused by a money rule, or nothing left to pick. Refusals must not leave traces either.
      if (!/tidak cukup|terpakai|Nothing to take|tidak bisa dibatalkan/.test(e.message)) throw e
      continue
    }
    done[name] = (done[name] ?? 0) + 1
    if (++n % 20 === 0) await check(`${n} events, last ${name}`)
  }
  assert.ok((await check('200 events')) > 200)
  await setup.from('divisi').update({ aktif: false }).in('id', [a.id, b.id]) // keeps the local app tidy
  assert.equal(Object.keys(done).length, Object.keys(events).length, `events that ran: ${JSON.stringify(done)}`)
})
