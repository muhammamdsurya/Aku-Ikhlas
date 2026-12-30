const date = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** '2026-12-30' to '30 Des 2026' (UI-9) */
export const formatDate = (iso) => date.format(new Date(iso))

/** Today in WIB as 'YYYY-MM-DD' */
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })

export const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
