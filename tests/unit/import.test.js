import assert from 'node:assert/strict'
import { test } from 'node:test'
import { maskMoney, parseMoney, formatRupiah } from '../../src/lib/format.js'
import { checkRows } from '../../src/lib/import-master.js'

test('FR-2.3 wrong and duplicate rows are reported with their line', () => {
  const accounts = { 4101: 'a1', 5101: 'a2' }
  const rows = [
    ['nama', 'ARAH', 'Kode akun'],
    ['Infaq Jumat', 'Masuk', 4101],
    [null, null, null],
    ['infaq jumat', 'masuk', '4101'],
    ['Internet', 'samping', '5101'],
    ['Internet', 'keluar', '9999'],
    ['Kotak infaq', 'masuk', '4101'],
  ]
  const result = checkRows('kategori', rows, { taken: ['masuk kotak infaq'], accounts })
  assert.deepEqual(result.map((r) => [r.line, r.error ?? r.value]), [
    [2, { nama: 'Infaq Jumat', arah: 'masuk', id_akun: 'a1' }],
    [4, 'Sudah ada'],
    [5, 'Arah harus masuk atau keluar'],
    [6, 'Kode akun tidak dikenal'],
    [7, 'Sudah ada'],
  ])
  assert.throws(() => checkRows('kategori', [['Salah']], { taken: [], accounts }), /Judul kolom/)
})

test('FR-2.3 account numbers keep every digit', () => {
  const head = ['Nama', 'Jenis', 'Bank', 'Nomor rekening']
  const check = (...row) => checkRows('penerima_pembayaran', [head, row], { taken: [] })[0]
  assert.equal(check('Toko', 'vendor', 'Bank', '0012-3456 78').value.nomor_rekening, '0012345678')
  assert.match(check('Toko', 'vendor', 'Bank', 1234567890123456).error, /teks/)
  assert.match(check('Toko', 'vendor', 'Bank', '12ab').error, /6 sampai 30/)
  assert.equal(check('Fulan', 'perorangan').value.nomor_rekening, null)
})

test('UI-5 UI-9 money format', () => {
  assert.deepEqual(['', '0', '007', '1250000', '1250000,559', 'Rp1.000'].map(maskMoney), ['', '0', '7', '1.250.000', '1.250.000,55', '1.000'])
  assert.deepEqual(['', '1.250.000', '1.234,5'].map(parseMoney), [null, 1250000, 1234.5])
  assert.deepEqual([1250000, -500, 0].map(formatRupiah), ['Rp1.250.000', '-Rp500', 'Rp0'])
})
