import { Banknote, CircleQuestionMark, Coins, HandCoins, Landmark, Package, ReceiptText, RotateCcw, WalletMinimal } from 'lucide-react'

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

/** 6.4 */
export const REQUEST_STATUS = {
  draf: ['muted', 'Draf'],
  menunggu_kepala: ['wait', 'Menunggu Kepala'],
  menunggu_bendahara: ['wait', 'Menunggu Bendahara'],
  menunggu_ketua: ['wait', 'Menunggu Ketua'],
  disetujui: ['good', 'Siap dicairkan'],
  dicairkan: ['wait', 'Menunggu LPJ'],
  lpj_diajukan: ['wait', 'LPJ diperiksa'],
  selesai: ['good', 'Selesai'],
  dikembalikan: ['bad', 'Dikembalikan'],
  ditolak: ['bad', 'Ditolak'],
  dibatalkan: ['bad', 'Dibatalkan'],
}
/** FR-4.8. `date` is today. */
export const requestStatus = ({ status, tenggat_lpj }, date) =>
  status === 'dicairkan' && tenggat_lpj < date ? ['bad', 'LPJ terlambat'] : REQUEST_STATUS[status]

export const REQUEST_KIND = {
  langsung: ['Bayar langsung', ReceiptText],
  uang_muka: ['Uang muka', WalletMinimal],
  penggantian: ['Ganti uang', RotateCcw],
}
export const STAGE = { kepala: 'Kepala', bendahara: 'Bendahara', ketua: 'Ketua' }
export const DECISION = { setuju: 'Setuju', kembalikan: 'Dikembalikan', tolak: 'Ditolak' }

export const ALLOCATION_STATUS = { menunggu_ketua: ['wait', 'Menunggu Ketua'], disetujui: ['good', 'Disetujui'], ditolak: ['bad', 'Ditolak'] }
export const ACCOUNT_KIND = { bank: ['Bank', Landmark], kas_tunai: ['Kas tunai', Banknote], kas_kecil: ['Kas kecil', Coins] }
export const LEDGER_SOURCE = {
  penerimaan: 'Uang masuk', pengajuan: 'Pencairan', lpj: 'LPJ', pemindahan_kas: 'Pindah kas', alokasi_dana: 'Alokasi dana', hitung_kas: 'Hitung kas', jurnal: 'Jurnal penyesuaian',
}
export const BANK_LINE_STATUS = { belum: ['wait', 'Belum cocok'], cocok: ['good', 'Cocok'], diabaikan: ['muted', 'Diabaikan'] }

/** FR-7.3 */
export const AUDIT_ACTION = {
  tambah: ['good', 'Tambah'],
  ubah: ['wait', 'Ubah'],
  hapus: ['bad', 'Hapus'],
  masuk: ['good', 'Masuk'],
  masuk_gagal: ['bad', 'Gagal masuk'],
  otp_gagal: ['bad', 'OTP salah'],
  ekspor: ['muted', 'Ekspor'],
  cadangan: ['muted', 'Cadangan'],
}
export const AUDIT_TABLE = {
  penerimaan: 'Uang masuk',
  hitung_kotak_infaq: 'Hitung kotak infaq',
  pengajuan: 'Pengajuan',
  rincian_pengajuan: 'Rincian pengajuan',
  persetujuan: 'Persetujuan',
  lpj: 'LPJ',
  rincian_lpj: 'Rincian LPJ',
  pemindahan_kas: 'Pindah kas',
  alokasi_dana: 'Alokasi dana',
  hitung_kas: 'Hitung kas',
  mutasi_bank_impor: 'Mutasi bank',
  rekonsiliasi: 'Rekonsiliasi',
  rekening: 'Rekening',
  program: 'Program',
  jenis_dana: 'Jenis dana',
  kategori: 'Kategori',
  akun: 'Akun',
  jurnal: 'Jurnal',
  jurnal_rincian: 'Rincian jurnal',
  buku_tahunan: 'Tutup buku',
  penerima_pembayaran: 'Penerima pembayaran',
  pengaturan: 'Pengaturan',
  divisi: 'Divisi',
  unit: 'Unit',
  pengguna: 'Pengguna',
  penugasan: 'Penugasan',
  kode_otp: 'Kode OTP',
  perangkat_terverifikasi: 'Perangkat',
  sesi_lolos_otp: 'Sesi OTP',
}
