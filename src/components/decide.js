'use client'
import { useState } from 'react'
import { Check, Undo2, X } from 'lucide-react'
import { rpc } from '@/lib/rpc'
import { useAction } from '@/lib/use-action'
import { Pair } from './detail'
import { Button, Notice } from './form'
import ReasonModal from './reason-modal'

/** Approve, return or reject one request (FR-4.4). */
export default function Decide({ id, onDone }) {
  const [{ busy, error }, run] = useAction()
  const [open, setOpen] = useState(null)
  const decide = async (hasil, catatan) => {
    await rpc('putuskan_pengajuan', { id, hasil, catatan })
    setOpen(null)
    onDone()
  }
  return (
    <>
      <Notice>{error}</Notice>
      <Pair>
        <Button needsOnline variant="soft" disabled={busy} onClick={() => setOpen('kembalikan')}>
          <Undo2 className="size-5" aria-hidden="true" />
          Kembalikan
        </Button>
        <Button needsOnline busy={busy} onClick={() => run(() => decide('setuju'))}>
          <Check className="size-5" aria-hidden="true" />
          Setuju
        </Button>
      </Pair>
      <Button needsOnline variant="danger" disabled={busy} onClick={() => setOpen('tolak')} className="-my-2">
        <X className="size-5" aria-hidden="true" />
        Tolak
      </Button>
      {open && (
        <ReasonModal
          title={open === 'tolak' ? 'Tolak pengajuan' : 'Kembalikan pengajuan'}
          button={open === 'tolak' ? 'Tolak' : 'Kembalikan'}
          action={(note) => decide(open, note)}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
