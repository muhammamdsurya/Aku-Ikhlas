export const ROLE_LABEL = {
  ketua: 'Ketua',
  bendahara: 'Bendahara',
  pengawas: 'Dewan Pengawas',
  kepala: 'Kepala divisi',
  sekretaris: 'Sekretaris',
  staf: 'Staf',
  panitia: 'Panitia',
  pembina: 'Pembina',
  admin: 'Admin',
}

const PRIORITY = Object.keys(ROLE_LABEL) // PRD 8.3 order
const SEES_ALL = ['ketua', 'bendahara', 'pengawas']
const sortRoles = (roles) => [...new Set(roles)].sort((a, b) => PRIORITY.indexOf(a) - PRIORITY.indexOf(b))

export const isCurrent = (a, date) => a.mulai <= date && (!a.berakhir || a.berakhir >= date)

/** 'Pendidikan, TK' */
export const ownerLabel = (divisi, unit) => [divisi?.nama, unit?.nama].filter(Boolean).join(', ')

/** 'Staf · Pendidikan, TK' */
export function assignmentLabel({ peran, divisi, unit, program }) {
  const scope = ownerLabel(divisi, unit) || program?.nama
  return [ROLE_LABEL[peran], scope].filter(Boolean).join(' · ')
}

/**
 * Turns current assignments into the choices of the division switcher (FR-1.6).
 * Roles without a division count in every choice. The first role decides the menu (8.3).
 * unitIds is null when the whole division is open.
 */
export function resolveScopes(assignments, secretariat) {
  const everywhere = []
  const scopes = new Map()
  for (const { peran, divisi, unit, program } of assignments) {
    if (peran === 'panitia' && !program) continue // closed
    const own = { panitia: program, sekretaris: secretariat }[peran] ?? divisi
    if (!own) {
      everywhere.push(peran)
      continue
    }
    const scope = scopes.get(own.id) ?? { own, program, roles: [], units: [] }
    scope.roles.push(peran)
    scope.units.push(unit)
    scopes.set(own.id, scope)
  }

  const list = [...scopes.values()].map(({ own, program, roles, units }) => ({
    id: own.id,
    label: units.length === 1 ? ownerLabel(own, units[0]) : own.nama,
    roles: sortRoles([...everywhere, ...roles]),
    divisionId: program ? program.id_divisi : own.id,
    unitIds: program?.id_unit ? [program.id_unit] : units.every(Boolean) ? units.map((u) => u.id) : null,
    programId: program?.id,
  }))
  if (everywhere.some((r) => SEES_ALL.includes(r))) {
    list.unshift({ id: 'all', label: 'Semua divisi', roles: sortRoles(everywhere) })
  } else if (everywhere.length && !list.length) {
    list.push({ id: 'all', label: everywhere.includes('pembina') ? 'Gabungan yayasan' : 'Admin sistem', roles: sortRoles(everywhere) })
  }
  return list
}

/** Limits a query to the active division (FR-1.6). What the user may see is up to RLS. */
export const inScope = (query, { divisionId, programId }) =>
  programId ? query.eq('id_program', programId) : divisionId ? query.eq('id_divisi', divisionId) : query

/** Leads the division: kepala, or sekretaris for UMU. */
export const leads = (scopes, divisionId) =>
  scopes.some((s) => s.divisionId === divisionId && s.roles.some((r) => r === 'kepala' || r === 'sekretaris'))

/** Whether to show the approval buttons. The function checks it again (AK-6, AK-10). */
export function canDecide({ status, id_pemohon, id_divisi }, { user, roles, scopes }) {
  if (id_pemohon === user.id) return false
  if (status === 'menunggu_kepala') return leads(scopes, id_divisi)
  return roles.includes({ menunggu_bendahara: 'bendahara', menunggu_ketua: 'ketua' }[status])
}
