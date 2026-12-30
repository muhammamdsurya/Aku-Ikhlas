'use client'
import { ArrowDownLeft, ArrowUpRight, ChartPie, FileSpreadsheet, Newspaper, Share2 } from 'lucide-react'
import Figure from '@/components/figure'
import { Button, Notice } from '@/components/form'
import Link from '@/components/link'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { formatDate, today } from '@/lib/format'
import { monthRange, periodKind, periodName } from '@/lib/period'
import { advancesByAge, buildReport, monthlySection } from '@/lib/report'
import { saveReportExcel, shareReportPdf } from '@/lib/report-export'
import { must, rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'
import { useReportChoices, useReportFilter, yearArgs } from '@/lib/use-report-filter'
import Entries from './entries'
import Filters from './filters'
import Section from './section'

/** FR-6.4, as of today and not of the period. ponytail: up to 1,000 open advances (API limit). */
function openAdvances({ divisionId, unitId, programId }) {
  let query = supabase.from('pengajuan').select('nilai, tenggat_lpj').eq('status', 'dicairkan')
  if (divisionId) query = query.eq('id_divisi', divisionId)
  if (unitId) query = query.eq('id_unit', unitId)
  if (programId) query = query.eq('id_program', programId)
  return must(query)
}

export default function Report() {
  const { user, role } = useSession()
  const { filter, args, open, change } = useReportFilter()
  const choices = useReportChoices()
  const key = JSON.stringify(args)
  const report = useQuery(
    () =>
      Promise.all([rpc('laporan_ringkas', args), openAdvances(filter), periodKind(filter) === 'year' ? rpc('arus_bulanan', yearArgs(args)) : []]).then(
        ([raw, advances, months]) => {
          const model = buildReport(raw, filter)
          const monthly = monthlySection(months)
          if (monthly.rows.length) model.sections.unshift(monthly)
          if (advances.length) model.sections.push(advancesByAge(advances, today()))
          return { data: [{ ...model, key }] }
        },
        (error) => ({ error }),
      ),
    [key],
  )
  // While a new filter loads, the old figures must not stay on screen
  const fresh = report.data?.[0].key === key ? report : { error: report.error, reload: report.reload }
  const model = fresh.data?.[0]
  const [{ busy, error }, run] = useAction()
  const row = open && model?.canOpen && model.sections.flatMap((s) => s.rows).find((r) => r.key === open && r.filter)

  const name = (list, id) => list?.find((x) => x.id === id)?.nama
  const division = choices.data?.divisions.find((d) => d.id === filter.divisionId)
  const details = {
    name: `Laporan ${periodName(filter)}`,
    user,
    sections: model?.sections,
    info: [
      ['Periode', `${formatDate(filter.from)} sampai ${formatDate(filter.to)}`],
      ['Divisi', division?.nama ?? 'Semua divisi'],
      ['Unit', name(division?.unit, filter.unitId)],
      ['Program', name(choices.data?.programs, filter.programId)],
    ],
  }
  const openMonth = (day) => {
    const [from, to] = monthRange(day)
    change({ from, to }, true)
  }
  if (row) return <Entries row={row} filter={filter} onBack={() => window.history.back()} />

  return (
    <div className="grid gap-4">
      {choices.data && <Filters filter={filter} choices={choices.data} onChange={change} combined={role === 'pembina'} />}
      <QueryState query={fresh} icon={ChartPie}>
        {([m]) => (
          <div className="enter grid gap-4 lg:grid-cols-2">
            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2">
              <Figure icon={ArrowDownLeft} label="Uang masuk" value={m.income} />
              <Figure icon={ArrowUpRight} label="Uang keluar" value={m.expense} tone="out" />
            </div>
            <div className="grid grid-cols-3 gap-3 *:px-2 lg:col-span-2">
              <Button busy={busy} disabled={!m.sections.length || !choices.data} onClick={() => run(() => shareReportPdf(details))}>
                {!busy && <Share2 className="size-5" aria-hidden="true" />}
                PDF
              </Button>
              <Button variant="soft" disabled={busy || !m.sections.length || !choices.data} onClick={() => run(() => saveReportExcel(details))}>
                <FileSpreadsheet className="size-5" aria-hidden="true" />
                Excel
              </Button>
              <Link href="/laporan/papan" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-tombol bg-utama-muda font-semibold text-utama-gelap transition hover:brightness-95">
                <Newspaper className="size-5" aria-hidden="true" />
                Papan
              </Link>
            </div>
            <Notice>{error}</Notice>
            {m.sections.map((s) => (
              <Section
                key={s.id}
                section={s}
                onOpen={
                  s.id === 'bulan' ? (r) => openMonth(r.month) : !m.canOpen || s.id === 'muka' ? undefined : s.id === 'pemilik' ? (r) => r.owner && change(filter.divisionId ? { unitId: r.owner } : { divisionId: r.owner }, true) : (r) => change({ open: r.key }, true)
                }
              />
            ))}
            {!m.sections.length && <p className="rounded-kartu bg-white p-8 text-center font-medium shadow-kartu lg:col-span-2">Belum ada mutasi di periode ini</p>}
          </div>
        )}
      </QueryState>
    </div>
  )
}
