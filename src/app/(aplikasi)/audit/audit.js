'use client'
import { useState } from 'react'
import { ChevronDown, FileSearch } from 'lucide-react'
import Badge from '@/components/badge'
import { Field } from '@/components/form'
import Link from '@/components/link'
import Pager, { PAGE, pageRange } from '@/components/pager'
import QueryState from '@/components/query-state'
import { auditChanges } from '@/lib/audit'
import { formatDateTime, today } from '@/lib/format'
import { AUDIT_ACTION, AUDIT_TABLE } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

/** FR-7.3, for ketua and pengawas (RLS). */
export default function Audit() {
  const [filter, setFilter] = useState({ user: '', from: '', to: '', table: '' })
  const [page, setPage] = useState(0)
  const people = useQuery(() => supabase.from('nama_pengguna').select('id, nama').order('nama'))
  const names = Object.fromEntries(people.data?.map((p) => [p.id, p.nama]) ?? [])
  const rows = useQuery(() => {
    let query = supabase.from('jejak_audit').select('id, pada, tindakan, tabel, id_baris, id_pengguna, nilai_lama, nilai_baru').order('pada', { ascending: false }).order('id')
    if (filter.user) query = query.eq('id_pengguna', filter.user)
    if (filter.from) query = query.gte('pada', `${filter.from}T00:00:00+07:00`)
    if (filter.to) query = query.lte('pada', `${filter.to}T23:59:59.999999+07:00`)
    if (filter.table) query = filter.table === 'none' ? query.is('tabel', null) : query.eq('tabel', filter.table)
    return pageRange(query, page)
  }, [JSON.stringify(filter), page])
  const set = (key) => (e) => {
    setFilter({ ...filter, [key]: e.target.value })
    setPage(0)
  }
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Field label="Pengguna">
          <select value={filter.user} onChange={set('user')}>
            <option value="">Semua</option>
            {people.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nama}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Data">
          <select value={filter.table} onChange={set('table')}>
            <option value="">Semua</option>
            <option value="none">Masuk dan ekspor</option>
            {Object.entries(AUDIT_TABLE).map(([table, label]) => (
              <option key={table} value={table}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Dari">
          <input type="date" value={filter.from} max={filter.to || today()} onChange={set('from')} className="min-w-0" />
        </Field>
        <Field label="Sampai">
          <input type="date" value={filter.to} min={filter.from} max={today()} onChange={set('to')} className="min-w-0" />
        </Field>
      </div>
      <QueryState query={rows} icon={FileSearch} empty="Tidak ada jejak">
        {(list) => (
          <>
            <ul className="enter grid gap-3">
              {list.slice(0, PAGE).map((row) => (
                <Entry key={row.id} row={row} names={names} />
              ))}
            </ul>
            <Pager page={page} rows={list} onChange={setPage} />
          </>
        )}
      </QueryState>
    </div>
  )
}

const PAGES = { penerimaan: '/penerimaan/detail?id=', pengajuan: '/pengajuan/detail?id=', program: '/program/detail?id=' }

function Entry({ row, names }) {
  const [tone, action] = AUDIT_ACTION[row.tindakan] ?? ['muted', row.tindakan]
  const changes = auditChanges(row, names)
  const href = PAGES[row.tabel] && row.tindakan !== 'hapus' && PAGES[row.tabel] + row.id_baris
  return (
    <li className="rounded-kartu bg-white shadow-kartu">
      <details className="group">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="font-semibold break-words">{AUDIT_TABLE[row.tabel] ?? row.nilai_baru?.email ?? row.nilai_baru?.berkas ?? 'Aplikasi'}</span>
            <span className="text-sm break-words text-gray-600">
              {names[row.id_pengguna] ?? (row.id_pengguna ? 'Pengguna' : 'Sistem')} · {formatDateTime(row.pada)}
            </span>
          </span>
          <Badge tone={tone}>{action}</Badge>
          <ChevronDown className="size-5 shrink-0 text-gray-500 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="grid gap-3 border-t border-gray-100 p-4 text-sm">
          {changes.map(([field, before, after]) => (
            <div key={field} className="grid gap-0.5 sm:grid-cols-[12rem_1fr]">
              <span className="text-gray-600 first-letter:uppercase">{field}</span>
              <span className="min-w-0 break-words">
                {before !== null && <del className="mr-2 text-bahaya">{before}</del>}
                {after !== null && <ins className="font-semibold text-utama-gelap no-underline">{after}</ins>}
              </span>
            </div>
          ))}
          {!changes.length && <p className="text-gray-600">Tidak ada rincian</p>}
          {href && (
            <Link href={href} className="inline-flex min-h-12 items-center justify-self-start font-semibold text-utama">
              Buka
            </Link>
          )}
        </div>
      </details>
    </li>
  )
}
