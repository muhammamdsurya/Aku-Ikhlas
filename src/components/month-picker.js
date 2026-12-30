'use client'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonths, formatMonth } from '@/lib/format'

/** Steps through months, or years. `value` and `max` are first days, 'YYYY-MM-01' or 'YYYY-01-01'. */
export default function MonthPicker({ value, max, onChange, yearly }) {
  const unit = yearly ? 'Tahun' : 'Bulan'
  const step = (n, label, Icon) => (
    <button
      type="button"
      aria-label={label}
      disabled={n > 0 && value >= max}
      onClick={() => onChange(addMonths(value, yearly ? n * 12 : n))}
      className="grid size-12 shrink-0 place-items-center rounded-full bg-utama-muda text-utama-gelap transition hover:brightness-95 disabled:opacity-40"
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  )
  return (
    <div className="flex items-center justify-between gap-3">
      {step(-1, `${unit} sebelumnya`, ChevronLeft)}
      <p aria-live="polite" className="text-lg font-semibold">
        {yearly ? value.slice(0, 4) : formatMonth(value)}
      </p>
      {step(1, `${unit} berikutnya`, ChevronRight)}
    </div>
  )
}
