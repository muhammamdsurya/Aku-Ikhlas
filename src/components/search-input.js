import { Search } from 'lucide-react'
import { inputClass } from './form'

export default function SearchInput({ label, value, onChange }) {
  return (
    <div className="relative min-w-0 flex-1 lg:max-w-sm">
      <Search className="pointer-events-none absolute top-3.5 left-3.5 size-5 text-gray-600" aria-hidden="true" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder="Cari" className={`${inputClass} pl-11`} />
    </div>
  )
}
