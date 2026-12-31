'use client'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import { yearRange } from '@/lib/period'
import { useReportChoices, useReportFilter } from '@/lib/use-report-filter'
import Filters from '../laporan/filters'
import Journal from './journal'
import Ledger from './ledger'
import Statements from './statements'

const VIEWS = [['laporan', 'Laporan'], ['buku', 'Buku besar'], ['jurnal', 'Jurnal']]
const PERIODS = [['year', 'Tahunan'], ['month', 'Bulanan']]

/** Modul 10. `lihat` in the address is the view, and the account behind a dot: buku.<id>. */
export default function Accounting() {
  const { role } = useSession()
  const { filter, open, change } = useReportFilter(yearRange)
  const choices = useReportChoices()
  const combined = role === 'pembina' // totals only (A-6)
  const [view, account] = combined || !open ? ['laporan'] : open.split('.')
  const divisions = choices.data?.divisions.map((d) => ({ ...d, unit: d.unit.filter((u) => u.pembukuan_terpisah) }))
  const division = divisions?.find((d) => d.id === filter.divisionId)
  const unit = division?.unit.find((u) => u.id === filter.unitId)
  const args = { dari: filter.from, sampai: filter.to, id_divisi: filter.divisionId ?? null, id_unit: filter.unitId ?? null }
  const key = JSON.stringify(args)

  return (
    <div className="grid grid-cols-1 gap-4">
      {!combined && <Tabs label="Tampilan" items={VIEWS} value={view} onChange={(key) => change({ open: key === 'laporan' ? '' : key }, true)} />}
      {divisions && !account && <Filters filter={filter} choices={{ divisions, programs: [] }} onChange={change} combined={combined} periods={PERIODS} />}
      {view === 'buku' ? (
        <Ledger key={key} filter={filter} args={args} account={account} onOpen={(id) => change({ open: `buku.${id}` }, true)} />
      ) : view === 'jurnal' ? (
        <Journal key={key} filter={filter} args={args} divisions={divisions} />
      ) : (
        <Statements key={key} filter={filter} args={args} owner={{ division: division?.nama, unit: unit?.nama }} />
      )}
    </div>
  )
}
