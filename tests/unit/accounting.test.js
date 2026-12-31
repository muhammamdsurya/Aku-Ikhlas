import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildStatements, trialBalance } from '../../src/lib/accounting.js'
import { previousRange } from '../../src/lib/period.js'

const row = (kode, nama, kelompok, kunci, more) => ({ id_akun: kode, kode, nama, kelompok, kunci, terikat: null, jenis: null, lalu: 0, awal: 0, debit: 0, kredit: 0, arus: 0, ...more })
// Opening 100 (90 of it surplus of last year), income 50 free and 30 restricted, 20 spent, 10 handed out as an advance,
// a bought asset of 5 and depreciation of 1
const now = {
  baris: [
    row('1101', 'Kas tunai', 'aset', 'kas', { awal: 100, debit: 80, kredit: 35 }),
    row('1201', 'Uang muka kegiatan', 'aset', 'uang_muka', { debit: 10, arus: -10 }),
    row('1401', 'Aset tetap', 'aset', null, { debit: 5, arus: -5 }),
    row('1402', 'Akumulasi penyusutan', 'aset', null, { kredit: 1 }),
    row('3101', 'Aset neto tanpa pembatasan', 'aset_neto', 'aset_neto_bebas', { terikat: false, jenis: 'saldo_awal', awal: -10 }),
    row('4101', 'Infaq', 'penghasilan', null, { terikat: false, lalu: -90, awal: -90, kredit: 50, arus: 50 }),
    row('4101', 'Infaq', 'penghasilan', null, { terikat: true, kredit: 30, arus: 30 }),
    row('5101', 'Operasional', 'beban', null, { terikat: false, debit: 20, arus: -20 }),
    row('5106', 'Penyusutan', 'beban', null, { terikat: false, debit: 1 }),
  ],
}
const { balanced, statements } = buildStatements([now.baris, []], { days: ['a', 'b'], names: ['a', 'b'] })
const value = (id, key) => statements.find((s) => s.id === id).rows.find((r) => r.key === key)?.cells[1]

test('position, activity, net assets and cash flow agree', () => {
  assert.equal(balanced, true)
  assert.deepEqual([value('posisi', 'aset.total'), value('posisi', 'utang.total'), value('posisi', 'neto.false'), value('posisi', 'neto.true'), value('posisi', 'semua')], [159, 0, 129, 30, 159])
  assert.deepEqual([value('aktivitas', 'surplus.false'), value('aktivitas', 'surplus.true'), value('aktivitas', 'surplus')], [29, 30, 59])
  assert.deepEqual([value('neto', 'ekuitas.false.awal'), value('neto', 'ekuitas.false.akhir'), value('neto', 'ekuitas')], [100, 129, 159])
  assert.deepEqual([value('arus', 'arus.operasi.total'), value('arus', 'arus.investasi.total'), value('arus', 'arus.akhir')], [50, -5, 145])
})

test('a broken ledger is reported', () => {
  const broken = now.baris.map((r) => (r.kode === '5106' ? { ...r, debit: 2 } : r))
  assert.equal(buildStatements([broken, []], { days: ['a', 'b'], names: ['a', 'b'] }).balanced, false)
})

test('trial balance adds up to 0, income starts again on 1 January', () => {
  const rows = trialBalance(now)
  assert.equal(rows.reduce((n, r) => n + r.closing, 0), 0)
  assert.equal(rows.find((r) => r.code === '4101').closing, -80)
  assert.deepEqual(rows.find((r) => !r.id), { id: null, code: '', name: 'Surplus tahun sebelumnya', opening: -90, debit: 0, credit: 0, closing: -90 })
})

test('the period before', () => {
  assert.deepEqual(previousRange({ from: '2026-01-01', to: '2026-12-31' }), ['2025-01-01', '2025-12-31'])
  assert.deepEqual(previousRange({ from: '2026-01-01', to: '2026-01-31' }), ['2025-12-01', '2025-12-31'])
})
