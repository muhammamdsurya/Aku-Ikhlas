import { useSearchParams } from 'next/navigation'
import { useSession } from '@/components/session-provider'
import { monthEnd, today } from './format'

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(s))
const isId = (s) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s ?? '')

/** Report filter in the address, so Back returns to the same report. The active division always wins (FR-1.6). */
export function useReportFilter() {
  const params = useSearchParams()
  const { scope } = useSession()
  const id = (name) => (isId(params.get(name)) ? params.get(name) : undefined)
  const month = `${today().slice(0, 7)}-01`
  const [from, to] = [params.get('dari'), params.get('sampai')]
  const valid = isDate(from) && isDate(to) && from <= to
  const filter = {
    from: valid ? from : month,
    to: valid ? to : monthEnd(month),
    divisionId: scope.divisionId ?? id('divisi'),
    unitId: scope.unitIds?.length === 1 ? scope.unitIds[0] : id('unit'),
    programId: scope.programId ?? id('program'),
  }
  const names = { from: 'dari', to: 'sampai', divisionId: 'divisi', unitId: 'unit', programId: 'program', open: 'lihat' }
  /** `push` adds a history entry, for a view the user can go back from. */
  function change(patch, push) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) value ? next.set(names[key], value) : next.delete(names[key])
    window.history[push ? 'pushState' : 'replaceState'](null, '', `?${next}`)
  }
  const args = { dari: filter.from, sampai: filter.to, id_divisi: filter.divisionId ?? null, id_unit: filter.unitId ?? null, id_program: filter.programId ?? null }
  return { filter, args, open: params.get('lihat'), change }
}
