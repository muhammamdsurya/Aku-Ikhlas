'use client'
import { useState } from 'react'
import { Check, ClipboardCheck, X } from 'lucide-react'
import { Card, Facts, Pair } from '@/components/detail'
import { Button, Notice } from '@/components/form'
import FundCheck from '@/components/fund-check'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { ownerLabel } from '@/lib/access'
import { formatRupiah } from '@/lib/format'
import { rpc } from '@/lib/rpc'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

const SIDE = 'nama, id_divisi, id_unit, divisi(nama), unit(nama)'

/** Allocations waiting for ketua (FR-5.6). The own proposals are left out (AK-6). */
export default function AllocationQueue({ onChange }) {
  const { user } = useSession()
  const allocations = useQuery(() =>
    supabase
      .from('alokasi_dana')
      .select(
        `id, nilai, alasan, id_jenis_dana, id_program_asal, jenis_dana(nama), asal:rekening!id_rekening_asal(${SIDE}), tujuan:rekening!id_rekening_tujuan(${SIDE}), program_asal:program!id_program_asal(nama), program_tujuan:program!id_program_tujuan(nama)`,
      )
      .eq('status', 'menunggu_ketua')
      .neq('dibuat_oleh', user.id)
      .order('dibuat_pada')
      .limit(25),
  )
  const done = () => {
    allocations.reload()
    onChange()
  }
  return (
    <QueryState query={allocations} icon={ClipboardCheck} empty="Tidak ada yang menunggu">
      {(rows) => (
        <ul className="enter grid items-start gap-4 lg:grid-cols-2">
          {rows.map((a) => (
            <li key={a.id}>
              <Card>
                <div>
                  <p className="font-semibold break-words">{a.alasan}</p>
                  <p className="text-2xl font-bold tabular-nums">{formatRupiah(a.nilai)}</p>
                </div>
                <Facts
                  items={[
                    ['Dari', `${ownerLabel(a.asal.divisi, a.asal.unit)}, ${a.asal.nama}`],
                    ['Program asal', a.program_asal?.nama],
                    ['Ke', `${ownerLabel(a.tujuan.divisi, a.tujuan.unit)}, ${a.tujuan.nama}`],
                    ['Program tujuan', a.program_tujuan?.nama],
                    ['Jenis dana', a.jenis_dana.nama],
                  ]}
                />
                <FundCheck request={{ id_divisi: a.asal.id_divisi, id_unit: a.asal.id_unit, id_jenis_dana: a.id_jenis_dana, id_program: a.id_program_asal }} value={a.nilai} />
                <DecideAllocation id={a.id} onDone={done} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  )
}

function DecideAllocation({ id, onDone }) {
  const [{ busy, error }, run] = useAction()
  const decide = (hasil) =>
    run(async () => {
      await rpc('putuskan_alokasi', { id, hasil })
      onDone()
    })
  return (
    <>
      <Notice>{error}</Notice>
      <Pair>
        <Button needsOnline variant="danger" disabled={busy} onClick={() => decide('tolak')}>
          <X className="size-5" aria-hidden="true" />
          Tolak
        </Button>
        <Button needsOnline busy={busy} onClick={() => decide('setuju')}>
          <Check className="size-5" aria-hidden="true" />
          Setuju
        </Button>
      </Pair>
    </>
  )
}
