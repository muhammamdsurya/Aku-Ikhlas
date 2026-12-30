import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './form'

export const PAGE = 25 // NF-1

/** Rows of one page plus one more, which tells whether a next page exists. No count, so it stays fast. */
export const pageRange = (query, page) => query.range(page * PAGE, page * PAGE + PAGE)

export default function Pager({ page, rows, onChange }) {
  const more = rows.length > PAGE
  if (!page && !more) return null
  return (
    <nav aria-label="Halaman" className="flex items-center justify-center gap-4">
      <Button variant="soft" disabled={!page} onClick={() => onChange(page - 1)} aria-label="Halaman sebelumnya" className="px-3.5">
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Button>
      <span className="text-sm font-medium">{page + 1}</span>
      <Button variant="soft" disabled={!more} onClick={() => onChange(page + 1)} aria-label="Halaman berikutnya" className="px-3.5">
        <ChevronRight className="size-5" aria-hidden="true" />
      </Button>
    </nav>
  )
}
