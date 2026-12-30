import { ownerLabel } from './access'
import { formatDate, formatDateTime, formatRupiah } from './format'
import { newPdf, pdfAmount, pdfFile, pdfLines, pdfTable } from './pdf'
import { STAGE } from './status'

/** FR-4.7: numbered cash voucher with every approver. */
export async function voucherPdf(r) {
  const { doc, width, top } = await newPdf({ title: 'Bukti kas keluar', side: r.nomor_bukti, format: 'a4' })
  let y = pdfAmount(doc, formatRupiah(r.nilai), top, width)
  y = pdfLines(
    doc,
    [
      ['Dibayar ke', r.nama_penerima ?? r.pemohon?.nama],
      ['Keperluan', r.keperluan],
      ['Tanggal', formatDate(r.dicairkan_pada)],
      ['Divisi', [ownerLabel(r.divisi, r.unit), r.program?.nama].filter(Boolean).join(', ')],
      ['Jenis dana', r.jenis_dana?.nama],
      ['Dari rekening', r.rekening?.nama],
      ['Pemohon', r.pemohon?.nama],
    ],
    y,
    width,
  )
  y = await pdfTable(doc, y, {
    head: ['Uraian', 'Kategori', 'Jumlah', 'Harga satuan', 'Nilai'],
    body: r.rincian_pengajuan.map((i) => [i.uraian, i.kategori?.nama, i.jumlah.toLocaleString('id-ID'), formatRupiah(i.harga_satuan), formatRupiah(i.nilai)]),
    foot: ['Total', '', '', '', formatRupiah(r.nilai)],
    right: [2, 3, 4],
  })
  // Approvals of the last round only
  const last = r.persetujuan.findLastIndex((p) => p.hasil !== 'setuju')
  await pdfTable(doc, y, {
    head: ['Disetujui oleh', 'Tahap', 'Waktu'],
    body: r.persetujuan.slice(last + 1).map((p) => [p.oleh?.nama, STAGE[p.tahap], formatDateTime(p.pada)]),
  })
  return pdfFile(doc, `Bukti kas ${r.nomor_bukti.replaceAll('/', '-')}.pdf`)
}
