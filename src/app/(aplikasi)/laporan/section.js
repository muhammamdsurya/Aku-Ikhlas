'use client'
import { ChevronRight } from 'lucide-react'
import { formatRupiah } from '@/lib/format'

/** One report section. onOpen(row) makes the rows tappable (FR-6.8). */
export default function Section({ section: s, onOpen }) {
  const wide = s.columns.length > 3
  const largest = Math.max(...s.rows.map((r) => Math.abs(r.cells.at(-1))), 1)
  const Row = onOpen ? 'button' : 'div'
  return (
    <section className={`grid content-start gap-1 rounded-kartu bg-white p-5 shadow-kartu ${wide ? 'lg:col-span-2' : ''}`} aria-label={s.title}>
      <h2 className="flex flex-wrap items-baseline justify-between gap-x-4 pb-2">
        <span className="text-lg font-semibold">{s.title}</span>
        {s.total && s.columns.length !== 3 && <b className="text-utama tabular-nums">{formatRupiah(s.total.at(-1))}</b>}
      </h2>
      <ul className="grid">
        {s.rows.map((r) => (
          <li key={r.key} className="border-t border-gray-100">
            <Row
              {...(onOpen && { type: 'button', onClick: () => onOpen(r) })}
              className={`grid min-h-12 w-full gap-1.5 py-3 text-left ${onOpen ? 'rounded-tombol transition-colors hover:bg-utama-muda/30' : ''}`}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="min-w-0 font-medium break-words">{r.cells[0]}</span>
                <span className="flex shrink-0 items-center gap-1 font-bold tabular-nums">
                  {s.columns.length === 3 ? '' : formatRupiah(r.cells.at(-1))}
                  {onOpen && <ChevronRight className="size-4 text-gray-500" aria-hidden="true" />}
                </span>
              </span>
              {s.columns.length === 2 ? (
                <span className="h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                  <span className={`block h-full rounded-full ${r.cells[1] < 0 || s.id === 'keluar' ? 'bg-aksen' : 'bg-utama'}`} style={{ width: `${(Math.abs(r.cells[1]) / largest) * 100}%` }} />
                </span>
              ) : (
                <span className={`grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-gray-600 ${wide ? 'sm:grid-cols-4' : ''}`}>
                  {s.columns.slice(1, wide ? -1 : undefined).map((label, i) => (
                    <span key={label} className="min-w-0 break-words">
                      {label} <span className="inline-block font-medium whitespace-nowrap text-teks tabular-nums">{formatRupiah(r.cells[i + 1])}</span>
                    </span>
                  ))}
                </span>
              )}
            </Row>
          </li>
        ))}
      </ul>
    </section>
  )
}
