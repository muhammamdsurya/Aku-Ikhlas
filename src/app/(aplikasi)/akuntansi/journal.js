'use client'
import { useState } from 'react'
import { BookOpen, Plus, Undo2 } from 'lucide-react'
import { Button } from '@/components/form'
import Pager, { PAGE } from '@/components/pager'
import QueryState from '@/components/query-state'
import ReasonModal from '@/components/reason-modal'
import { useSession } from '@/components/session-provider'
import { formatRupiah } from '@/lib/format'
import { rpc } from '@/lib/rpc'
import { useQuery } from '@/lib/use-query'
import JournalModal from './journal-modal'
import { EntryTitle } from './ledger'

/** Every journal of the period, made by the app or by Bendahara. */
export default function Journal({ args, divisions }) {
  const { roles } = useSession()
  const treasurer = roles.includes('bendahara')
  const [page, setPage] = useState(0)
  const [modal, setModal] = useState()
  const entries = useQuery(() => rpc('jurnal_umum', { ...args, halaman: page }).then((data) => ({ data }), (error) => ({ error })), [page])
  const done = () => {
    setModal(null)
    entries.reload()
  }
  return (
    <div className="grid grid-cols-1 gap-4">
      {treasurer && divisions && (
        <Button needsOnline onClick={() => setModal({})} className="sm:justify-self-start">
          <Plus className="size-5" aria-hidden="true" />
          Jurnal penyesuaian
        </Button>
      )}
      <QueryState query={entries} icon={BookOpen} empty="Belum ada jurnal di periode ini">
        {(rows) => (
          <>
            <ul className="enter grid items-start gap-3 lg:grid-cols-2">
              {rows.slice(0, PAGE).map((e) => (
                <li key={`${e.sumber}${e.id_sumber}${e.tanggal}`} className="grid min-w-0 gap-3 rounded-kartu bg-white p-4 shadow-kartu">
                  <EntryTitle entry={e} />
                  <ul className="grid gap-1.5 border-t border-gray-100 pt-3 text-sm">
                    {e.rincian.map((r, i) => (
                      <li key={i} className={`flex justify-between gap-3 ${r.kredit ? 'pl-5' : ''}`}>
                        <span className="min-w-0 break-words">{r.nama}</span>
                        <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">
                          {formatRupiah(r.debit || r.kredit)} <span className="font-medium text-gray-600">{r.debit ? 'D' : 'K'}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {treasurer && e.bisa_dibalik && (
                    <Button needsOnline variant="plain" onClick={() => setModal({ reverse: e })} className="justify-self-end">
                      <Undo2 className="size-5" aria-hidden="true" />
                      Balikkan
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <Pager page={page} rows={rows} onChange={setPage} />
          </>
        )}
      </QueryState>
      {modal?.reverse && (
        <ReasonModal title={`Balikkan ${modal.reverse.nomor}`} button="Balikkan jurnal" action={(alasan) => rpc('balikkan_jurnal', { id: modal.reverse.id_sumber, alasan }).then(done)} onClose={() => setModal(null)} />
      )}
      {modal && !modal.reverse && <JournalModal divisions={divisions} owner={args} onClose={() => setModal(null)} onSaved={done} />}
    </div>
  )
}
