// FR-5.4: reads bank statements of any layout. No I/O here, so it is easy to test.
const text = (cell) => String(cell ?? '').trim().replace(/^'/, '')
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des']
const ENGLISH = { may: 4, aug: 7, oct: 9, dec: 11, ags: 7 }

/** Rows of cells. Finds the separator itself. */
export function parseCsv(source) {
  const input = source.replace(/^\uFEFF/, '')
  const outside = input.slice(0, 5000).replace(/"[^"]*"/g, '')
  const separator = [',', ';', '\t'].map((s) => [outside.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1]
  const rows = [[]]
  let cell = ''
  let quoted = false
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (input[i + 1] === '"') cell += input[++i]
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === separator) {
      rows.at(-1).push(cell)
      cell = ''
    } else if (c === '\n') {
      rows.at(-1).push(cell)
      cell = ''
      rows.push([])
    } else if (c !== '\r') cell += c
  }
  rows.at(-1).push(cell)
  return rows
}

/** '1.250.000,50', '1,250,000.50 DB', '(500)' or a number. Null when it is not an amount. */
export function parseAmount(cell) {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null
  let s = text(cell).toUpperCase().replace(/^(RP|IDR)\.?/, '').replace(/\s/g, '')
  const mark = s.match(/(DB|DR|D|CR|C|K)$/)?.[0]
  if (mark) s = s.slice(0, -mark.length)
  const negative = /^\(.*\)$/.test(s) || /^-|-$/.test(s) || mark?.startsWith('D')
  s = s.replace(/^[(+-]+|[)+-]+$/g, '')
  if (!/^\d[\d.,]*$/.test(s)) return null
  const cents = s.match(/[.,](\d{1,2})$/)?.[1] ?? ''
  const whole = s.slice(0, s.length - (cents ? cents.length + 1 : 0)).replace(/[.,]/g, '')
  const value = Number(`${whole}.${cents || 0}`)
  return negative ? -value : value
}

/** To 'YYYY-MM-DD', or null. `year` fills in dates like '31/12'. */
export function parseDate(cell, year) {
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? null : cell.toISOString().slice(0, 10)
  const s = text(cell).toLowerCase()
  let y, m, d
  let parts = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/)
  if (parts) [, y, m, d] = parts.map(Number)
  else if ((parts = s.match(/^(\d{1,2})[-/.\s](\d{1,2})(?:[-/.\s](\d{4}|\d{2}))?(?!\d)/))) [, d, m, y] = parts.map(Number)
  else if ((parts = s.match(/^(\d{1,2})[-/.\s]*([a-z]{3})[a-z]*(?:[-/.\s]*(\d{4}|\d{2}))?(?!\d)/))) {
    const name = parts[2]
    ;[d, m, y] = [Number(parts[1]), (ENGLISH[name] ?? MONTHS.indexOf(name)) + 1, Number(parts[3])]
  } else return null
  y = y || Number(year)
  if (y < 100) y += 2000
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null
}

const TITLES = {
  date: /tanggal|tgl|date/i,
  note: /keterangan|uraian|deskripsi|description|remark|berita/i,
  credit: /kredit|credit|masuk/i,
  debit: /debit|debet|keluar/i,
  amount: /jumlah|nominal|nilai|amount|mutasi/i,
}

/** First guess: { header, date, note, amount, debit }, columns as index or ''. `amount` holds credit when both exist. */
export function guessColumns(rows) {
  const find = (row, title) => row.findIndex((c) => TITLES[title].test(text(c)))
  const at = rows.slice(0, 30).findIndex((row) => find(row, 'date') >= 0 && ['amount', 'credit', 'debit'].some((t) => find(row, t) >= 0))
  const header = Math.max(at, 0)
  const column = (title) => {
    const i = at < 0 ? -1 : find(rows[header], title)
    return i < 0 ? '' : i
  }
  const [credit, debit] = [column('credit'), column('debit')]
  const split = credit !== '' && debit !== '' && credit !== debit
  return { header, date: column('date'), note: column('note'), amount: split ? credit : column('amount'), debit: split ? debit : '' }
}

/** [{ line, tanggal, keterangan, nilai } | { line, error }] */
export function bankLines(rows, map, { year, today }) {
  return rows
    .slice(map.header + 1)
    .map((cells, i) => ({ cells, line: map.header + i + 2 }))
    .filter(({ cells }) => cells.some((c) => text(c)))
    .map(({ cells, line }) => {
      const tanggal = parseDate(cells[map.date], year)
      if (!tanggal) return { line, error: 'Tanggal tidak dikenal' }
      if (tanggal > today) return { line, error: 'Tanggal di masa depan' }
      const amount = parseAmount(cells[map.amount])
      // Two columns: incoming minus outgoing. Some banks already write the outgoing one as negative.
      const nilai = map.debit === '' ? amount : (amount ?? 0) - Math.abs(parseAmount(cells[map.debit]) ?? 0)
      if (!nilai) return { line, error: 'Nilai kosong' }
      return { line, tanggal, keterangan: text(cells[map.note]).replace(/\s+/g, ' '), nilai: Math.round(nilai * 100) / 100 }
    })
}
