'use client'
import { useState } from 'react'
import { Search, UserPlus, Users } from 'lucide-react'
import Badge from '@/components/badge'
import EmptyState from '@/components/empty-state'
import { Button, inputClass } from '@/components/form'
import QueryState from '@/components/query-state'
import { assignmentLabel, isCurrent } from '@/lib/access'
import { initials, today } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'
import AssignmentModal from './assignment-modal'
import UserModal from './user-modal'

export default function UserList() {
  const users = useQuery(() =>
    supabase
      .from('pengguna')
      .select('id, nama, email, no_hp, aktif, penugasan(id, peran, mulai, berakhir, id_divisi, id_unit, divisi(nama), unit(nama))')
      .order('aktif', { ascending: false })
      .order('nama'),
  )
  const divisions = useQuery(() => supabase.from('divisi').select('id, nama, aktif, unit(id, nama, aktif)').order('nama'))
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(null) // { userId } or { isNew: true }
  const [assignment, setAssignment] = useState(null)

  const user = users.data?.find((u) => u.id === open?.userId)
  const matches = (u) => `${u.nama} ${u.email}`.toLowerCase().includes(search.trim().toLowerCase())

  return (
    <div className="grid gap-4">
      <div className="flex gap-3">
        <div className="relative min-w-0 flex-1 lg:max-w-sm">
          <Search className="pointer-events-none absolute top-3.5 left-3.5 size-5 text-gray-600" aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Cari pengguna" placeholder="Cari" className={`${inputClass} pl-11`} />
        </div>
        <Button variant="accent" onClick={() => setOpen({ isNew: true })} className="lg:ml-auto">
          <UserPlus className="size-5" aria-hidden="true" />
          Tambah
        </Button>
      </div>

      <QueryState query={users} icon={Users} empty="Belum ada pengguna">
        {(rows) => {
          const shown = rows.filter(matches)
          if (!shown.length) return <EmptyState icon={Search} text="Tidak ditemukan" />
          return (
            <table className="data enter">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Peran</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => {
                  const current = u.penugasan.filter((a) => isCurrent(a, today()))
                  return (
                    <tr key={u.id}>
                      <td>
                        <button type="button" onClick={() => setOpen({ userId: u.id })} className="flex w-full items-center gap-3 text-left after:absolute after:inset-0">
                          <span className={`grid size-12 shrink-0 place-items-center rounded-full font-semibold ${u.aktif ? 'bg-utama text-white' : 'bg-gray-200 text-gray-700'}`}>
                            {initials(u.nama)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{u.nama}</span>
                            <span className="block truncate text-sm text-gray-600">{u.email}</span>
                          </span>
                        </button>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-2">
                          {current.length ? current.map((a) => <Badge key={a.id}>{assignmentLabel(a)}</Badge>) : <Badge tone="muted">Belum ada peran</Badge>}
                        </div>
                      </td>
                      <td className={u.aktif ? 'max-lg:hidden' : ''}>
                        <Badge tone={u.aktif ? 'good' : 'bad'}>{u.aktif ? 'Aktif' : 'Nonaktif'}</Badge>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )
        }}
      </QueryState>

      {(open?.isNew || user) && (
        <UserModal
          key={user?.id ?? 'new'}
          user={user}
          created={open.created}
          onClose={() => setOpen(null)}
          onSaved={users.reload}
          onCreated={(id) => {
            users.reload()
            setOpen({ userId: id, created: true })
          }}
          onAssignment={setAssignment}
        />
      )}
      {assignment && (
        <AssignmentModal
          user={user}
          assignment={assignment}
          divisions={divisions.data ?? []}
          onClose={() => setAssignment(null)}
          onSaved={() => {
            users.reload()
            setAssignment(null)
          }}
        />
      )}
    </div>
  )
}
