'use client'
import { useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/form'
import Link from '@/components/link'
import Pager, { PAGE } from '@/components/pager'
import QueryState from '@/components/query-state'
import { trialBalance } from '@/lib/accounting'
import { formatDate, formatRupiah } from '@/lib/format'
import { sourceHref } from '@/lib/ledger'
import { periodName } from '@/lib/period'
import { rpc } from '@/lib/rpc'
import { LEDGER_SOURCE } from '@/lib/status'
import { useQuery } from '@/lib/use-query'

/** Balance with its side: D or K */
const side = (n) => (n ? `${formatRupiah(Math.abs(n))} ${n > 0 ? 'D' : 'K'}` : formatRupiah(0))

export default function Ledger({ filter, args, account, onOpen }) {
  const balances = useQuery(() => rpc('laporan_akuntansi', args).then((raw) => ({ data: trialBalance(raw) }), (error) => ({ error })))
  return (
    <QueryState query={balances} icon={BookOpen} empty="Belum ada transaksi">
      {(rows) => {
        const row = account && rows.find((r) => r.id === account)
        return row ? <Entries row={row} filter={filter} args={args} /> : <Accounts rows={rows} onOpen={onOpen} />
      }}
    </QueryState>
  )
}

function Accounts({ rows, onOpen }) {
  return (
    <table className="data money enter">
      <thead>
        <tr>
          <th>Akun</th>
          <th className="text-right!">Awal</th>
          <th className="text-right!">Debit</th>
          <th className="text-right!">Kredit</th>
          <th className="text-right!">Saldo</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const Title = r.id ? 'button' : 'p'
          return (
            <tr key={r.id ?? 'before'} className="max-lg:gap-2!">
              <td>
                <Title {...(r.id && { type: 'button', onClick: () => onOpen(r.id) })} className={`text-left ${r.id ? 'after:absolute after:inset-0' : ''}`}>
                  <span className="block font-semibold break-words">{r.name}</span>
                  <span className="block text-sm text-gray-600">{r.code}</span>
                </Title>
              </td>
              {[['Awal', side(r.opening)], ['Debit', formatRupiah(r.debit)], ['Kredit', formatRupiah(r.credit)]].map(([label, text]) => (
                <td key={label} className="text-sm text-gray-600 max-lg:order-last max-lg:col-span-2 max-lg:flex max-lg:justify-between lg:text-right">
                  <span className="lg:hidden">{label}</span>
                  <span className="whitespace-nowrap tabular-nums">{text}</span>
                </td>
              ))}
              <td className="text-right font-bold whitespace-nowrap tabular-nums">{side(r.closing)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Entries({ row, filter, args }) {
  const [page, setPage] = useState(0)
  const entries = useQuery(() => rpc('jurnal_umum', { ...args, id_akun: row.id, halaman: page }).then((data) => ({ data }), (error) => ({ error })), [page])
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <Button variant="soft" onClick={() => window.history.back()} aria-label="Kembali ke buku besar" className="px-3.5">
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Button>
        <div className="min-w-0">
          <h2 className="font-semibold break-words">
            {row.code} {row.name}
          </h2>
          <p className="text-xl font-bold tabular-nums">{side(row.closing)}</p>
          <p className="text-sm text-gray-600">
            {periodName(filter)}, saldo awal {side(row.opening)}
          </p>
        </div>
      </div>
      <QueryState query={entries} icon={BookOpen} empty="Tidak ada mutasi di periode ini">
        {(rows) => (
          <>
            <table className="data money enter">
              <thead>
                <tr>
                  <th>Transaksi</th>
                  <th className="text-right!">Debit</th>
                  <th className="text-right!">Kredit</th>
                  <th className="text-right!">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PAGE).map((e) => (
                  <tr key={`${e.sumber}${e.id_sumber}${e.tanggal}`}>
                    <td>
                      <EntryTitle entry={e} />
                    </td>
                    {[['Debit', e.debit], ['Kredit', e.kredit]].map(([label, amount]) => (
                      <td key={label} className={`text-right font-bold whitespace-nowrap tabular-nums ${amount ? '' : 'max-lg:hidden'}`}>
                        {amount > 0 && formatRupiah(amount)}
                        <span className="text-sm font-medium text-gray-600 lg:hidden"> {label[0]}</span>
                      </td>
                    ))}
                    <td className="flex justify-between text-sm text-gray-600 max-lg:order-last max-lg:col-span-2 lg:table-cell lg:text-right">
                      <span className="lg:hidden">Saldo</span>
                      <span className="whitespace-nowrap tabular-nums">{side(e.saldo)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={page} rows={rows} onChange={setPage} />
          </>
        )}
      </QueryState>
    </div>
  )
}

/** Description, number and date. Opens the document behind the entry, if it has one. */
export function EntryTitle({ entry: e }) {
  const href = sourceHref({ ...e, request: e.id_pengajuan })
  const text = (
    <>
      <span className="flex items-center gap-1 font-semibold">
        <span className="min-w-0 break-words">{e.keterangan ?? LEDGER_SOURCE[e.sumber]}</span>
        {href && <ChevronRight className="size-4 shrink-0 text-gray-500" aria-hidden="true" />}
      </span>
      <span className="block text-sm text-gray-600">{[formatDate(e.tanggal), LEDGER_SOURCE[e.sumber], e.nomor].filter(Boolean).join(' · ')}</span>
    </>
  )
  return href ? (
    <Link href={href} className="block min-w-0">
      {text}
    </Link>
  ) : (
    <div className="min-w-0">{text}</div>
  )
}
