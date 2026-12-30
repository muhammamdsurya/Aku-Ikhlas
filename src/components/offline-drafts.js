'use client'
import { useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Pencil, Send, Trash2 } from 'lucide-react'
import { sendDraft, removeDraft, useDrafts } from '@/lib/draf-offline'
import { formatDate, formatRupiah } from '@/lib/format'
import { useOnline } from '@/lib/online'
import { RECEIPT_KIND } from '@/lib/status'
import { useAction } from '@/lib/use-action'
import { Button, Modal, Notice } from './form'
import Link from './link'
import { useSession } from './session-provider'

/** title, amount, date */
const describe = {
  penerimaan: ({ data }) => [
    RECEIPT_KIND[data.jenis][0],
    data.jenis === 'kotak_infaq' ? Object.entries(data.pecahan).reduce((sum, [note, n]) => sum + note * n, 0) : data.nilai,
    data.tanggal,
  ],
  pengajuan: ({ data, items }) => [data.keperluan, items.reduce((sum, i) => sum + i.jumlah * i.harga_satuan, 0), data.tanggal_dibutuhkan],
}

/** Drafts that wait on this phone (PW-3). Without `kind`, both forms. */
export default function OfflineDrafts({ kind, onSent }) {
  const { user } = useSession()
  const drafts = useDrafts(user.id).filter((d) => !kind || d.kind === kind)
  const [doubt, setDoubt] = useState(null)
  if (!drafts.length && !doubt) return null
  return (
    <section aria-labelledby="unsent" className="grid gap-3 rounded-kartu border-2 border-dashed border-aksen bg-white p-4">
      <h2 id="unsent" className="font-semibold">
        Belum terkirim
      </h2>
      {doubt && (
        <Notice>
          Mungkin sudah pernah dicatat.{' '}
          <Link href={`/penerimaan/detail?id=${doubt}`} className="font-semibold underline">
            Periksa
          </Link>
        </Notice>
      )}
      <ul className="grid gap-3">
        {drafts.map((d) => (
          <Draft
            key={d.id}
            draft={d}
            onSent={(saved) => {
              if (saved.dugaan_ganda && saved.status === 'draf') setDoubt(saved.id)
              onSent?.()
            }}
          />
        ))}
      </ul>
    </section>
  )
}

function Draft({ draft, onSent }) {
  const online = useOnline()
  const [{ busy, error }, run] = useAction()
  const [removing, setRemoving] = useState(false)
  const [title, amount, date] = describe[draft.kind](draft)
  const Icon = draft.kind === 'penerimaan' ? ArrowDownLeft : ArrowUpRight
  return (
    <li className="grid gap-3 rounded-kartu bg-latar p-3">
      <div className="flex items-center gap-3">
        <Icon className="size-5 shrink-0 text-utama" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words">{title}</p>
          <p className="text-sm text-gray-600">{formatDate(date)}</p>
        </div>
        <b className="whitespace-nowrap tabular-nums">{formatRupiah(amount ?? 0)}</b>
      </div>
      <Notice>{error}</Notice>
      <div className="flex gap-2">
        <Button variant="danger" disabled={busy} onClick={() => setRemoving(true)} aria-label="Hapus draf" className="px-3.5">
          <Trash2 className="size-5" aria-hidden="true" />
        </Button>
        <Link href={`/${draft.kind}/baru?draf=${draft.id}`} aria-label="Ubah draf" className="grid min-h-12 place-items-center rounded-tombol bg-utama-muda px-3.5 text-utama-gelap">
          <Pencil className="size-5" aria-hidden="true" />
        </Link>
        <Button
          variant="accent"
          busy={busy}
          disabled={!online}
          className="flex-1"
          onClick={() =>
            run(async () => {
              const saved = await sendDraft(draft)
              if (saved) onSent(saved)
            })
          }
        >
          {!busy && <Send className="size-5" aria-hidden="true" />}
          {online ? 'Kirim' : 'Offline'}
        </Button>
      </div>
      {removing && (
        <Modal title="Hapus draf?" onClose={() => setRemoving(false)}>
          <p>{title} belum pernah terkirim dan akan hilang.</p>
          <Button variant="danger" onClick={() => removeDraft(draft.id)}>
            Hapus
          </Button>
        </Modal>
      )}
    </li>
  )
}
