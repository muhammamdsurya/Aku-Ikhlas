import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { ENTRY_COLUMNS, filterEntries } from '../../src/lib/entries.js'
import { buildBoard, buildReport } from '../../src/lib/report.js'
import { attach, call, createAccount, createProgram, createUser, loadMaster, loadUnits, receive, setup } from './helpers.js'

let id, fund, category, users, kurban, units
const GEBU = 'Infaq rutin (GEBU)'
const period = { from: '2025-03-01', to: '2025-03-31' } // a month no other test uses
const report = (user, more) => call(user, 'laporan_ringkas', { dari: period.from, sampai: period.to, ...more })
const cents = (n) => Math.round(n * 100)

before(async () => {
  ;[id, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  const { data } = await setup.from('unit').select('id, nama, pembukuan_terpisah').eq('id_divisi', id.PDK)
  units = data
  const [treasurer, chair, head, staff, tk, board] = await Promise.all([
    createUser('r-bendahara', [{ peran: 'bendahara' }]),
    createUser('r-ketua', [{ peran: 'ketua' }]),
    createUser('r-kepala', [{ peran: 'kepala', id_divisi: id.PDK }]),
    createUser('r-staf', [{ peran: 'staf', id_divisi: id.PDK }]),
    createUser('r-staf-tk', [{ peran: 'staf', id_divisi: id.PDK, id_unit: id['PDK/TK'] }]),
    createUser('r-pembina', [{ peran: 'pembina' }]),
  ])
  users = { treasurer, chair, head, staff, tk, board }
  const [main, tkAccount, sdAccount, umum] = await Promise.all([createAccount(id.PDK), createAccount(id.PDK, id['PDK/TK']), createAccount(id.PDK, id['PDK/SD']), createAccount(id.UMU)])
  kurban = await createProgram(id.UMU)
  const income = (nilai, id_rekening, more) =>
    receive(staff, treasurer, { nilai, tanggal: '2025-03-05', id_divisi: id.PDK, id_rekening, id_jenis_dana: fund[GEBU], id_kategori: category['masuk/SPP'], ...more })
  await income(1_000_000, main.id)
  await income(500_000, tkAccount.id, { id_unit: id['PDK/TK'] })
  await income(250_000.5, sdAccount.id, { id_unit: id['PDK/SD'], id_kategori: category['masuk/Uang pangkal'] })
  // Titipan (UT-22)
  await receive(await createUser('r-staf-umu', [{ peran: 'sekretaris' }]), treasurer, {
    nilai: 3_000_000, tanggal: '2025-03-06', id_divisi: id.UMU, id_program: kurban.id, id_rekening: umum.id, id_jenis_dana: fund['Dana peserta kurban'], id_kategori: category['masuk/Setoran kurban'],
  })
  // Spending in two categories, and a cancelled receipt
  const { id: row } = await call(staff, 'simpan_pengajuan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'langsung', keperluan: 'Uji', tanggal_dibutuhkan: '2025-03-10', id_divisi: id.PDK, id_unit: id['PDK/TK'], id_jenis_dana: fund[GEBU], nama_penerima: 'Toko' },
    rincian: [['keluar/Konsumsi', 100_000], ['keluar/Transportasi', 40_000]].map(([c, harga_satuan]) => ({ uraian: 'x', id_kategori: category[c], jumlah: 1, harga_satuan })),
  })
  await call(staff, 'ajukan_pengajuan', { id: row })
  await call(head, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await call(treasurer, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await attach(treasurer, 'pencairan', row)
  await call(treasurer, 'cairkan_pengajuan', { id: row, rekening: tkAccount.id, tanggal: '2025-03-12' })
})

test('UT-22 (FR-6.2) kurban deposits are not income', async () => {
  const raw = await report(users.chair, { id_divisi: id.UMU, id_program: kurban.id })
  assert.deepEqual([raw.total.penerimaan, raw.total.titipan_masuk], [0, 3_000_000])
  const model = buildReport(raw)
  assert.equal(model.income, 0)
  assert.deepEqual(model.sections.find((s) => s.id === 'titipan').rows.map((r) => r.cells), [['Setoran kurban', 3_000_000]])
  assert.equal(model.sections.some((s) => s.id === 'masuk'), false)
  assert.deepEqual([buildBoard(raw).closing, buildBoard(raw).held], [0, 3_000_000])
})

test('UT-23 (FR-6.6) units of Pendidikan add up to the division and to the combined report', async () => {
  const whole = await report(users.chair, { id_divisi: id.PDK })
  const parts = await Promise.all(units.map((u) => report(users.chair, { id_divisi: id.PDK, id_unit: u.id })))
  const noUnit = whole.rincian.filter((l) => !l.id_unit)
  for (const [key, group] of [['penerimaan', 'penerimaan'], ['pengeluaran', 'pengeluaran']]) {
    const sum = parts.reduce((n, p) => n + cents(p.total[key]), 0) + noUnit.filter((l) => l.kelompok === group && l.sifat !== 'titipan').reduce((n, l) => n + cents(l.nilai), 0)
    assert.equal(sum, cents(whole.total[key]), key)
  }
  const all = buildReport(await report(users.chair))
  const line = all.sections.find((s) => s.id === 'pemilik').rows.find((r) => r.owner === id.PDK)
  assert.deepEqual(line.cells.slice(1), [whole.total.penerimaan, whole.total.pengeluaran])
  const perUnit = buildReport(whole, { divisionId: id.PDK }).sections.find((s) => s.id === 'pemilik')
  assert.deepEqual(perUnit.total.slice(1), [whole.total.penerimaan, whole.total.pengeluaran])
  assert.ok(perUnit.rows.some((r) => r.cells[0] === 'TK') && perUnit.rows.some((r) => r.cells[0] === 'Tanpa unit'))
})

test('FR-6.8 AK-3 every figure opens exactly the rows it is made of', async () => {
  let checked = 0
  for (const [user, more] of [[users.chair, {}], [users.chair, { divisionId: id.PDK }], [users.head, { divisionId: id.PDK }], [users.tk, { divisionId: id.PDK, unitId: id['PDK/TK'] }], [users.treasurer, { programId: kurban.id }]]) {
    const filter = { ...period, ...more }
    const raw = await report(user, { id_divisi: more.divisionId, id_unit: more.unitId, id_program: more.programId })
    for (const row of buildReport(raw, filter).sections.flatMap((s) => s.rows).filter((r) => r.filter)) {
      const { data, error } = await filterEntries(user.db.from('mutasi_dana').select(ENTRY_COLUMNS), filter, row.filter)
      assert.equal(error, null)
      const sum = data.reduce((n, m) => n + cents(m.nilai), 0)
      const cells = row.cells.map((c) => (typeof c === 'number' ? cents(c) : c))
      if (row.key.startsWith('dana.')) assert.equal(sum, cells[5] - cells[1], row.key)
      else assert.equal(Math.abs(sum), Math.abs(cells[1]), row.key)
      checked++
    }
  }
  assert.ok(checked > 15, `only ${checked} figures`)
})

test('6.1 opening + in - out + other = closing, for every fund and on the board', async () => {
  for (const user of [users.chair, users.head, users.tk, users.board]) {
    const raw = await call(user, 'laporan_ringkas', { dari: '2026-06-01', sampai: '2026-12-31' })
    const model = buildReport(raw)
    for (const { cells: [name, opening, income, expense, other, closing] } of model.sections.find((s) => s.id === 'dana').rows) {
      assert.equal(cents(opening) + cents(income) - cents(expense) + cents(other), cents(closing), name)
    }
    const b = buildBoard(raw)
    assert.equal(cents(b.opening) + cents(b.income) - cents(b.expense) + cents(b.other), cents(b.closing))
    assert.equal(b.incomeRows.reduce((n, r) => n + cents(r[1]), 0), cents(b.income))
    assert.ok(b.incomeRows.length <= 10 && b.expenseRows.length <= 10)
  }
  assert.equal(buildReport(await report(users.board)).canOpen, false) // A-6
})

test('AK-3 the program filter and the system status stay in scope', async () => {
  const committee = await createUser('r-panitia', [{ peran: 'panitia', id_program: kurban.id }])
  const own = await report(committee, { id_program: kurban.id })
  assert.deepEqual([own.total.titipan_masuk, own.kas], [3_000_000, null])
  assert.deepEqual((await report(users.tk, { id_program: kurban.id })).dana, [])
  assert.deepEqual((await report(users.board, { id_program: kurban.id })).dana, [])
  await assert.rejects(call(users.chair, 'status_sistem'), /tidak berwenang/)
  const status = await call(await createUser('r-admin', [{ peran: 'admin' }]), 'status_sistem')
  assert.ok(status.pengguna_aktif > 1 && status.basis_data > 1e6 && status.berkas >= 0)
})

test('arus_bulanan equals laporan_ringkas for every month, scope and role', async () => {
  const day = (month, n) => new Date(Date.UTC(2025, month, n)).toISOString().slice(0, 10)
  const ranges = Array.from({ length: 12 }, (_, i) => ({ dari: day(i, 1), sampai: day(i + 1, 0) }))
  const cases = [
    [users.chair, {}], [users.chair, { id_divisi: id.PDK }], [users.chair, { id_divisi: id.PDK, id_unit: id['PDK/TK'] }],
    [users.treasurer, { id_program: kurban.id }], [users.head, {}], [users.tk, {}], [users.board, {}],
  ]
  for (const [user, scope] of cases) {
    const [months, ...reports] = await Promise.all([call(user, 'arus_bulanan', { tahun: 2025, ...scope }), ...ranges.map((r) => call(user, 'laporan_ringkas', { ...r, ...scope }))])
    assert.deepEqual(months.map((m) => m.bulan), ranges.map((r) => r.dari))
    reports.forEach((raw, i) => {
      const held = raw.dana.reduce((n, f) => n + cents(f.saldo_akhir), 0)
      assert.deepEqual([cents(months[i].masuk), cents(months[i].keluar), cents(months[i].saldo)], [cents(raw.total.penerimaan), cents(raw.total.pengeluaran), held], months[i].bulan)
    })
  }
  const march = (await call(users.tk, 'arus_bulanan', { tahun: 2025 }))[2]
  const tk = (await report(users.chair, { id_divisi: id.PDK, id_unit: id['PDK/TK'] })).total
  assert.deepEqual([cents(march.masuk), cents(march.keluar)], [cents(tk.penerimaan), cents(tk.pengeluaran)]) // TK only
  assert.ok(march.masuk >= 500_000)
})

test('arus_bulanan is closed for admin, other divisions and strange years', async () => {
  const admin = await createUser('r-admin', [{ peran: 'admin' }])
  await assert.rejects(call(admin, 'arus_bulanan', { tahun: 2025 }), /tidak berwenang/)
  await assert.rejects(call(users.chair, 'arus_bulanan', { tahun: 0 }), /Periksa tahunnya/)
  const outside = await call(users.tk, 'arus_bulanan', { tahun: 2025, id_divisi: id.UMU })
  assert.ok(outside.every((m) => !m.masuk && !m.keluar && !m.saldo))
})
