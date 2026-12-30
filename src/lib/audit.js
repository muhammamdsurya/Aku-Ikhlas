const HIDDEN = ['id', 'id_klien', 'dibuat_oleh', 'dibuat_pada', 'diubah_pada', 'diubah_oleh']
const isId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

function show(value, names) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'boolean') return value ? 'ya' : 'tidak'
  if (typeof value === 'object') return JSON.stringify(value)
  return isId.test(value) ? (names[value] ?? value.slice(0, 8)) : String(value)
}

/** [[field, before, after], ...] of one jejak_audit row: what changed, or every filled field of a new or deleted row. */
export function auditChanges({ nilai_lama, nilai_baru }, names = {}) {
  return Object.keys({ ...nilai_lama, ...nilai_baru })
    .filter((key) => !HIDDEN.includes(key))
    .map((key) => [key.replace(/^id_/, '').replaceAll('_', ' '), show(nilai_lama?.[key], names), show(nilai_baru?.[key], names)])
    .filter(([, before, after]) => before !== after)
}
