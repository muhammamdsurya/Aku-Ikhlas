const dateIn = (timeZone) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone })
const date = dateIn('UTC')
const day = dateIn('Asia/Jakarta')

/** '2026-12-30', or a timestamp in WIB, to '30 Des 2026' (UI-9) */
export const formatDate = (iso) => (iso.length > 10 ? day : date).format(new Date(iso))

const money = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger', minimumFractionDigits: 2 })
/** 1250000 to 'Rp1.250.000' (UI-9) */
export const formatRupiah = (n) => (n < 0 ? '-Rp' : 'Rp') + money.format(Math.abs(n))

/** '1250000,5' to '1.250.000,5' while typing (UI-5) */
export function maskMoney(text) {
  const [whole, ...cents] = String(text).replace(/[^\d,]/g, '').split(',')
  const grouped = whole.replace(/^0+(?=\d)/, '').slice(0, 13).replace(/\B(?=(\d{3})+$)/g, '.')
  return cents.length ? `${grouped || 0},${cents.join('').slice(0, 2)}` : grouped
}
/** '1.250.000,5' to 1250000.5, empty to null */
export const parseMoney = (text) => (/\d/.test(text ?? '') ? Number(text.replace(/\./g, '').replace(',', '.')) : null)

/** Today in WIB as 'YYYY-MM-DD' */
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })

export const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

const dateTime = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
/** Timestamp to '30 Des 2026, 14.05' in WIB */
export const formatDateTime = (iso) => dateTime.format(new Date(iso)).replace(' pukul', ',')

const month = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
/** '2026-12-01' to 'Desember 2026' */
export const formatMonth = (iso) => month.format(new Date(iso))

/** First day of the month `n` months away. ('2026-12-30', -1) to '2026-11-01' */
export function addMonths(iso, n) {
  const [year, m] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, m - 1 + n, 1)).toISOString().slice(0, 10)
}

/** Last day of the month of `iso` */
export function monthEnd(iso) {
  const [year, m] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, m, 0)).toISOString().slice(0, 10)
}
