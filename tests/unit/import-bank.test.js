import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bankLines, guessColumns, parseAmount, parseCsv, parseDate } from '../../src/lib/import-bank.js'

const when = { year: 2026, today: '2026-12-30' }

test('FR-5.4 amounts in Indonesian and English notation', () => {
  const cases = {
    '1.250.000,50': 1250000.5, '1,250,000.50': 1250000.5, '1.250.000': 1250000, '1,000': 1000, '10,5': 10.5, '500': 500, 'Rp 75.000': 75000,
    '100,000.00 DB': -100000, '100,000.00 CR': 100000, '(2.500)': -2500, '-7': -7, '7-': -7, "'0": 0,
  }
  for (const [input, value] of Object.entries(cases)) assert.equal(parseAmount(input), value, input)
  for (const bad of ['', null, 'abc', '12abc', '-']) assert.equal(parseAmount(bad), null, String(bad))
  assert.equal(parseAmount(-3.5), -3.5)
})

test('FR-5.4 dates', () => {
  const cases = { '31/12/2025': '2025-12-31', '1-2-26': '2026-02-01', '2026-03-04 10:11': '2026-03-04', '05/06': '2026-06-05', '30 Des 2025': '2025-12-30', '17-Aug-2026': '2026-08-17', "'08/01": '2026-01-08' }
  for (const [input, value] of Object.entries(cases)) assert.equal(parseDate(input, 2026), value, input)
  for (const bad of ['31/02/2026', '2026-13-01', 'Saldo', '', null, '12xyz2026']) assert.equal(parseDate(bad, 2026), null, String(bad))
  assert.equal(parseDate(new Date('2026-05-06T00:00:00Z')), '2026-05-06')
})

test('FR-5.4 one signed column, text above the header, quotes', () => {
  const rows = parseCsv('\uFEFFNo. rekening : 123\r\n\r\nTanggal,Keterangan,Cabang,Jumlah,,Saldo\r\n01/12,"TRSF ""A"", B",0,"1,500,000.00 CR",,9\r\n02/12,BIAYA ADM,0,"15,000.00 DB",,9\r\nSaldo Akhir,,,,,\r\n')
  const map = guessColumns(rows)
  assert.deepEqual(map, { header: 2, date: 0, note: 1, amount: 3, debit: '' })
  assert.deepEqual(bankLines(rows, map, when), [
    { line: 4, tanggal: '2026-12-01', keterangan: 'TRSF "A", B', nilai: 1500000 },
    { line: 5, tanggal: '2026-12-02', keterangan: 'BIAYA ADM', nilai: -15000 },
    { line: 6, error: 'Tanggal tidak dikenal' },
  ])
})

test('FR-5.4 two columns, semicolons, unknown header', () => {
  const rows = parseCsv('Tgl;Uraian;Debet;Kredit\n2026-11-01;Listrik;250.000,00;0,00\n2026-11-02;Infaq;;1.000.000\n2027-01-01;Nanti;;5\n2026-11-03;Kosong;0;0')
  const map = guessColumns(rows)
  assert.deepEqual(map, { header: 0, date: 0, note: 1, amount: 3, debit: 2 })
  assert.deepEqual(bankLines(rows, map, when).map((r) => r.nilai ?? r.error), [-250000, 1000000, 'Tanggal di masa depan', 'Nilai kosong'])
  assert.deepEqual(guessColumns([['a', 'b']]), { header: 0, date: '', note: '', amount: '', debit: '' })
})
