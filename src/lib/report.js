// One model for the screen, PDF and Excel, so all three show the same figures (UT-35). No I/O here.
import { formatMonth } from './format.js'
import { groupBy } from './group.js'

const add = (rows, key) => Math.round(rows.reduce((sum, r) => sum + r[key], 0) * 100) / 100
const byName = (a, b) => a.cells[0].localeCompare(b.cells[0])
const SPENDING = ['pengajuan', 'lpj']

/** Rows of one group, summed per category. `filter` finds the same ledger rows again (FR-6.8). */
function categories(lines, id, filter) {
  return groupBy(lines, (l) => l.id_kategori)
    .map(([category, rows]) => ({ key: `${id}.${category}`, cells: [rows[0].kategori ?? 'Tanpa kategori', add(rows, 'nilai')], filter: { ...filter, category } }))
    .sort((a, b) => b.cells[1] - a.cells[1])
}

/** Sections: { id, title, columns, rows: [{ key, cells, filter?, owner? }], total? }. The first column is text, the others are money. */
export function buildReport(raw, { divisionId, unitId } = {}) {
  const lines = (group, held) => raw.rincian.filter((l) => l.kelompok === group && (l.sifat === 'titipan') === held)
  const totalOf = (rows, count = 1) => ['Total', ...Array.from({ length: count }, (_, i) => Math.round(rows.reduce((s, r) => s + r.cells[i + 1], 0) * 100) / 100)]
  const incoming = { sources: ['penerimaan'], held: false }
  const spending = { sources: SPENDING, held: false }

  const income = categories(lines('penerimaan', false), 'masuk', incoming)
  const expense = categories(lines('pengeluaran', false), 'keluar', spending)
  const held = [
    ...categories(lines('penerimaan', true), 'titip', { ...incoming, held: true }),
    ...categories(lines('pengeluaran', true), 'titip', { ...spending, held: true }).map((r) => ({ ...r, cells: [r.cells[0], -r.cells[1]] })),
  ]
  const other = [
    ['saldo_awal', 'Saldo awal dicatat', { sources: ['penerimaan'], category: null }],
    ['alokasi', 'Alokasi dana', { sources: ['alokasi_dana'] }],
    ['selisih', 'Selisih hitung kas', { sources: ['hitung_kas'] }],
  ]
    .map(([group, label, filter]) => ({ key: `lain.${group}`, cells: [label, add(raw.rincian.filter((l) => l.kelompok === group), 'nilai')], filter }))
    .filter((r) => r.cells[1])

  // Per division, or per unit of the chosen division (FR-6.6)
  const ownerKey = divisionId ? 'id_unit' : 'id_divisi'
  const moving = raw.rincian.filter((l) => ['penerimaan', 'pengeluaran'].includes(l.kelompok) && l.sifat !== 'titipan')
  const owners = groupBy(moving, (l) => l[ownerKey])
    .map(([id, rows]) => ({
      key: `pemilik.${id}`,
      cells: [
        (divisionId ? rows[0].unit : rows[0].divisi) ?? 'Tanpa unit',
        add(rows.filter((l) => l.kelompok === 'penerimaan'), 'nilai'),
        add(rows.filter((l) => l.kelompok === 'pengeluaran'), 'nilai'),
      ],
      owner: id,
    }))
    .sort(byName)

  const funds = groupBy(raw.dana, (f) => `${f.id_jenis_dana}.${f.id_program}`)
    .map(([key, rows]) => ({
      key: `dana.${key}`,
      cells: [[rows[0].jenis_dana, rows[0].program].filter(Boolean).join(', '), ...['saldo_awal', 'masuk', 'keluar', 'lain', 'saldo_akhir'].map((column) => add(rows, column))],
      filter: { fund: rows[0].id_jenis_dana, program: raw.gabungan ? undefined : rows[0].id_program },
    }))
    .filter((r) => r.cells.slice(1).some(Boolean))
    .sort(byName)

  return {
    income: raw.total.penerimaan,
    expense: raw.total.pengeluaran,
    cash: raw.kas?.saldo_akhir ?? null,
    canOpen: !raw.gabungan, // A-6
    sections: [
      { id: 'masuk', title: 'Uang masuk', columns: ['Kategori', 'Nilai'], rows: income, total: totalOf(income) },
      { id: 'keluar', title: 'Uang keluar', columns: ['Kategori', 'Nilai'], rows: expense, total: totalOf(expense) },
      { id: 'titipan', title: 'Titipan, bukan pendapatan', columns: ['Kategori', 'Nilai'], rows: held, total: totalOf(held) },
      { id: 'lain', title: 'Lainnya', columns: ['Jenis', 'Nilai'], rows: other },
      ...(raw.gabungan || unitId ? [] : [{ id: 'pemilik', title: divisionId ? 'Per unit' : 'Per divisi', columns: [divisionId ? 'Unit' : 'Divisi', 'Masuk', 'Keluar'], rows: owners, total: totalOf(owners, 2) }]),
      { id: 'dana', title: 'Saldo dana', columns: ['Dana', 'Awal', 'Masuk', 'Keluar', 'Lainnya', 'Akhir'], rows: funds, total: totalOf(funds, 5) },
    ].filter((s) => s.rows.length),
  }
}

/** The months of a year with money in or out. months: rows of arus_bulanan. */
export function monthlySection(months) {
  const net = (m) => Math.round((m.masuk - m.keluar) * 100) / 100
  const rows = months.filter((m) => m.masuk || m.keluar).map((m) => ({ key: `bulan.${m.bulan}`, month: m.bulan, cells: [formatMonth(m.bulan), m.masuk, m.keluar, net(m)] }))
  const [masuk, keluar] = [add(months, 'masuk'), add(months, 'keluar')]
  return { id: 'bulan', title: 'Per bulan', columns: ['Bulan', 'Masuk', 'Keluar', 'Selisih'], rows, total: ['Total', masuk, keluar, net({ masuk, keluar })] }
}

const AGES = [[0, 'Belum jatuh tempo'], [7, 'Terlambat 1 sampai 7 hari'], [30, 'Terlambat 8 sampai 30 hari'], [Infinity, 'Terlambat lebih dari 30 hari']]

/** FR-6.4: open advances by days late. rows: [{ nilai, tenggat_lpj }] */
export function advancesByAge(rows, today) {
  const late = (r) => Math.round((new Date(today) - new Date(r.tenggat_lpj)) / 86_400_000)
  const lines = AGES.map(([limit, label], i) => {
    const group = rows.filter((r) => late(r) <= limit && (i === 0 || late(r) > AGES[i - 1][0]))
    return { key: `muka.${i}`, cells: [`${label} (${group.length})`, add(group, 'nilai')], count: group.length }
  }).filter((r) => r.count)
  return { id: 'muka', title: 'Uang muka belum LPJ', columns: ['Umur', 'Nilai'], rows: lines, total: ['Total', add(rows, 'nilai')] }
}

const TOP = 9
/** FR-6.5: one page without donor names. opening + income - expense + other = closing, held money is left out. */
export function buildBoard(raw) {
  const { sections } = buildReport(raw)
  const own = raw.dana.filter((f) => f.sifat !== 'titipan')
  const rows = (id) => {
    const all = sections.find((s) => s.id === id)?.rows.map((r) => r.cells) ?? []
    if (all.length <= TOP + 1) return all
    return [...all.slice(0, TOP), ['Lainnya', Math.round(all.slice(TOP).reduce((s, c) => s + c[1], 0) * 100) / 100]]
  }
  const opening = add(own, 'saldo_awal')
  const closing = add(own, 'saldo_akhir')
  const [income, expense] = [raw.total.penerimaan, raw.total.pengeluaran]
  return {
    opening, closing, income, expense,
    other: Math.round((closing - opening - income + expense) * 100) / 100,
    held: add(raw.dana.filter((f) => f.sifat === 'titipan'), 'saldo_akhir'),
    incomeRows: rows('masuk'), expenseRows: rows('keluar'),
  }
}
