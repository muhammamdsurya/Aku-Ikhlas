'use client'
import { useState } from 'react'
import { ArrowLeftRight, ChevronLeft } from 'lucide-react'
import { Button } from '@/components/form'
import Link from '@/components/link'
import Pager, { PAGE, pageRange } from '@/components/pager'
import QueryState from '@/components/query-state'
import { ownerLabel } from '@/lib/access'
import { ENTRY_COLUMNS, filterEntries } from '@/lib/entries'
import { formatDate, formatRupiah } from '@/lib/format'
import { sourceHref, withRequests } from '@/lib/ledger'
import { LEDGER_SOURCE } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

/** FR-6.8: every ledger row behind one figure. They always add up to it. */
export default function Entries({ row, filter, onBack }) {
  const [page, setPage] = useState(0)
  const entries = useQuery(
    () =>
      pageRange(
        filterEntries(supabase.from('mutasi_dana').select(ENTRY_COLUMNS), filter, row.filter).order('tanggal', { ascending: false }).order('dibuat_pada', { ascending: false }).order('id'),
        page,
      ).then(withRequests),
    [row.key, JSON.stringify(filter), page],
  )
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <Button variant="soft" onClick={onBack} aria-label="Kembali ke laporan" className="px-3.5">
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Button>
        <div className="min-w-0">
          <h2 className="font-semibold break-words">{row.cells[0]}</h2>
          <p className="text-xl font-bold tabular-nums">{formatRupiah(row.cells.at(-1))}</p>
        </div>
      </div>
      <QueryState query={entries} icon={ArrowLeftRight} empty="Tidak ada mutasi di periode ini">
        {(rows) => (
          <>
            <table className="data money enter">
              <thead>
                <tr>
                  <th>Transaksi</th>
                  <th>Jenis dana</th>
                  <th className="text-right!">Nilai</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PAGE).map((m) => {
                  const href = sourceHref(m)
                  const Title = href ? Link : 'div'
                  return (
                    <tr key={m.id}>
                      <td>
                        <Title {...(href && { href })} className={href ? 'block after:absolute after:inset-0' : ''}>
                          <span className="block font-semibold break-words">{m.kategori?.nama ?? LEDGER_SOURCE[m.sumber]}</span>
                          <span className="block text-sm text-gray-600">
                            {formatDate(m.tanggal)} · {ownerLabel(m.divisi, m.unit)}
                          </span>
                        </Title>
                      </td>
                      <td className="text-sm text-gray-600 max-lg:order-last max-lg:col-span-2">{[m.jenis_dana.nama, m.program?.nama].filter(Boolean).join(', ')}</td>
                      <td className={`text-right font-bold whitespace-nowrap tabular-nums ${m.nilai > 0 ? 'text-utama' : 'text-bahaya'}`}>
                        {m.nilai > 0 && '+'}
                        {formatRupiah(m.nilai)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <Pager page={page} rows={rows} onChange={setPage} />
          </>
        )}
      </QueryState>
    </div>
  )
}
