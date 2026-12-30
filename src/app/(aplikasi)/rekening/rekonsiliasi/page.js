import { Suspense } from 'react'
import Reconcile from './reconcile'

export const metadata = { title: 'Rekonsiliasi' }

export default function Page() {
  return (
    <Suspense>
      <Reconcile />
    </Suspense>
  )
}
