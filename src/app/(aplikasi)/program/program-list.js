'use client'
import Link from '@/components/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CalendarDays, Plus, Target } from 'lucide-react'
import Badge from '@/components/badge'
import { Button } from '@/components/form'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { inScope, leads, ownerLabel } from '@/lib/access'
import { formatDate, formatRupiah } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'
import ProgramModal from './program-modal'

export default function ProgramList() {
  const router = useRouter()
  const { scope, scopes, roles } = useSession()
  const programs = useQuery(() => {
    const query = supabase.from('program').select('id, nama, mulai, selesai, target, status, divisi(nama), unit(nama)').order('status').order('selesai', { ascending: false })
    return scope.programId ? query.eq('id', scope.programId) : inScope(query, scope)
  }, [scope.id])
  const divisions = useQuery(() => supabase.from('divisi').select('id, nama, unit(id, nama, aktif)').eq('aktif', true).order('nama'))
  const [adding, setAdding] = useState(false)
  const mine = divisions.data?.filter((d) => roles.includes('bendahara') || leads(scopes, d.id)) ?? []

  return (
    <div className="grid gap-4">
      {mine.length > 0 && (
        <Button variant="accent" onClick={() => setAdding(true)} className="justify-self-end">
          <Plus className="size-5" aria-hidden="true" />
          Tambah program
        </Button>
      )}
      <QueryState query={programs} icon={Target} empty="Belum ada program">
        {(rows) => (
          <ul className="enter grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/program/detail?id=${p.id}`}
                  className="grid h-full content-between gap-4 rounded-kartu bg-white p-4 shadow-kartu transition duration-200 hover:-translate-y-0.5"
                >
                  <span className="flex items-start gap-3">
                    <span className={`grid size-12 shrink-0 place-items-center rounded-kartu ${p.status === 'berjalan' ? 'pattern text-white' : 'bg-gray-200 text-gray-700'}`}>
                      <Target className="size-6" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold break-words">{p.nama}</span>
                      <span className="block text-sm text-gray-600">{ownerLabel(p.divisi, p.unit)}</span>
                    </span>
                    {p.status === 'ditutup' && <Badge tone="muted">Ditutup</Badge>}
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="size-4" aria-hidden="true" />
                      {formatDate(p.selesai)}
                    </span>
                    {p.target && <span className="font-semibold text-teks tabular-nums">{formatRupiah(p.target)}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {adding && <ProgramModal divisions={mine} onClose={() => setAdding(false)} onSaved={(id) => router.push(`/program/detail?id=${id}`)} />}
    </div>
  )
}
