'use client'
import Image from 'next/image'
import { Newspaper, Share2 } from 'lucide-react'
import { Button, Field, Notice } from '@/components/form'
import MonthPicker from '@/components/month-picker'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { formatMonth, formatRupiah, monthEnd, today } from '@/lib/format'
import { buildBoard } from '@/lib/report'
import { shareBoardPdf } from '@/lib/report-export'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'
import { useReportFilter } from '@/lib/use-report-filter'

/** FR-6.5: one page for the notice board, categories only. */
export default function Board() {
  const { user, scope, role } = useSession()
  const { filter, args, change } = useReportFilter()
  const month = `${filter.from.slice(0, 7)}-01`
  const current = { ...args, dari: month, sampai: monthEnd(month) }
  const divisions = useQuery(() => supabase.from('divisi').select('id, nama').order('nama'))
  const board = useQuery(() => rpc('laporan_ringkas', current).then((raw) => ({ data: [buildBoard(raw)] }), (error) => ({ error })), [JSON.stringify(current)])
  const [{ busy, error }, run] = useAction()
  const owner = divisions.data?.find((d) => d.id === filter.divisionId)?.nama ?? 'Yayasan Al-Ikhlas'
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <MonthPicker value={month} max={`${today().slice(0, 7)}-01`} onChange={(m) => change({ from: m, to: monthEnd(m) })} />
      {!scope.divisionId && role !== 'pembina' && (
        <Field label="Divisi">
          <select value={filter.divisionId ?? ''} onChange={(e) => change({ divisionId: e.target.value })}>
            <option value="">Semua divisi</option>
            {divisions.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nama}
              </option>
            ))}
          </select>
        </Field>
      )}
      <QueryState query={board} icon={Newspaper}>
        {([b]) => (
          <>
            <article className="enter overflow-hidden rounded-kartu bg-white shadow-kartu">
              <header className="pattern flex items-center gap-4 p-5 text-white">
                <Image src="/lambang.png" alt="" width={56} height={56} className="rounded-kartu" />
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold">Laporan keuangan</h2>
                  <p className="text-sm break-words text-white/85">
                    {owner} · {formatMonth(month)}
                  </p>
                </div>
              </header>
              <div className="grid gap-5 p-5">
                <Line label="Saldo awal" value={b.opening} strong />
                <List title="Uang masuk" rows={b.incomeRows} total={b.income} />
                <List title="Uang keluar" rows={b.expenseRows} total={b.expense} />
                {b.other !== 0 && <Line label="Lainnya" value={b.other} />}
                {b.held !== 0 && <Line label="Titipan" value={b.held} />}
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-kartu bg-utama-muda p-4 text-utama-gelap">
                  <span className="font-semibold">Saldo akhir</span>
                  <b className="text-2xl tabular-nums">{formatRupiah(b.closing)}</b>
                </div>
              </div>
            </article>
            <Notice>{error}</Notice>
            <Button busy={busy} disabled={!divisions.data} onClick={() => run(() => shareBoardPdf({ name: `Laporan keuangan ${month.slice(0, 7)}`, month: formatMonth(month), owner, board: b, user }))}>
              <Share2 className="size-5" aria-hidden="true" />
              Bagikan PDF
            </Button>
          </>
        )}
      </QueryState>
    </div>
  )
}

const Line = ({ label, value, strong }) => (
  <p className={`flex justify-between gap-4 ${strong ? 'font-semibold' : 'text-sm'}`}>
    <span className="min-w-0 break-words">{label}</span>
    <span className="whitespace-nowrap tabular-nums">{formatRupiah(value)}</span>
  </p>
)

const List = ({ title, rows, total }) => (
  <section className="grid gap-2">
    <h3 className="flex justify-between gap-4 border-b-2 border-utama pb-1 font-semibold text-utama-gelap">
      <span>{title}</span>
      <span className="tabular-nums">{formatRupiah(total)}</span>
    </h3>
    {rows.map(([label, value]) => (
      <Line key={label} label={label} value={value} />
    ))}
  </section>
)
