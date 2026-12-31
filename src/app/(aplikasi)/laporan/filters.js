'use client'
import { useState } from 'react'
import { Field } from '@/components/form'
import MonthPicker from '@/components/month-picker'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import { today } from '@/lib/format'
import { monthRange, periodKind, yearRange } from '@/lib/period'

const PERIODS = [['month', 'Bulanan'], ['year', 'Tahunan'], ['custom', 'Atur']]
const RANGE = { month: monthRange, year: yearRange }

/** FR-6.2. `choices` is { divisions, programs }. Pembina only picks the period (A-6). `yearly` offers years only. */
export default function Filters({ filter, choices, onChange, combined, yearly, periods = PERIODS }) {
  const { scope } = useSession()
  const [custom, setCustom] = useState(false)
  const kind = yearly ? 'year' : custom ? 'custom' : periodKind(filter)
  const pick = (range) => onChange({ from: range[0], to: range[1] })
  const division = choices.divisions.find((d) => d.id === filter.divisionId)
  const units = division?.unit.filter((u) => !scope.unitIds || scope.unitIds.includes(u.id)) ?? []
  const programs = choices.programs.filter((p) => (!filter.divisionId || p.id_divisi === filter.divisionId) && (!filter.unitId || p.id_unit === filter.unitId))
  const select = (label, key, list, empty, clear) =>
    list.length > 0 && (
      <Field label={label}>
        <select value={filter[key] ?? ''} onChange={(e) => onChange({ [key]: e.target.value, ...clear })}>
          <option value="">{empty}</option>
          {list.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nama}
            </option>
          ))}
        </select>
      </Field>
    )
  return (
    <div className="grid gap-4">
      {!yearly && (
        <Tabs
          label="Periode"
          items={periods}
          value={kind}
          onChange={(key) => {
            setCustom(key === 'custom')
            if (key === 'month') pick(monthRange(today()))
            if (key === 'year') pick(yearRange(filter.from))
          }}
        />
      )}
      {kind !== 'custom' && (
        <div className="rounded-kartu bg-white p-2 shadow-kartu">
          <MonthPicker yearly={kind === 'year'} value={RANGE[kind](filter.from)[0]} max={RANGE[kind](today())[0]} onChange={(day) => pick(RANGE[kind](day))} />
        </div>
      )}
      <div className="grid gap-3 empty:hidden sm:grid-cols-2 lg:grid-cols-3">
        {kind === 'custom' && (
          <>
            <Field label="Dari">
              <input type="date" value={filter.from} max={filter.to} onChange={(e) => e.target.value && onChange({ from: e.target.value, to: filter.to })} className="min-w-0" />
            </Field>
            <Field label="Sampai">
              <input type="date" value={filter.to} min={filter.from} onChange={(e) => e.target.value && onChange({ from: filter.from, to: e.target.value })} className="min-w-0" />
            </Field>
          </>
        )}
        {!combined && !scope.divisionId && select('Divisi', 'divisionId', choices.divisions, 'Semua divisi', { unitId: '', programId: '' })}
        {!combined && scope.unitIds?.length !== 1 && select('Unit', 'unitId', units, 'Semua unit', { programId: '' })}
        {!combined && !scope.programId && select('Program', 'programId', programs, 'Semua')}
      </div>
    </div>
  )
}
