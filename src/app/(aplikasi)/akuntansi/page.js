import { Suspense } from 'react'
import Accounting from './accounting'

export const metadata = { title: 'Akuntansi' }

export default function Page() {
  return (
    <Suspense>
      <Accounting />
    </Suspense>
  )
}
