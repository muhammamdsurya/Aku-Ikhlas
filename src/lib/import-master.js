// FR-2.3: column layout and row checks for the Excel import. No I/O here, so it is easy to test.
const text = (cell) => String(cell ?? '').trim()
const key = (value) => value.toLowerCase()

export const IMPORTS = {
  kategori: {
    label: 'kategori',
    columns: ['Nama', 'Arah', 'Kode akun'],
    examples: [['Infaq Jumat', 'masuk', '4101'], ['Internet', 'keluar', '5101']],
    unique: (v) => key(`${v.arah} ${v.nama}`),
    parse([nama, arah, kode], { accounts }) {
      const value = { nama: text(nama), arah: key(text(arah)), id_akun: accounts[text(kode)] }
      if (!value.nama) return { error: 'Nama kosong' }
      if (!['masuk', 'keluar'].includes(value.arah)) return { error: 'Arah harus masuk atau keluar' }
      if (!value.id_akun) return { error: 'Kode akun tidak dikenal' }
      return { value }
    },
  },
  penerima_pembayaran: {
    label: 'penerima',
    columns: ['Nama', 'Jenis', 'Bank', 'Nomor rekening'],
    examples: [['Toko Contoh', 'vendor', 'Bank Contoh', '1234567890'], ['Fulan', 'perorangan', '', '']],
    unique: (v) => key(`${v.nama} ${v.nomor_rekening?.slice(-4) ?? ''}`), // only the last 4 digits are readable
    parse([nama, jenis, bank, nomor]) {
      const digits = text(nomor).replace(/[\s.-]/g, '')
      const value = { nama: text(nama), jenis: key(text(jenis)), nama_bank: text(bank) || null, nomor_rekening: digits || null }
      if (!value.nama) return { error: 'Nama kosong' }
      if (!['vendor', 'perorangan'].includes(value.jenis)) return { error: 'Jenis harus vendor atau perorangan' }
      // Excel rounds numbers above 15 digits
      if (typeof nomor === 'number' && digits.length > 15) return { error: 'Ubah kolom nomor rekening menjadi teks' }
      if (digits && !/^\d{6,30}$/.test(digits)) return { error: 'Nomor rekening harus 6 sampai 30 angka' }
      return { value }
    },
  },
}

/** Returns [{ line, cells, value | error }]. Throws when the header does not match the template. */
export function checkRows(kind, [header = [], ...rows], { taken, accounts }) {
  const { columns, parse, unique } = IMPORTS[kind]
  if (columns.some((c, i) => key(text(header[i])) !== key(c))) throw new Error('Judul kolom tidak sesuai templat.')
  const seen = new Set(taken)
  return rows
    .map((cells, i) => ({ line: i + 2, cells: columns.map((_, c) => cells[c]) }))
    .filter(({ cells }) => cells.some((c) => text(c)))
    .map((row) => {
      const result = parse(row.cells, { accounts })
      if (result.value) {
        const id = unique(result.value)
        if (seen.has(id)) return { ...row, error: 'Sudah ada' }
        seen.add(id)
      }
      return { ...row, ...result }
    })
}
