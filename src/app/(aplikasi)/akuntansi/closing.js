'use client'
import { useState } from 'react'
import { CircleAlert, CircleCheck, Lock, LockOpen } from 'lucide-react'
import Badge from '@/components/badge'
import { Button, Modal, Notice } from '@/components/form'
import QueryState from '@/components/query-state'
import ReasonModal from '@/components/reason-modal'
import { useSession } from '@/components/session-provider'
import { rpc } from '@/lib/rpc'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

/** Bendahara closes a finished year, Ketua opens the last closed one. */
export default function Closing({ year, closedUntil, onDone }) {
  const { roles } = useSession()
  const [modal, setModal] = useState()
  const closed = closedUntil >= `${year}-12-31`
  const last = closedUntil === `${year}-12-31`
  const Icon = closed ? Lock : LockOpen
  const done = () => {
    setModal(null)
    onDone()
  }
  return (
    <section aria-label="Tutup buku" className="flex flex-wrap items-center gap-3 rounded-kartu bg-white p-4 shadow-kartu">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-utama-muda text-utama-gelap">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <p className="font-semibold">Buku {year}</p>
      <Badge tone={closed ? 'good' : 'wait'}>{closed ? 'Ditutup' : 'Belum ditutup'}</Badge>
      {!closed && roles.includes('bendahara') && (
        <Button needsOnline onClick={() => setModal('close')} className="ml-auto max-sm:w-full">
          Tutup buku
        </Button>
      )}
      {last && roles.includes('ketua') && (
        <Button needsOnline variant="plain" onClick={() => setModal('open')} className="ml-auto max-sm:w-full">
          Buka lagi
        </Button>
      )}
      {modal === 'close' && <CloseModal year={year} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'open' && (
        <ReasonModal title={`Buka buku ${year}`} button="Buka lagi" action={(alasan) => rpc('buka_buku', { tahun: year, alasan }).then(done)} onClose={() => setModal(null)} />
      )}
    </section>
  )
}

const CHECKS = [['menunggu', 'Uang masuk menunggu verifikasi'], ['rekonsiliasi', 'Bank belum direkonsiliasi sampai Desember'], ['uang_muka', 'Uang muka belum LPJ']]

function CloseModal({ year, onClose, onDone }) {
  const [{ busy, error }, run] = useAction()
  const open = useQuery(() => rpc('periksa_buku', { tahun: year }).then((data) => ({ data: [data] }), (error) => ({ error })))
  return (
    <Modal title={`Tutup buku ${year}`} onClose={onClose}>
      <QueryState query={open}>
        {([counts]) => (
          <>
            <ul className="grid gap-3">
              {CHECKS.map(([key, label]) => {
                const Icon = counts[key] ? CircleAlert : CircleCheck
                return (
                  <li key={key} className="flex items-center gap-3 text-sm font-medium">
                    <Icon className={`size-5 shrink-0 ${counts[key] ? 'text-aksen-tombol' : 'text-utama'}`} aria-hidden="true" />
                    <span className="flex-1">{label}</span>
                    <b className="tabular-nums">{counts[key]}</b>
                  </li>
                )
              })}
            </ul>
            <Notice>{error || (counts.menunggu > 0 && 'Verifikasi atau kembalikan uang masuk dulu.')}</Notice>
            <p className="text-sm text-gray-600">Setelah ditutup, transaksi bertanggal sampai 31 Desember {year} tidak bisa ditambah.</p>
            <Button needsOnline busy={busy} disabled={counts.menunggu > 0} onClick={() => run(() => rpc('tutup_buku', { tahun: year }).then(onDone))}>
              Tutup buku {year}
            </Button>
          </>
        )}
      </QueryState>
    </Modal>
  )
}
