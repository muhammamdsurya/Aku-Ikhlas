import { Suspense } from 'react'
import Dashboard from './dashboard'

export const metadata = { title: 'Dashboard' }

export default function Page() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  )
}
