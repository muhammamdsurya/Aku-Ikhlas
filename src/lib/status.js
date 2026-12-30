import { Banknote, CircleQuestionMark, HandCoins, Package, WalletMinimal } from 'lucide-react'

/** value: [badge tone, text] (UI-6) */
export const RECEIPT_STATUS = {
  draf: ['muted', 'Draf'],
  menunggu_verifikasi: ['wait', 'Menunggu verifikasi'],
  terverifikasi: ['good', 'Terverifikasi'],
  dibatalkan: ['bad', 'Dibatalkan'],
}
export const receiptStatus = ({ status, alasan_batal }) => (status === 'draf' && alasan_batal ? ['bad', 'Dikembalikan'] : RECEIPT_STATUS[status])

/** FR-3.1 */
export const RECEIPT_KIND = {
  uang: ['Uang', Banknote],
  kotak_infaq: ['Kotak infaq', HandCoins],
  barang: ['Barang', Package],
  belum_teridentifikasi: ['Belum dikenal', CircleQuestionMark],
  saldo_awal: ['Saldo awal', WalletMinimal],
}
export const PAYMENT = { tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS' }

/** Short title of a receipt row. */
export const receiptTitle = (r) => r.kategori?.nama ?? RECEIPT_KIND[r.jenis][0]
/** FR-3.3 */
export const donorName = (r) => r.nama_donatur ?? 'Hamba Allah'
export const hasDonor = (r) => ['uang', 'barang'].includes(r.jenis)
