import { useSearchParams } from 'next/navigation'
import { useSession } from '@/components/session-provider'
import { today } from './format'
import { monthRange } from './period'
import { supabase } from './supabase'
import { useQuery } from './use-query'

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(s))
const isId = (s) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s ?? '')

/** Report filter in the address, so Back returns to the same report. The active division always wins (FR-1.6). */
export function useReportFilter(startRange = monthRange) {
  const params = useSearchParams()
  const { scope } = useSession()
  const id = (name) => (isId(params.get(name)) ? params.get(name) : undefined)
  const [first, last] = startRange(today())
  const [from, to] = [params.get('dari'), params.get('sampai')]
  const valid = isDate(from) && isDate(to) && from <= to
  const filter = {
    from: valid ? from : first,
    to: valid ? to : last,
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

/** Divisions with units, and programs, for the filter. */
export const useReportChoices = () =>
  useQuery(async () => {
    const [divisions, programs] = await Promise.all([
      supabase.from('divisi').select('id, nama, unit(id, nama, pembukuan_terpisah)').order('nama'),
      supabase.from('program').select('id, nama, id_divisi, id_unit').order('nama'),
    ])
    return { data: { divisions: divisions.data, programs: programs.data }, error: divisions.error ?? programs.error }
  })

/** Arguments of arus_bulanan for the same filter */
export const yearArgs = ({ dari, id_divisi, id_unit, id_program }) => ({ tahun: Number(dari.slice(0, 4)), id_divisi, id_unit, id_program })
