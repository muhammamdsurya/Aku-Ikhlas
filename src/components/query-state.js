'use client'
import { CloudOff, RotateCw } from 'lucide-react'
import EmptyState from './empty-state'
import { Button } from './form'

/** Loading, failed, offline and empty states (UI-8). */
export default function QueryState({ query, icon, empty, children }) {
  const { data, error, reload } = query
  if (error) {
    return (
      <EmptyState icon={CloudOff} text={navigator.onLine ? 'Data gagal dimuat' : 'Anda sedang offline'}>
        <Button variant="soft" onClick={reload}>
          <RotateCw className="size-5" aria-hidden="true" />
          Coba lagi
        </Button>
      </EmptyState>
    )
  }
  if (!data) {
    return (
      <div role="status" aria-label="Memuat" className="grid gap-3">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-24 animate-pulse rounded-kartu bg-gray-200/70" />
        ))}
      </div>
    )
  }
  if (!data.length) return <EmptyState icon={icon} text={empty} />
  return children(data)
}
