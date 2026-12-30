import assert from 'node:assert/strict'
import { test } from 'node:test'
import { divisionCode } from '../../src/lib/division-code.js'
import { periodKind, periodName } from '../../src/lib/period.js'
import { monthlySection } from '../../src/lib/report.js'
import { niceTicks } from '../../src/lib/ticks.js'

test('division code comes from the name and is always free', () => {
  assert.equal(divisionCode('Humas', []), 'HUM')
  assert.equal(divisionCode('Divisi Kepemudaan', []), 'KEP')
  assert.equal(divisionCode('Umum', ['UMU']), 'UMM')
  assert.equal(divisionCode('IT', ['IT']), 'IT2')
  assert.equal(divisionCode('Ékonomi Ümat', []), 'EKO')
  assert.equal(divisionCode('123', []), 'DIV')
  assert.equal(divisionCode('  ', []), '')
  const taken = []
  for (let i = 0; i < 40; i++) taken.push(divisionCode('Humas', taken))
  assert.equal(new Set(taken).size, 40)
})

test('period kind and name', () => {
  assert.equal(periodKind({ from: '2026-01-01', to: '2026-12-31' }), 'year')
  assert.equal(periodKind({ from: '2028-02-01', to: '2028-02-29' }), 'month')
  assert.equal(periodKind({ from: '2026-02-01', to: '2026-02-27' }), 'custom')
  assert.equal(periodName({ from: '2026-04-01', to: '2026-04-30' }), 'April 2026')
  assert.equal(periodName({ from: '2026-01-01', to: '2026-12-31' }), '2026')
})

test('monthly section leaves out empty months and adds up in cents', () => {
  const s = monthlySection([
    { bulan: '2026-01-01', masuk: 0.1, keluar: 0.3, saldo: 0 },
    { bulan: '2026-02-01', masuk: 0, keluar: 0, saldo: 0 },
    { bulan: '2026-03-01', masuk: 0.2, keluar: 0, saldo: 0 },
  ])
  assert.deepEqual(s.rows.map((r) => r.cells), [['Januari 2026', 0.1, 0.3, -0.2], ['Maret 2026', 0.2, 0, 0.2]])
  assert.deepEqual(s.total, ['Total', 0.3, 0.3, 0])
})

test('ticks are round and enclose the values', () => {
  for (const [min, max] of [[0, 0], [0, 87_280_000], [-3_500_000, 12_000_000], [0, 7], [-20, 0]]) {
    const ticks = niceTicks(min, max)
    assert.ok(ticks[0] <= min && ticks.at(-1) >= max && ticks.includes(0), `${ticks}`)
    assert.ok(ticks.length >= 2 && ticks.length <= 7, `${ticks}`)
  }
})
