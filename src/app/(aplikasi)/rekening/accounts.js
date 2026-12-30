'use client'
import Link from '@/components/link'
import { useState } from 'react'
import { ArrowLeftRight, HandCoins, Landmark } from 'lucide-react'
import Badge from '@/components/badge'
import { Button } from '@/components/form'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { ownerLabel } from '@/lib/access'
import { formatDate, formatRupiah } from '@/lib/format'
import { groupBy } from '@/lib/group'
import { ACCOUNT_KIND, ALLOCATION_STATUS } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'
import AllocateModal from './allocate-modal'
import MoveModal from './move-modal'

const sum = (rows) => rows.reduce((total, a) => total + a.saldo, 0)
const SIDE = 'nama, divisi(nama), unit(nama)'

/** FR-5.7: balance per account, subtotal per division, total. RLS limits the rows. */
export default function Accounts() {
  const { scope, roles } = useSession()
  const [open, setOpen] = useState('')
  const accounts = useQuery(() => {
    const query = supabase.from('saldo_rekening_kini').select('id, nama, jenis, nama_bank, saldo, pagu, aktif, id_divisi, divisi(nama), unit(nama)').order('nama')
    return scope.divisionId ? query.eq('id_divisi', scope.divisionId) : query
  }, [scope.id])
  const seesAll = ['ketua', 'bendahara', 'pengawas'].some((r) => scope.roles.includes(r))
  const allocations = useQuery(
    async () =>
      seesAll
        ? supabase
            .from('alokasi_dana')
            .select(`id, nilai, alasan, status, dibuat_pada, jenis_dana(nama), asal:rekening!id_rekening_asal(${SIDE}), tujuan:rekening!id_rekening_tujuan(${SIDE})`)
            .order('dibuat_pada', { ascending: false })
            .limit(10)
        : { data: [] },
    [scope.id],
  )
  const saved = () => {
    setOpen('')
    accounts.reload()
    allocations.reload()
  }
  return (
    <div className="grid gap-4">
      <QueryState query={accounts} icon={Landmark} empty="Belum ada rekening">
        {(all) => {
          const rows = all.filter((a) => a.aktif || a.saldo)
          const groups = groupBy(rows, (a) => a.divisi.nama).sort(([a], [b]) => a.localeCompare(b))
          return (
            <div className="enter grid gap-4">
              <section className="pattern rounded-kartu p-5 text-white shadow-kartu">
                <p className="text-sm font-medium text-white/85">{scope.divisionId ? 'Total saldo' : 'Total yayasan'}</p>
                <p className="text-[1.75rem] leading-tight font-bold tracking-tight break-words tabular-nums sm:text-4xl">{formatRupiah(sum(rows))}</p>
              </section>
              {roles.includes('bendahara') && (
                <div className="grid grid-cols-2 gap-3 *:px-2">
                  <Button variant="accent" onClick={() => setOpen('move')}>
                    <ArrowLeftRight className="size-5" aria-hidden="true" />
                    Pindah kas
                  </Button>
                  <Button onClick={() => setOpen('allocate')}>
                    <HandCoins className="size-5" aria-hidden="true" />
                    Alokasi
                  </Button>
                </div>
              )}
              {groups.map(([name, group]) => (
                <section key={name} className="grid gap-3">
                  <h2 className="flex flex-wrap items-baseline justify-between gap-x-4 px-1">
                    <span className="font-semibold">{name}</span>
                    {groups.length > 1 && <span className="font-semibold text-utama tabular-nums">{formatRupiah(sum(group))}</span>}
                  </h2>
                  <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {group.map((a) => (
                      <AccountTile key={a.id} account={a} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )
        }}
      </QueryState>
      {allocations.data?.length > 0 && (
        <section className="grid gap-3">
          <h2 className="px-1 font-semibold">Alokasi dana</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {allocations.data.map((a) => (
              <li key={a.id} className="grid content-start gap-2 rounded-kartu bg-white p-4 shadow-kartu">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <b className="tabular-nums">{formatRupiah(a.nilai)}</b>
                  <Badge tone={ALLOCATION_STATUS[a.status][0]}>{ALLOCATION_STATUS[a.status][1]}</Badge>
                </div>
                <p className="text-sm font-medium break-words">
                  {ownerLabel(a.asal.divisi, a.asal.unit)} ke {ownerLabel(a.tujuan.divisi, a.tujuan.unit)}
                </p>
                <p className="text-sm break-words text-gray-600">
                  {a.jenis_dana.nama} · {formatDate(a.dibuat_pada)} · {a.alasan}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {open === 'move' && <MoveModal onClose={() => setOpen('')} onSaved={saved} />}
      {open === 'allocate' && <AllocateModal onClose={() => setOpen('')} onSaved={saved} />}
    </div>
  )
}

function AccountTile({ account: a }) {
  const [kind, Icon] = ACCOUNT_KIND[a.jenis]
  return (
    <li className="relative grid grid-cols-[auto_1fr] items-center gap-4 rounded-kartu bg-white p-4 shadow-kartu transition-shadow duration-200 hover:shadow-lg">
      <span className="grid size-12 place-items-center rounded-full bg-utama-muda text-utama-gelap">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <Link href={`/rekening/detail?id=${a.id}`} className="block min-w-0 after:absolute after:inset-0 after:rounded-kartu">
        <span className="block font-medium break-words">{a.nama}</span>
        <span className="block text-lg leading-snug font-bold break-words tabular-nums">{formatRupiah(a.saldo)}</span>
        <span className="block text-sm text-gray-600">{[a.unit?.nama, a.nama_bank ?? kind, !a.aktif && 'Nonaktif'].filter(Boolean).join(' · ')}</span>
      </Link>
    </li>
  )
}
