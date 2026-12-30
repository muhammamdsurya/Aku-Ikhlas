import { Suspense } from 'react'
import Queue from './queue'

export const metadata = { title: 'Antrean' }

export default function Page() {
  return (
    <Suspense>
      <Queue />
    </Suspense>
  )
}
