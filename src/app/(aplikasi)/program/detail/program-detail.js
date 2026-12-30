'use client'
import { useState } from 'react'
import { Lock, Pencil, SearchX, UsersRound } from 'lucide-react'
import Badge from '@/components/badge'
import { Button, Notice } from '@/components/form'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { isCurrent, leads, ownerLabel } from '@/lib/access'
import { formatDate, formatRupiah, initials, today } from '@/lib/format'
import { dbMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'
import { useIdParam } from '@/lib/use-id-param'
import { useQuery } from '@/lib/use-query'
import ProgramModal from '../program-modal'
import CommitteeModal from './committee-modal'

export default function ProgramDetail() {
  const id = useIdParam()
  const { scopes, roles } = useSession()
  const program = useQuery(
    () =>
      supabase
        .from('program')
        .select('id, nama, id_divisi, id_unit, target, mulai, selesai, status, penanggung_jawab, divisi(id, nama, unit(id, nama, aktif)), unit(nama), penugasan(id, id_pengguna, mulai, berakhir)')
        .eq('id', id),
    [id],
  )
  const people = useQuery(() => supabase.from('nama_pengguna').select('id, nama'))
  const names = Object.fromEntries(people.data?.map((p) => [p.id, p.nama]) ?? [])
  const [open, setOpen] = useState(null)
  const [error, setError] = useState('')
  const saved = () => {
    program.reload()
    setOpen(null)
  }
  async function closeProgram() {
    if (!confirm('Tutup program ini? Program tidak bisa dibuka lagi.')) return
    setOpen('closing')
    const { error } = await supabase.rpc('tutup_program', { id })
    setError(error ? dbMessage(error) : '')
    saved()
  }

  return (
    <QueryState query={program} icon={SearchX} empty="Data tidak ditemukan">
      {([p]) => {
        const manage = p.status === 'berjalan' && (roles.includes('bendahara') || leads(scopes, p.id_divisi))
        const members = p.penugasan.filter((a) => isCurrent(a, today()))
        return (
          <div className="enter grid gap-4 lg:grid-cols-2 lg:items-start">
            <section className="grid gap-5 rounded-kartu bg-white p-5 shadow-kartu">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold break-words">{p.nama}</h2>
                  <p className="text-sm text-gray-600">{ownerLabel(p.divisi, p.unit)}</p>
                </div>
                <Badge tone={p.status === 'berjalan' ? 'good' : 'muted'}>{p.status === 'berjalan' ? 'Berjalan' : 'Ditutup'}</Badge>
              </div>
              <dl className="grid gap-3 text-sm *:flex *:justify-between *:gap-4 [&_dd]:text-right [&_dd]:font-semibold [&_dt]:text-gray-600">
                <div>
                  <dt>Waktu</dt>
                  <dd>
                    {formatDate(p.mulai)} sampai {formatDate(p.selesai)}
                  </dd>
                </div>
                {p.target && (
                  <div>
                    <dt>Target</dt>
                    <dd className="tabular-nums">{formatRupiah(p.target)}</dd>
                  </div>
                )}
                {p.penanggung_jawab && (
                  <div>
                    <dt>Penanggung jawab</dt>
                    <dd>{names[p.penanggung_jawab]}</dd>
                  </div>
                )}
              </dl>
              <Notice>{error}</Notice>
              {manage && (
                <div className="grid grid-cols-2 gap-3">
                  <Button variant="soft" onClick={() => setOpen('edit')}>
                    <Pencil className="size-5" aria-hidden="true" />
                    Ubah
                  </Button>
                  <Button variant="danger" busy={open === 'closing'} onClick={closeProgram}>
                    <Lock className="size-5" aria-hidden="true" />
                    Tutup
                  </Button>
                </div>
              )}
            </section>

            {(manage || members.length > 0) && (
              <section className="grid gap-4 rounded-kartu bg-white p-5 shadow-kartu">
                <h2 className="text-lg font-semibold">Panitia</h2>
                {!members.length && <p className="text-sm text-gray-600">Belum ada panitia</p>}
                <ul className="grid gap-3">
                  {members.map((m) => (
                    <li key={m.id} className="flex items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-utama text-sm font-semibold text-white">{initials(names[m.id_pengguna] ?? '')}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{names[m.id_pengguna]}</span>
                      {m.berakhir && <span className="shrink-0 text-sm text-gray-600">{formatDate(m.berakhir)}</span>}
                    </li>
                  ))}
                </ul>
                {manage && (
                  <Button variant="soft" onClick={() => setOpen('committee')}>
                    <UsersRound className="size-5" aria-hidden="true" />
                    Atur panitia
                  </Button>
                )}
              </section>
            )}

            {open === 'edit' && <ProgramModal program={p} divisions={[p.divisi]} onClose={() => setOpen(null)} onSaved={saved} />}
            {open === 'committee' && <CommitteeModal programId={p.id} members={members} onClose={() => setOpen(null)} onSaved={saved} />}
          </div>
        )
      }}
    </QueryState>
  )
}
