import { Banknote, Check, Clock, Send, Undo2, X } from 'lucide-react'
import { formatDate, formatDateTime } from '@/lib/format'
import { DECISION, STAGE } from '@/lib/status'

const ICON = { setuju: [Check, 'bg-utama text-white'], kembalikan: [Undo2, 'bg-orange-50 text-aksen-tombol'], tolak: [X, 'bg-red-50 text-bahaya'] }

/** FR-4.3: who, when, result, note. */
export default function Timeline({ request: r, waiting }) {
  const steps = [
    { icon: [Send, 'bg-utama-muda text-utama-gelap'], title: 'Dibuat', who: r.pemohon?.nama, at: formatDateTime(r.dibuat_pada) },
    ...r.persetujuan.map((p) => ({ key: p.id, icon: ICON[p.hasil], title: `${DECISION[p.hasil]}, ${STAGE[p.tahap]}`, who: p.oleh?.nama, at: formatDateTime(p.pada), note: p.catatan })),
    waiting && { icon: [Clock, 'bg-gray-100 text-gray-600'], title: `Menunggu ${STAGE[r.status.slice(9)]}` },
    r.dicairkan_pada && { icon: [Banknote, 'bg-utama text-white'], title: 'Dicairkan', at: formatDate(r.dicairkan_pada) },
  ].filter(Boolean)
  return (
    <ol className="grid">
      {steps.map(({ icon: [Icon, tone], title, who, at, note }, i) => (
        <li key={i} className="relative flex gap-3 pb-5 last:pb-0 not-last:before:absolute not-last:before:top-10 not-last:before:bottom-0 not-last:before:left-[19px] not-last:before:w-0.5 not-last:before:bg-gray-200">
          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${tone}`}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 text-sm">
            <span className="block font-semibold">{title}</span>
            <span className="block text-gray-600">{[who, at].filter(Boolean).join(' · ')}</span>
            {note && <span className="mt-1 block rounded-tombol bg-latar p-2 break-words">{note}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}
