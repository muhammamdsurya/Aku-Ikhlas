const TONES = {
  good: 'bg-utama-muda text-utama-gelap',
  bad: 'bg-red-50 text-bahaya',
  wait: 'bg-orange-50 text-aksen-tombol',
  muted: 'bg-gray-100 text-gray-700',
}

export default function Badge({ tone = 'good', children }) {
  return <span className={`inline-flex max-w-full rounded-kartu px-3 py-1 text-sm font-medium break-words ${TONES[tone]}`}>{children}</span>
}
