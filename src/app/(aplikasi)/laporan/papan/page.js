import { Suspense } from 'react'
import Board from './board'

export const metadata = { title: 'Papan pengumuman' }

export default function Page() {
  return (
    <Suspense>
      <Board />
    </Suspense>
  )
}
