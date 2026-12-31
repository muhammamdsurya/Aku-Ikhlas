import { headerRow, saveExcel } from './excel'
import { logExport, shareFile } from './files'
import { formatDateTime, formatRupiah } from './format'
import { newPdf, pdfAmount, pdfFile, pdfFooter, pdfHeading, pdfLines, pdfTable } from './pdf'

const printed = (user) => `Dicetak oleh ${user.nama}, ${formatDateTime(new Date().toISOString())}`
const money = (cells) => cells.map((c, i) => (i ? formatRupiah(c) : c))
const others = (columns) => columns.map((_, i) => i).slice(1)

/**
 * info: [[label, value], ...]. Sections come from the models the screen shows (UT-35). `page` starts a section on a new page,
 * `strong` makes a row bold. notes: [[title, text], ...]. sign: who signs.
 */
export async function shareReportPdf({ name, info, sections, notes = [], sign, user }) {
  const { doc, width, top } = await newPdf({ title: 'Laporan keuangan', format: 'a4' })
  let y = pdfLines(doc, info, top, width)
  for (const s of sections) {
    if (y > 245 || s.page) {
      doc.addPage()
      y = 14
    }
    y = await pdfTable(doc, pdfHeading(doc, s.title, y + 4), { head: s.columns, body: s.rows.map((r) => money(r.cells)), foot: s.total && money(s.total), right: others(s.columns), strong: s.rows.flatMap((r, i) => (r.strong ? [i] : [])) })
  }
  // Notes and signatures stay together on one page
  const texts = notes.map(([title, text]) => [title, doc.setFont('helvetica', 'normal').setFontSize(10).splitTextToSize(text, width - 20)])
  const rest = texts.reduce((height, [, lines]) => height + 11 + lines.length * 5, sign ? 36 : 0)
  if (rest && y + rest > 280) {
    doc.addPage()
    y = 14
  }
  for (const [title, lines] of texts) {
    y = pdfHeading(doc, title, y + 3) + 5
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(31, 41, 55).text(lines, 10, y)
    y += lines.length * 5
  }
  if (sign) {
    const column = (width - 20) / sign.length
    sign.forEach((who, i) => {
      const x = 10 + column * (i + 0.5)
      doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(31, 41, 55).text(who, x, y + 12, { align: 'center' })
      doc.setDrawColor(75, 85, 99).line(x - 24, y + 36, x + 24, y + 36)
    })
  }
  pdfFooter(doc, printed(user))
  await shareFile(pdfFile(doc, `${name}.pdf`))
}

export async function saveReportExcel({ name, info, sections, notes = [], user }) {
  const logo = await (await fetch('/lambang.png')).blob()
  const amount = (value, style) => ({ value, type: Number, format: '#,##0.00', ...style })
  const bold = { fontWeight: 'bold' }
  const line = (cells, style) => cells.map((c, i) => (i ? amount(c, style) : { value: c, wrap: true, ...style }))
  const data = [
    [null, { value: 'Yayasan Al-Ikhlas', ...bold, fontSize: 14 }],
    [null, { value: 'Laporan keuangan' }],
    [null, { value: printed(user) }],
    [],
    ...info.filter(([, value]) => value).map(([label, value]) => [{ value: label }, { value }]),
    ...sections.flatMap((s) => [[], [{ value: s.title, ...bold, fontSize: 12 }], headerRow(s.columns), ...s.rows.map((r) => line(r.cells, r.strong && bold)), ...(s.total ? [line(s.total, { ...bold, backgroundColor: '#CCFBF1' })] : [])]),
    ...(notes.length ? [[], [{ value: 'Catatan', ...bold, fontSize: 12 }]] : []),
    ...notes.map(([title, text]) => [{ value: title }, { value: text }]),
  ]
  await logExport(`${name}.xlsx`)
  await saveExcel(`${name}.xlsx`, [
    {
      sheet: 'Laporan', data, columns: [{ width: 38 }, ...Array(5).fill({ width: 18 })],
      images: [{ content: logo, contentType: 'image/png', width: 56, height: 56, dpi: 96, anchor: { row: 1, column: 1 } }],
    },
  ])
}

/** FR-6.5, one A4 page. */
export async function shareBoardPdf({ name, month, owner, board: b, user }) {
  const { doc, width, top } = await newPdf({ title: 'Laporan keuangan', side: month, format: 'a4' })
  let y = pdfLines(doc, [['Untuk', owner], ['Saldo awal', formatRupiah(b.opening)]], top, width)
  for (const [title, rows, total] of [['Uang masuk', b.incomeRows, b.income], ['Uang keluar', b.expenseRows, b.expense]]) {
    y = await pdfTable(doc, pdfHeading(doc, title, y + 3), { head: ['Kategori', 'Nilai'], body: rows.map(money), foot: ['Total', formatRupiah(total)], right: [1] })
  }
  y = pdfLines(doc, [['Lainnya', b.other && formatRupiah(b.other)], ['Titipan', b.held && formatRupiah(b.held)]], y + 4, width)
  pdfAmount(doc, `Saldo akhir ${formatRupiah(b.closing)}`, y, width)
  pdfFooter(doc, printed(user))
  await shareFile(pdfFile(doc, `${name}.pdf`))
}
