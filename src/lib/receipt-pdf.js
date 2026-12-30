import { ownerLabel } from './access'
import { formatDate, formatRupiah } from './format'
import { newPdf, pdfAmount, pdfFile, pdfLines, pdfStamp } from './pdf'
import { PAYMENT, donorName, receiptTitle } from './status'

/** FR-3.7 */
export async function receiptPdf(r) {
  const { doc, width, top } = await newPdf({ title: 'Kwitansi', side: r.nomor_kwitansi, format: 'a5', orientation: 'landscape' })
  let y = pdfAmount(doc, formatRupiah(r.nilai), top, width)
  y = pdfLines(
    doc,
    [
      ['Diterima dari', donorName(r)],
      ['Untuk', [receiptTitle(r), r.program?.nama].filter(Boolean).join(', ')],
      ['Tanggal', formatDate(r.tanggal)],
      ['Cara bayar', PAYMENT[r.cara_bayar] ?? 'Barang'],
      ['Divisi', ownerLabel(r.divisi, r.unit)],
      ['Keterangan', r.keterangan],
      ['Diverifikasi oleh', r.pemeriksa?.nama],
    ],
    y,
    width,
  )
  if (r.status === 'dibatalkan') pdfStamp(doc, 'BATAL')
  return pdfFile(doc, `Kwitansi ${r.nomor_kwitansi.replaceAll('/', '-')}.pdf`)
}
