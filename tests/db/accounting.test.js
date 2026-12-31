import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { buildStatements, trialBalance } from '../../src/lib/accounting.js'
import { attach, call, connectUser, createAccount, createUser, loadMaster, loadUnits, receive, setup, sql } from './helpers.js'

let id, fund, category, users, account, tkAccount, akun
const cents = (n) => Math.round(n * 100)
const may = { dari: '2025-05-01', sampai: '2025-05-31' } // a month no other test uses
const labels = { days: ['a', 'b'], names: ['a', 'b'] }
const report = (user, more) => call(user, 'laporan_akuntansi', { ...may, ...more })
const amount = (raw, code, value = (r) => r.awal + r.debit - r.kredit) => cents(raw.baris.filter((r) => r.kode === code).reduce((n, r) => n + value(r), 0))
const move = (raw, code) => amount(raw, code, (r) => r.debit - r.kredit)
const journal = (user, rincian, more) =>
  call(user, 'simpan_jurnal', {
    data: { tanggal: '2025-05-31', keterangan: 'Uji', id_divisi: id.EKO, ...more },
    rincian: rincian.map(([code, debit, kredit]) => ({ id_akun: akun[code], debit, kredit })),
  })

before(async () => {
  ;[id, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  akun = Object.fromEntries((await setup.from('akun').select('id, kode')).data.map((a) => [a.kode, a.id]))
  const [treasurer, chair, head, staff, board, auditor, admin] = await Promise.all([
    createUser('a-bendahara', [{ peran: 'bendahara' }]),
    createUser('a-ketua', [{ peran: 'ketua' }]),
    createUser('a-kepala', [{ peran: 'kepala', id_divisi: id.PDK }]),
    createUser('a-staf', [{ peran: 'staf', id_divisi: id.PDK }]),
    createUser('a-pembina', [{ peran: 'pembina' }]),
    createUser('a-pengawas', [{ peran: 'pengawas' }]),
    createUser('a-admin', [{ peran: 'admin' }]),
  ])
  users = { treasurer, chair, head, staff, board, auditor, admin }
  ;[account, tkAccount] = await Promise.all([createAccount(id.PDK, null, 'bank'), createAccount(id.PDK, id['PDK/TK'])])
  const income = (nilai, more) =>
    receive(staff, treasurer, { nilai, tanggal: '2025-05-02', id_divisi: id.PDK, id_rekening: account.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_kategori: category['masuk/Infaq transfer'], ...more })
  await income(1_000_000.25)
  await income(600_000, { id_jenis_dana: fund['Infaq khusus muhsinin'] }) // restricted
  await income(400_000, { id_unit: id['PDK/TK'], id_rekening: tkAccount.id, id_kategori: category['masuk/SPP'] })
  await income(250_000, { jenis: 'belum_teridentifikasi', id_jenis_dana: null, id_kategori: null })
  await income(300_000, { jenis: 'saldo_awal', tanggal: '2025-05-01', id_kategori: null })

  const pay = async (jenis, more) => {
    const { id: row } = await call(staff, 'simpan_pengajuan', {
      data: { id_klien: crypto.randomUUID(), jenis, keperluan: 'Uji akuntansi', tanggal_dibutuhkan: '2025-05-10', id_divisi: id.PDK, id_jenis_dana: fund['Infaq rutin (GEBU)'], nama_penerima: 'Toko', ...more },
      rincian: [{ uraian: 'x', id_kategori: category['keluar/Konsumsi'], jumlah: 1, harga_satuan: 200_000 }],
    })
    await call(staff, 'ajukan_pengajuan', { id: row })
    await call(head, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
    await call(treasurer, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
    await attach(treasurer, 'pencairan', row)
    await call(treasurer, 'cairkan_pengajuan', { id: row, rekening: account.id, tanggal: '2025-05-12' })
  }
  await pay('langsung')
  await pay('uang_muka', { tanggal_selesai_kegiatan: '2025-05-20' })
})

test('Modul 10: every journal adds up to 0, for all data of all tests', () => {
  assert.equal(sql('select count(*) from (select 1 from public.baris_jurnal group by sumber, id_sumber, id_divisi, id_unit having sum(nilai) <> 0) x'), '0')
  assert.equal(sql('select count(*) from (select 1 from public.baris_jurnal group by id_divisi, id_unit having sum(nilai) <> 0) x'), '0')
})

test('Modul 10: ledger accounts equal the real balances (UG-1)', () => {
  const [cash, bank, advances, unknown, funds] = sql(`select
    (select coalesce(sum(nilai), 0) from public.baris_jurnal where kunci = 'kas') - (select coalesce(sum(m.nilai), 0) from public.mutasi_kas m join public.rekening r on r.id = m.id_rekening where r.jenis <> 'bank'),
    (select coalesce(sum(nilai), 0) from public.baris_jurnal where kunci = 'bank') - (select coalesce(sum(m.nilai), 0) from public.mutasi_kas m join public.rekening r on r.id = m.id_rekening where r.jenis = 'bank'),
    (select coalesce(sum(nilai), 0) from public.baris_jurnal where kunci = 'uang_muka') - (select coalesce(sum(nilai), 0) from public.pengajuan where jenis = 'uang_muka' and status = 'dicairkan'),
    (select coalesce(sum(nilai), 0) from public.baris_jurnal where kunci = 'belum_teridentifikasi') + (select coalesce(sum(nilai), 0) from public.penerimaan where jenis = 'belum_teridentifikasi' and status = 'terverifikasi' and id_jenis_dana is null),
    (select coalesce(sum(nilai), 0) from public.baris_jurnal where sumber <> 'jurnal' and (kelompok in ('aset_neto', 'penghasilan', 'beban') or kunci = 'titipan')) + (select coalesce(sum(nilai), 0) from public.mutasi_dana)`).split('|').map(Number)
  assert.deepEqual([cash, bank, advances, unknown, funds], [0, 0, 0, 0, 0])
})

test('Modul 10: statements balance and equal laporan_ringkas', async () => {
  for (const [user, scope] of [[users.chair, {}], [users.head, { id_divisi: id.PDK }], [users.auditor, { id_divisi: id.PDK, id_unit: id['PDK/TK'] }], [users.board, {}]]) {
    const april = { dari: '2025-04-01', sampai: '2025-04-30' }
    const [raw, earlier, plain] = await Promise.all([report(user, { ...scope, banding_dari: april.dari, banding_sampai: april.sampai }), report(user, { ...scope, ...april }), call(user, 'laporan_ringkas', { ...may, ...scope })])
    const { balanced, statements } = buildStatements([raw.baris, raw.pembanding], labels)
    assert.ok(balanced)
    assert.deepEqual(raw.pembanding, earlier.baris)
    const cell = (s, key) => statements.find((x) => x.id === s).rows.find((r) => r.key === key).cells[1]
    assert.equal(cell('posisi', 'aset.total'), cell('posisi', 'semua'))
    assert.equal(cell('neto', 'ekuitas'), cell('posisi', 'neto.total'))
    assert.equal(cents(cell('arus', 'arus.akhir')), cents(plain.kas.saldo_akhir))
    // Cash count differences and adjusting journals are not in laporan_ringkas
    const journals = scope.id_divisi ? 0 : cents(sql(`select coalesce(sum(nilai), 0) from public.baris_jurnal where sumber = 'jurnal' and kelompok in ('penghasilan', 'beban') and tanggal between '${may.dari}' and '${may.sampai}'`))
    const other = journals + ['4199', '5199'].reduce((n, c) => n + move(raw, c), 0)
    assert.equal(cents(cell('aktivitas', 'surplus')) + other, cents(plain.total.penerimaan) - cents(plain.total.pengeluaran), JSON.stringify(scope))
    assert.equal(trialBalance(raw).reduce((n, r) => n + cents(r.closing), 0), 0)
    assert.ok(trialBalance(raw).length > 1)
  }
})

test('Modul 10: income goes to its account, an advance and unknown money wait on theirs', async () => {
  const raw = await report(users.head, { id_divisi: id.PDK })
  const free = raw.baris.find((r) => r.kode === '4101' && !r.terikat)
  const restricted = raw.baris.find((r) => r.kode === '4101' && r.terikat)
  assert.ok(cents(free.kredit) >= 100_000_025 && restricted.kredit >= 600_000)
  assert.ok(move(raw, '1201') >= 20_000_000 && move(raw, '2101') <= -25_000_000 && move(raw, '5101') >= 20_000_000)
  assert.ok(raw.baris.find((r) => r.kode === '3101' && r.jenis === 'saldo_awal').kredit >= 300_000)
  const tk = await report(users.head, { id_divisi: id.PDK, id_unit: id['PDK/TK'] })
  assert.equal(move(tk, '1101'), -move(tk, '4103'))
})

test('Modul 10: ledger of one account runs to the balance of the report, page by page', async () => {
  const scope = { id_divisi: id.PDK }
  const raw = await report(users.head, scope)
  const pages = []
  for (let halaman = 0; ; halaman++) {
    const rows = await call(users.head, 'jurnal_umum', { ...may, ...scope, id_akun: akun['1102'], halaman })
    pages.push(...rows.slice(0, 25))
    if (rows.length < 26) break
  }
  assert.equal(cents(pages[0].saldo), amount(raw, '1102'))
  assert.equal(pages.reduce((n, r) => n + cents(r.debit) - cents(r.kredit), 0), move(raw, '1102'))
  const entries = await call(users.head, 'jurnal_umum', { ...may, ...scope })
  assert.ok(entries.length > 5 && entries.every((e) => e.keterangan && cents(e.debit) === cents(e.kredit) && e.rincian.length >= 2))
  assert.ok(entries.some((e) => e.nomor?.startsWith('KW/2025/')) && entries.some((e) => e.nomor?.startsWith('BKK/2025/')))
})

test('Modul 10: adjusting journal, refused when wrong, reversed once', async () => {
  const before = await report(users.chair, { id_divisi: id.EKO })
  assert.match(await journal(users.treasurer, [['1401', 12_000_000, 0], ['3101', 0, 12_000_000]]), /^JU\/2025\/\d{5}$/)
  const number = await journal(users.treasurer, [['5106', 100_000.5, 0], ['1402', 0, 100_000.5]])
  const raw = await report(users.chair, { id_divisi: id.EKO })
  assert.equal(amount(raw, '1401') - amount(before, '1401'), 1_200_000_000)
  assert.equal(move(raw, '5106') - move(before, '5106'), 10_000_050)
  assert.ok(buildStatements([raw.baris, before.baris], labels).balanced)
  assert.equal(move(raw, '1101'), move(before, '1101')) // no cash

  const refused = [
    [[['1401', 10, 0], ['3101', 0, 9]], /selisih Rp1/],
    [[['1401', 10, 0]], /minimal dua baris/],
    [[['1401', 10, 10], ['3101', 0, 0]], /minimal dua baris/],
    [[['1401', -10, 0], ['3101', 0, -10]], /minimal dua baris/],
    [[['1101', 10, 0], ['3101', 0, 10]], /Kas tunai hanya berubah lewat transaksi/],
    [[['2102', 10, 0], ['3101', 0, 10]], /hanya berubah lewat transaksi/],
  ]
  for (const [rows, message] of refused) await assert.rejects(journal(users.treasurer, rows), message)
  const good = [['1401', 10, 0], ['3101', 0, 10]]
  await assert.rejects(journal(users.treasurer, good, { tanggal: '2099-01-01' }), /masa depan/)
  await assert.rejects(journal(users.treasurer, good, { id_unit: id['PDK/TK'] }), /pembukuan terpisah/)
  for (const user of [users.chair, users.head, users.staff, users.auditor, users.board, users.admin]) await assert.rejects(journal(user, good), /tidak berwenang/)

  const find = async () => (await call(users.chair, 'jurnal_umum', { dari: '2025-05-01', sampai: '2027-12-31', id_divisi: id.EKO })).find((e) => e.nomor === number)
  const entry = await find()
  assert.equal(entry.bisa_dibalik, true)
  await assert.rejects(call(users.chair, 'balikkan_jurnal', { id: entry.id_sumber, alasan: 'x' }), /tidak berwenang/)
  await assert.rejects(call(users.treasurer, 'balikkan_jurnal', { id: entry.id_sumber, alasan: ' ' }), /alasannya/)
  await call(users.treasurer, 'balikkan_jurnal', { id: entry.id_sumber, alasan: 'Salah' })
  await assert.rejects(call(users.treasurer, 'balikkan_jurnal', { id: entry.id_sumber, alasan: 'Salah' }), /sudah dibalik/)
  assert.equal((await find()).bisa_dibalik, false)
})

test('Modul 10: each role sees its own scope, nobody reads or writes the tables directly', async () => {
  const other = await report(users.head, { id_divisi: id.EKO })
  assert.deepEqual(other.baris, [])
  assert.deepEqual((await report(users.head)).baris, (await report(users.chair, { id_divisi: id.PDK })).baris)
  assert.deepEqual((await report(users.board, { id_divisi: id.PDK })).baris, []) // A-6
  assert.deepEqual([(await report(users.board)).gabungan, (await report(users.board)).baris], [true, (await report(users.chair)).baris])
  for (const user of [users.staff, users.admin]) await assert.rejects(report(user), /tidak berwenang/)
  for (const user of [users.staff, users.admin, users.board]) await assert.rejects(call(user, 'jurnal_umum', may), /tidak berwenang/)
  for (const db of [users.treasurer.db, connectUser()]) {
    for (const table of ['jurnal', 'jurnal_rincian', 'buku_tahunan', 'baris_jurnal']) assert.ok((await db.from(table).select('*').limit(1)).error, table)
  }
  assert.ok((await users.treasurer.db.from('jurnal').insert({ nomor: 'x', tanggal: '2025-05-01', keterangan: 'x', id_divisi: id.PDK })).error)
  for (const table of ['jurnal', 'jurnal_rincian']) assert.ok((await setup.from(table).delete().neq('id', crypto.randomUUID())).error, table)
})

test('Modul 10: a closed year refuses new rows until Ketua opens it', async () => {
  const year = 2003 // before everything else, so no other test is stopped
  const old = { tanggal: `${year}-06-01`, id_divisi: id.PDK, id_rekening: account.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_kategori: category['masuk/Infaq transfer'], jenis: 'uang', cara_bayar: 'tunai', nilai: 1000 }
  await receive(users.staff, users.treasurer, old)
  const { id: waiting } = await call(users.staff, 'simpan_penerimaan', { data: { ...old, id_klien: crypto.randomUUID() } })
  await call(users.staff, 'ajukan_penerimaan', { id: waiting })
  assert.ok((await call(users.treasurer, 'periksa_buku', { tahun: year })).menunggu >= 1)
  await assert.rejects(call(users.treasurer, 'tutup_buku', { tahun: year }), /menunggu verifikasi/)
  const returnAll = async () => {
    const { data } = await setup.from('penerimaan').select('id').eq('status', 'menunggu_verifikasi').lte('tanggal', `${year}-12-31`)
    for (const { id } of data) await call(users.treasurer, 'kembalikan_penerimaan', { id, alasan: 'Uji' })
  }
  await returnAll()
  await assert.rejects(call(users.chair, 'tutup_buku', { tahun: year }), /tidak berwenang/)
  await assert.rejects(call(users.treasurer, 'tutup_buku', { tahun: 2099 }), /belum berakhir/)
  await call(users.treasurer, 'tutup_buku', { tahun: year })
  try {
    await assert.rejects(call(users.treasurer, 'tutup_buku', { tahun: year }), /sudah ditutup/)
    await assert.rejects(receive(users.staff, users.treasurer, old), /Buku tahun 2003 sudah ditutup/)
    await assert.rejects(journal(users.treasurer, [['1401', 10, 0], ['3101', 0, 10]], { tanggal: `${year}-12-31` }), /sudah ditutup/)
    assert.equal((await report(users.chair)).ditutup, `${year}-12-31`)
    const move = await users.treasurer.db.from('kategori').update({ id_akun: akun['4199'] }).eq('id', category['masuk/Infaq transfer']).select('id')
    assert.match(move.error.message, /sudah ditutup/)
    await assert.rejects(call(users.treasurer, 'buka_buku', { tahun: year, alasan: 'x' }), /tidak berwenang/)
    await assert.rejects(call(users.chair, 'buka_buku', { tahun: year, alasan: '' }), /alasannya/)
    await assert.rejects(call(users.chair, 'buka_buku', { tahun: year - 1, alasan: 'x' }), /tahun terakhir/)
  } finally {
    await call(users.chair, 'buka_buku', { tahun: year, alasan: 'Uji' })
    await returnAll()
  }
  await receive(users.staff, users.treasurer, old)
  assert.ok((await setup.from('jejak_audit').select('id').eq('tabel', 'buku_tahunan').limit(1)).data.length)
})

test('Modul 10: accounts in use keep their meaning', async () => {
  const { db } = users.treasurer
  const change = async (table, row, patch) => (await db.from(table).update(patch).eq('id', row).select('id')).error?.message
  assert.match(await change('akun', akun['1101'], { aktif: false }), /jurnal otomatis/)
  assert.match(await change('akun', akun['4101'], { kelompok: 'beban' }), /kelompoknya tetap/)
  assert.equal(await change('akun', akun['1101'], { nama: 'Kas tunai' }), undefined)
  assert.match((await db.from('akun').delete().eq('id', akun['3101']).select('id')).error.message, /jurnal otomatis/)
})
