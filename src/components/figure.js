import { formatRupiah } from '@/lib/format'

/** One large amount. tone: in | out | plain */
export default function Figure({ icon: Icon, label, value, tone = 'in' }) {
  const plain = tone === 'plain'
  return (
    <section className={`flex items-center gap-4 rounded-kartu p-4 shadow-kartu sm:p-5 ${plain ? 'bg-white' : `text-white ${tone === 'out' ? 'bg-aksen-tombol' : 'pattern'}`}`}>
      <span className={`grid size-11 shrink-0 place-items-center rounded-full ${plain ? 'bg-utama-muda text-utama-gelap' : 'bg-white/15'}`}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className={`text-sm font-medium ${plain ? 'text-gray-600' : 'text-white/90'}`}>{label}</p>
        <p className="text-2xl leading-tight font-bold break-words tabular-nums">{formatRupiah(value)}</p>
      </div>
    </section>
  )
}
