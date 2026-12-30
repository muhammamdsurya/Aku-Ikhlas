'use client'
import { Modal, Notice } from '@/components/form'
import { formatDate, formatRupiah } from '@/lib/format'
import { must, rpc } from '@/lib/rpc'
import { LEDGER_SOURCE } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

/** Ledger rows with the same amount that no bank line uses yet, nearest date first. */
async function candidates(line) {
  const rows = await must(
    supabase.from('mutasi_kas').select('id, tanggal, nilai, sumber, keterangan').eq('id_rekening', line.id_rekening).eq('nilai', line.nilai).order('tanggal', { ascending: false }).limit(100),
  )
  const used = rows.length ? await must(supabase.from('mutasi_bank_impor').select('id_mutasi_kas').in('id_mutasi_kas', rows.map((m) => m.id))) : []
  const away = (m) => Math.abs(new Date(m.tanggal) - new Date(line.tanggal))
  return rows.filter((m) => !used.some((u) => u.id_mutasi_kas === m.id)).sort((a, b) => away(a) - away(b))
}

export default function MatchModal({ line, onClose, onSaved }) {
  const list = useQuery(() => candidates(line).then((data) => ({ data }), (error) => ({ error })))
  const [{ busy, error }, run] = useAction()
  const choose = (id_mutasi_kas) =>
    run(async () => {
      await rpc('cocokkan_manual', { id: line.id, id_mutasi_kas })
      onSaved()
    })
  return (
    <Modal title="Cocokkan" onClose={onClose}>
      <div>
        <p className="text-sm break-words text-gray-600">
          {formatDate(line.tanggal)} {line.keterangan}
        </p>
        <p className="text-2xl font-bold tabular-nums">{formatRupiah(line.nilai)}</p>
      </div>
      <Notice>{error || (list.error && 'Catatan gagal dimuat. Tutup, lalu coba lagi.')}</Notice>
      {list.data?.length === 0 && <p className="py-6 text-center font-medium">Tidak ada catatan dengan nilai ini</p>}
      <ul className="grid gap-2">
        {list.data?.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => choose(m.id)}
              className="grid min-h-14 w-full gap-0.5 rounded-tombol border border-gray-300 p-3 text-left transition-colors hover:border-utama hover:bg-utama-muda/40"
            >
              <span className="font-medium break-words">{m.keterangan ?? LEDGER_SOURCE[m.sumber]}</span>
              <span className="text-sm text-gray-600">
                {formatDate(m.tanggal)} · {LEDGER_SOURCE[m.sumber]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
