import { ownerLabel } from '@/lib/access'

export const FUND_KIND = { tidak_terikat: 'Tidak terikat', terikat: 'Terikat', titipan: 'Titipan' }
export const ACCOUNT_KIND = { bank: 'Bank', kas_tunai: 'Kas tunai', kas_kecil: 'Kas kecil' }
const DIRECTION = { masuk: 'Uang masuk', keluar: 'Uang keluar' }
const PAYEE_KIND = { vendor: 'Vendor', perorangan: 'Perorangan' }
const GROUP = { aset: 'Aset', liabilitas: 'Liabilitas', aset_neto: 'Aset neto', penghasilan: 'Penghasilan', beban: 'Beban' }

const NAME = { name: 'nama', label: 'Nama', required: true }
const ACTIVE = { name: 'aktif', label: 'Aktif', type: 'check' }
const pick = (name, label, map, more) => ({ name, label, type: 'select', options: Object.entries(map), required: true, ...more })

/** FR-2.1. `lists` holds the choices: accounts, owners and people. */
export const SECTIONS = {
  kategori: {
    label: 'Kategori',
    select: 'id, nama, arah, aktif, id_akun, akun(kode, nama)',
    order: ['arah', 'nama'],
    badges: (r) => [DIRECTION[r.arah], r.akun.nama],
    fields: (lists) => [
      NAME,
      pick('arah', 'Arah', DIRECTION, { fixed: true }),
      { name: 'id_akun', label: 'Akun', type: 'select', options: lists.accounts, required: true },
      ACTIVE,
    ],
  },
  jenis_dana: {
    label: 'Jenis dana',
    select: 'id, nama, sifat, wajib_program, aktif',
    order: ['nama'],
    badges: (r) => [FUND_KIND[r.sifat], r.wajib_program && 'Wajib program'],
    fields: () => [
      NAME,
      pick('sifat', 'Sifat', FUND_KIND, { fixed: true }),
      { name: 'wajib_program', label: 'Wajib pilih program', type: 'check', initial: false },
      ACTIVE,
    ],
  },
  rekening: {
    label: 'Rekening',
    select: 'id, nama, jenis, nama_bank, nomor, id_divisi, id_unit, pagu, penanggung_jawab, aktif, divisi(nama), unit(nama)',
    order: ['nama'],
    badges: (r) => [ACCOUNT_KIND[r.jenis], ownerLabel(r.divisi, r.unit)],
    fields: (lists) => [
      NAME,
      pick('jenis', 'Jenis', ACCOUNT_KIND, { fixed: true }),
      {
        name: 'owner',
        label: 'Milik',
        type: 'select',
        options: lists.owners,
        required: true,
        fixed: true,
        read: (r) => r.id_divisi && `${r.id_divisi}/${r.id_unit ?? ''}`,
        write: (v) => ({ id_divisi: v.split('/')[0], id_unit: v.split('/')[1] || null }),
      },
      { name: 'nama_bank', label: 'Nama bank', when: (v) => v.jenis === 'bank' },
      { name: 'nomor', label: 'Nomor rekening', inputMode: 'numeric', when: (v) => v.jenis === 'bank' },
      { name: 'pagu', label: 'Pagu kas kecil', type: 'money', when: (v) => v.jenis === 'kas_kecil' },
      { name: 'penanggung_jawab', label: 'Penanggung jawab (opsional)', type: 'select', options: lists.people },
      ACTIVE,
    ],
  },
  penerima_pembayaran: {
    label: 'Penerima',
    select: 'id, nama, jenis, nama_bank, empat_digit_akhir, aktif',
    order: ['nama'],
    badges: (r) => [PAYEE_KIND[r.jenis], r.empat_digit_akhir && `${r.nama_bank ?? 'Rekening'} ···· ${r.empat_digit_akhir}`],
    fields: () => [
      NAME,
      pick('jenis', 'Jenis', PAYEE_KIND),
      { name: 'nama_bank', label: 'Nama bank (opsional)' },
      { name: 'nomor_rekening', label: 'Nomor rekening (opsional)', inputMode: 'numeric', pattern: '[0-9]{6,30}', hint: '6 sampai 30 angka' },
      ACTIVE,
    ],
  },
  akun: {
    label: 'Akun',
    select: 'id, kode, nama, kelompok, aktif',
    order: ['kode'],
    badges: (r) => [r.kode, GROUP[r.kelompok]],
    fields: () => [{ name: 'kode', label: 'Kode', inputMode: 'numeric', required: true, maxLength: 10 }, NAME, pick('kelompok', 'Kelompok', GROUP), ACTIVE],
  },
}
