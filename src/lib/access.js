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

/** 'Staf · Pendidikan, TK' */
export function assignmentLabel({ peran, divisi, unit }) {
  const scope = [divisi?.nama, unit?.nama].filter(Boolean).join(', ')
  return [ROLE_LABEL[peran], scope].filter(Boolean).join(' · ')
}

/**
 * Turns current assignments into the choices of the division switcher (FR-1.6).
 * Roles without a division count in every choice. The first role decides the menu (8.3).
 */
export function resolveScopes(assignments, secretariat) {
  const everywhere = []
  const scopes = new Map()
  for (const { peran, divisi, unit } of assignments) {
    const own = peran === 'sekretaris' ? secretariat : divisi
    if (!own && peran !== 'panitia') {
      everywhere.push(peran)
      continue
    }
    const { id, nama } = own ?? { id: 'panitia', nama: 'Panitia program' } // T-04 shows the program name
    const scope = scopes.get(id) ?? { id, name: nama, roles: [], units: new Set() }
    scope.roles.push(peran)
    scope.units.add(unit?.nama ?? '')
    scopes.set(id, scope)
  }

  const list = [...scopes.values()].map(({ id, name, roles, units }) => {
    const [unit] = units
    return { id, label: units.size === 1 && unit ? `${name}, ${unit}` : name, roles: sortRoles([...everywhere, ...roles]) }
  })
  if (everywhere.some((r) => SEES_ALL.includes(r))) {
    list.unshift({ id: 'all', label: 'Semua divisi', roles: sortRoles(everywhere) })
  } else if (everywhere.length && !list.length) {
    list.push({ id: 'all', label: everywhere.includes('pembina') ? 'Gabungan yayasan' : 'Admin sistem', roles: sortRoles(everywhere) })
  }
  return list
}
