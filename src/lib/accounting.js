// ISAK 335 statements from laporan_akuntansi. One model for the screen, PDF and Excel. No I/O here.
import { groupBy } from './group.js'

const round = (n) => Math.round(n * 100) / 100
const NET = ['aset_neto', 'penghasilan', 'beban']
const RESTRICTION = [[false, 'Tanpa pembatasan'], [true, 'Dengan pembatasan']]
const end = (r) => r.awal + r.debit - r.kredit // debit positive
const change = (r) => r.kredit - r.debit
const isCash = (r) => r.kunci === 'kas' || r.kunci === 'bank'

/**
 * periods: rows of [this one, the one before]. Statement: { id, title, columns, rows: [{ key, kind, cells: [label, ...amounts] }] }.
 * kind is group, row, total or grand.
 */
export function buildStatements(periods, { days, names }) {
  const sum = (filter, value) => periods.map((p) => round(p.filter(filter).reduce((n, r) => n + value(r), 0)))
  const plus = (...lists) => periods.map((_, i) => round(lists.reduce((n, l) => n + l[i], 0)))
  const row = (key, label, amounts, kind = 'row') => ({ key, kind, cells: [label, ...amounts] })
  const group = (key, label) => ({ key, kind: 'group', cells: [label] })
  const filled = (rows) => rows.filter((r) => r.cells.slice(1).some(Boolean))
  /** One row per account that has an amount */
  const accounts = (id, filter, value) =>
    filled(
      groupBy(periods.flatMap((p) => p.filter(filter)), (r) => r.kode)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, [first]]) => row(`${id}.${code}`, first.nama, sum((r) => r.kode === code && filter(r), value))),
    )
  const inGroup = (name, restricted) => (r) => r.kelompok === name && (restricted === undefined || r.terikat === restricted)
  const net = (restricted) => (r) => NET.includes(r.kelompok) && r.terikat === restricted
  const credit = (r) => -end(r)

  const assets = sum(inGroup('aset'), end)
  const debts = sum(inGroup('liabilitas'), credit)
  const netAssets = RESTRICTION.map(([restricted, label]) => row(`neto.${restricted}`, label, sum(net(restricted), credit)))
  const allNet = plus(...netAssets.map((r) => r.cells.slice(1)))
  const position = [
    group('aset', 'Aset'),
    ...accounts('aset', inGroup('aset'), end),
    row('aset.total', 'Total aset', assets, 'total'),
    group('utang', 'Liabilitas'),
    ...accounts('utang', inGroup('liabilitas'), credit),
    row('utang.total', 'Total liabilitas', debts, 'total'),
    group('neto', 'Aset neto'),
    ...netAssets,
    row('neto.total', 'Total aset neto', allNet, 'total'),
    row('semua', 'Total liabilitas dan aset neto', plus(debts, allNet), 'grand'),
  ]

  const surplus = (restricted) => sum((r) => ['penghasilan', 'beban'].includes(r.kelompok) && r.terikat === restricted, change)
  const activity = [
    ...RESTRICTION.flatMap(([restricted, label]) => {
      const income = accounts(`masuk.${restricted}`, inGroup('penghasilan', restricted), change)
      const cost = accounts(`beban.${restricted}`, inGroup('beban', restricted), (r) => -change(r))
      if (!income.length && !cost.length) return []
      return [
        group(`aktivitas.${restricted}`, label),
        ...income,
        row(`masuk.${restricted}.total`, 'Total penghasilan', sum(inGroup('penghasilan', restricted), change), 'total'),
        ...cost,
        row(`beban.${restricted}.total`, 'Total beban', sum(inGroup('beban', restricted), (r) => -change(r)), 'total'),
        row(`surplus.${restricted}`, 'Surplus (defisit)', surplus(restricted), 'total'),
      ]
    }),
    row('surplus', 'Penghasilan komprehensif', plus(surplus(false), surplus(true)), 'grand'),
  ]

  const EQUITY = [['saldo_awal', 'Saldo awal dicatat'], ['alokasi', 'Alokasi antar divisi'], ['penyesuaian', 'Penyesuaian']]
  const equity = [
    ...RESTRICTION.flatMap(([restricted, label]) => [
      group(`ekuitas.${restricted}`, label),
      row(`ekuitas.${restricted}.awal`, 'Saldo awal', sum(net(restricted), (r) => -r.awal)),
      row(`ekuitas.${restricted}.surplus`, 'Surplus (defisit)', surplus(restricted)),
      ...filled(EQUITY.map(([kind, name]) => row(`ekuitas.${restricted}.${kind}`, name, sum((r) => r.jenis === kind && r.terikat === restricted, change)))),
      row(`ekuitas.${restricted}.akhir`, 'Saldo akhir', sum(net(restricted), credit), 'total'),
    ]),
    row('ekuitas', 'Total aset neto', allNet, 'grand'),
  ]

  const flow = (r) => r.arus
  const daily = (r) => ['penghasilan', 'beban'].includes(r.kelompok) || ['uang_muka', 'belum_teridentifikasi', 'titipan'].includes(r.kunci)
  const activities = [
    ['operasi', 'Operasi', 'Kas bersih dari operasi', daily],
    ['investasi', 'Investasi', 'Kas bersih dari investasi', (r) => r.kelompok === 'aset' && !daily(r)],
    ['pendanaan', 'Pendanaan', 'Kas bersih dari pendanaan', (r) => r.kelompok === 'liabilitas' && !daily(r)],
  ]
  const cash = [
    ...activities.flatMap(([id, label, total, filter]) => {
      const rows = accounts(`arus.${id}`, filter, flow)
      return rows.length ? [group(`arus.${id}`, label), ...rows, row(`arus.${id}.total`, total, sum(filter, flow), 'total')] : []
    }),
    ...filled(EQUITY.map(([kind, name]) => row(`arus.${kind}`, name, sum((r) => r.jenis === kind, flow)))),
    row('arus.semua', 'Kenaikan (penurunan) kas', sum(() => true, flow), 'total'),
    row('arus.awal', 'Kas awal', sum(isCash, (r) => r.awal)),
    row('arus.akhir', 'Kas akhir', plus(sum(isCash, (r) => r.awal), sum(() => true, flow)), 'grand'),
  ]

  return {
    // Never false unless the ledger itself is broken
    balanced: [assets, sum(isCash, end)].join() === [plus(debts, allNet), cash.at(-1).cells.slice(1)].join(),
    statements: [
      { id: 'posisi', title: 'Laporan posisi keuangan', columns: ['Neraca', ...days], rows: position },
      { id: 'aktivitas', title: 'Laporan penghasilan komprehensif', columns: ['Aktivitas', ...names], rows: activity },
      { id: 'neto', title: 'Laporan perubahan aset neto', columns: ['Aset neto', ...names], rows: equity },
      { id: 'arus', title: 'Laporan arus kas', columns: ['Arus kas', ...names], rows: cash },
    ],
  }
}

/** Notes: restricted money per fund. periods: results of laporan_ringkas. */
export function restrictedFunds(periods, days) {
  const rows = groupBy(periods.flatMap((p) => p.dana).filter((f) => f.sifat === 'terikat'), (f) => `${f.id_jenis_dana}.${f.id_program}`)
    .map(([key, [f]]) => ({
      key, kind: 'row',
      cells: [[f.jenis_dana, f.program].filter(Boolean).join(', '), ...periods.map((p) => round(p.dana.filter((x) => `${x.id_jenis_dana}.${x.id_program}` === key).reduce((n, x) => n + x.saldo_akhir, 0)))],
    }))
    .filter((r) => r.cells.slice(1).some(Boolean))
    .sort((a, b) => a.cells[0].localeCompare(b.cells[0]))
  return { id: 'dana', title: 'Dana dengan pembatasan', columns: ['Dana', ...days], rows }
}

/**
 * Trial balance: [{ id, code, name, opening, debit, credit, closing }], debit positive. Adds up to 0.
 * Income and expense start again on 1 January, what was left goes to one line of its own.
 */
export function trialBalance({ baris }) {
  const isResult = (r) => ['penghasilan', 'beban'].includes(r.kelompok)
  const rows = groupBy(baris, (r) => r.id_akun).map(([id, lines]) => {
    const add = (value) => round(lines.reduce((n, r) => n + value(r), 0))
    const [opening, debit, credit] = [add((r) => r.awal - (isResult(r) ? r.lalu : 0)), add((r) => r.debit), add((r) => r.kredit)]
    return { id, code: lines[0].kode, name: lines[0].nama, opening, debit, credit, closing: round(opening + debit - credit) }
  })
  const before = round(baris.filter(isResult).reduce((n, r) => n + r.lalu, 0))
  if (before) rows.push({ id: null, code: '', name: 'Surplus tahun sebelumnya', opening: before, debit: 0, credit: 0, closing: before })
  return rows.filter((r) => r.opening || r.debit || r.credit).sort((a, b) => (a.code || '3999').localeCompare(b.code || '3999'))
}
