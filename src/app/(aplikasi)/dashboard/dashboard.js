'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, ChartColumn, Scale } from 'lucide-react'
import { Card } from '@/components/detail'
import Figure from '@/components/figure'
import Link from '@/components/link'
import MonthChart, { Key, LABEL } from '@/components/month-chart'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { formatMonth, formatRupiah, today } from '@/lib/format'
import { monthRange, yearRange } from '@/lib/period'
import { buildReport } from '@/lib/report'
import { rpc } from '@/lib/rpc'
import { useQuery } from '@/lib/use-query'
import { useReportChoices, useReportFilter, yearArgs } from '@/lib/use-report-filter'
import Filters from '../laporan/filters'
import Section from '../laporan/section'

/** One year at a glance. Same functions and rules as the report, so the figures agree. */
export default function Dashboard() {
  const router = useRouter()
  const { role } = useSession()
  const { filter, args, change } = useReportFilter()
  const choices = useReportChoices()
  const [from, to] = yearRange(filter.from)
  const year = { ...args, dari: from, sampai: to }
  const key = JSON.stringify(year)
  const query = useQuery(
    () =>
      Promise.all([rpc('arus_bulanan', yearArgs(year)), rpc('laporan_ringkas', year)]).then(
        ([months, raw]) => ({ data: [{ months, report: buildReport(raw, filter), key }] }),
        (error) => ({ error }),
      ),
    [key],
  )
  // While another year loads, the old figures must not stay on screen
  const fresh = query.data?.[0].key === key ? query : { error: query.error, reload: query.reload }

  /** Report address with the same division, unit and program */
  const report = ([dari, sampai], more) => {
    const params = Object.entries({ dari, sampai, divisi: filter.divisionId, unit: filter.unitId, program: filter.programId, ...more }).filter(([, value]) => value)
    return `/laporan?${new URLSearchParams(params)}`
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {choices.data && <Filters yearly filter={filter} choices={choices.data} onChange={change} combined={role === 'pembina'} />}
      <QueryState query={fresh} icon={ChartColumn}>
        {([{ months, report: m }]) => (
          <div className="enter grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="grid gap-3 sm:grid-cols-3 lg:col-span-2">
              <Figure icon={ArrowDownLeft} label="Uang masuk" value={m.income} />
              <Figure icon={ArrowUpRight} label="Uang keluar" value={m.expense} tone="out" />
              <Figure icon={Scale} label="Selisih" value={Math.round((m.income - m.expense) * 100) / 100} tone="plain" />
            </div>
            <Charts key={key} months={months} report={report} />
            {m.sections
              .filter((s) => ['masuk', 'keluar', 'pemilik'].includes(s.id))
              .map((s) => (
                <Section
                  key={s.id}
                  section={s}
                  onOpen={m.canOpen ? (r) => router.push(report([from, to], s.id === 'pemilik' ? { [filter.divisionId ? 'unit' : 'divisi']: r.owner } : { lihat: r.key })) : undefined}
                />
              ))}
          </div>
        )}
      </QueryState>
    </div>
  )
}

/** Both charts share the picked month. */
function Charts({ months, report }) {
  const [thisMonth] = monthRange(today())
  const last = months.findLast((m) => m.bulan <= thisMonth)?.bulan ?? ''
  const [active, setActive] = useState(() => months.findLast((m) => m.bulan <= last && (m.masuk || m.keluar))?.bulan ?? last)
  const month = months.find((m) => m.bulan === active)
  const chart = { months, last, active, onPick: setActive }
  if (!month) return null
  return (
    <>
      <Card title="Arus kas per bulan">
        <Values month={month} keys={['masuk', 'keluar']} />
        <MonthChart {...chart} label="Arus kas per bulan" keys={['masuk', 'keluar']} />
        <Link href={report(monthRange(active))} className="grid min-h-12 place-items-center rounded-tombol bg-utama-muda font-semibold text-utama-gelap transition hover:brightness-95">
          Laporan {formatMonth(active)}
        </Link>
      </Card>
      <Card title="Saldo dana akhir bulan">
        <Values month={month} keys={['saldo']} />
        <MonthChart {...chart} label="Saldo dana akhir bulan" keys={['saldo']} line />
        <details className="group">
          <summary className="grid min-h-12 cursor-pointer list-none place-items-center rounded-tombol bg-utama-muda font-semibold text-utama-gelap transition hover:brightness-95">Tabel</summary>
          <div className="overflow-x-auto pt-3">
            <table className="w-full text-right text-xs tabular-nums sm:text-sm">
              <thead className="text-gray-600">
                <tr>
                  {['Bulan', ...Object.values(LABEL)].map((name) => (
                    <th key={name} scope="col" className="px-1 py-2 font-medium first:text-left">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {months.filter((m) => m.bulan <= last).map((m) => (
                  <tr key={m.bulan} className="border-t border-gray-100">
                    <th scope="row" className="px-1 py-2 text-left font-medium">
                      {formatMonth(m.bulan).split(' ')[0]}
                    </th>
                    {Object.keys(LABEL).map((k) => (
                      <td key={k} className="px-1 py-2 whitespace-nowrap">
                        {formatRupiah(m[k])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Card>
    </>
  )
}

/** Legend and figures of the picked month in one */
const Values = ({ month, keys }) => (
  <div className="grid gap-2">
    <p className="text-sm font-medium text-gray-600">{formatMonth(month.bulan)}</p>
    <ul className="flex flex-wrap gap-x-6 gap-y-2">
      {keys.map((k) => (
        <li key={k}>
          <span className="flex items-center gap-2 text-sm text-gray-600">
            <Key name={k} />
            {LABEL[k]}
          </span>
          <b className="text-lg tabular-nums">{formatRupiah(month[k])}</b>
        </li>
      ))}
    </ul>
  </div>
)
