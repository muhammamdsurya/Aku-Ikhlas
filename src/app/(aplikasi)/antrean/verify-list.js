'use client'
import Link from '@/components/link'
import { useState } from 'react'
import { Check, ClipboardCheck, Undo2 } from 'lucide-react'
import Attachments from '@/components/attachments'
import { Card, Facts, Pair } from '@/components/detail'
import { Button, Notice } from '@/components/form'
import QueryState from '@/components/query-state'
import ReasonModal from '@/components/reason-modal'
import { ownerLabel } from '@/lib/access'
import { formatDate, formatRupiah } from '@/lib/format'
import { rpc } from '@/lib/rpc'
import { PAYMENT, donorName, hasDonor, receiptTitle } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

/** FR-3.6: proof and decision on one screen, oldest first. */
export default function VerifyList({ onChange }) {
  const receipts = useQuery(() =>
    supabase
      .from('penerimaan')
      .select('id, jenis, tanggal, nilai, cara_bayar, nama_donatur, keterangan, divisi(nama), unit(nama), program(nama), jenis_dana(nama), kategori(nama), rekening(nama), hitung_kotak_infaq(saksi_1, saksi_2), pembuat:nama_pengguna!dibuat_oleh(nama)')
      .eq('status', 'menunggu_verifikasi')
      .order('dibuat_pada')
      .limit(25),
  )
  const done = () => {
    receipts.reload()
    onChange()
  }
  return (
    <QueryState query={receipts} icon={ClipboardCheck} empty="Tidak ada yang menunggu">
      {(rows) => (
        <ul className="enter grid items-start gap-4 lg:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <VerifyCard receipt={r} onDone={done} />
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  )
}

function VerifyCard({ receipt: r, onDone }) {
  const [{ busy, error }, run] = useAction()
  const [returning, setReturning] = useState(false)
  const count = r.hitung_kotak_infaq
  return (
    <Card>
      <div>
        <Link href={`/penerimaan/detail?id=${r.id}`} className="font-semibold text-utama underline-offset-4 hover:underline">
          {receiptTitle(r)}
        </Link>
        <p className="text-2xl font-bold tabular-nums">{formatRupiah(r.nilai)}</p>
      </div>
      <Attachments source="penerimaan" id={r.id} empty={['transfer', 'qris'].includes(r.cara_bayar) ? 'Belum ada bukti' : undefined} />
      <Facts
        items={[
          ['Tanggal', formatDate(r.tanggal)],
          ['Donatur', hasDonor(r) && donorName(r)],
          ['Divisi', ownerLabel(r.divisi, r.unit)],
          ['Program', r.program?.nama],
          ['Jenis dana', r.jenis_dana?.nama],
          ['Masuk ke', r.rekening && [r.rekening.nama, PAYMENT[r.cara_bayar]].filter(Boolean).join(', ')],
          ['Saksi', count && [count.saksi_1, count.saksi_2].filter(Boolean).join(', ')],
          ['Keterangan', r.keterangan],
          ['Dicatat oleh', r.pembuat?.nama],
        ]}
      />
      <Notice>{error}</Notice>
      <Pair>
        <Button needsOnline variant="soft" disabled={busy} onClick={() => setReturning(true)}>
          <Undo2 className="size-5" aria-hidden="true" />
          Kembalikan
        </Button>
        <Button needsOnline busy={busy} onClick={() => run(async () => (await rpc('verifikasi_penerimaan', { id: r.id }), onDone()))}>
          <Check className="size-5" aria-hidden="true" />
          Verifikasi
        </Button>
      </Pair>
      {returning && (
        <ReasonModal
          title="Kembalikan"
          button="Kembalikan"
          onClose={() => setReturning(false)}
          action={async (alasan) => {
            await rpc('kembalikan_penerimaan', { id: r.id, alasan })
            onDone()
          }}
        />
      )}
    </Card>
  )
}
