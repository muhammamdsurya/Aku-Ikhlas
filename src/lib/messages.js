import { isAuthRetryableFetchError } from '@supabase/supabase-js'

const OFFLINE = 'Tidak tersambung. Periksa internet Anda, lalu coba lagi.'

const AUTH = {
  invalid_credentials: 'Email atau kata sandi salah.',
  otp_expired: 'Kode salah atau sudah kedaluwarsa.',
  weak_password: 'Kata sandi minimal 10 karakter.',
  same_password: 'Gunakan kata sandi yang berbeda dari sebelumnya.',
  over_request_rate_limit: 'Terlalu sering mencoba. Tunggu sebentar.',
  over_email_send_rate_limit: 'Terlalu sering meminta kode. Tunggu sebentar.',
}
export const authMessage = (error) =>
  isAuthRetryableFetchError(error) ? OFFLINE : (AUTH[error.code] ?? 'Gagal. Coba lagi.')

const DATABASE = {
  23505: 'Nama atau kode ini sudah ada.',
  23503: 'Sudah dipakai, jadi tidak bisa dihapus. Nonaktifkan saja.',
  23514: 'Ada isian yang belum benar. Periksa lagi.',
  PGRST116: 'Data tidak ditemukan. Muat ulang halaman.',
}
/** Database functions raise messages in Indonesian (6.4). Everything else is mapped here. */
export function dbMessage({ code, message }) {
  if (!code) return OFFLINE
  if (DATABASE[code]) return DATABASE[code]
  if (code === 'P0001' || (code === '42501' && !/permission denied|row-level/.test(message))) return message
  return 'Gagal menyimpan. Coba lagi.'
}

export async function functionMessage(error) {
  if (!error.context?.json) return OFFLINE
  return (await error.context.json().catch(() => ({}))).pesan ?? 'Gagal. Coba lagi.'
}
