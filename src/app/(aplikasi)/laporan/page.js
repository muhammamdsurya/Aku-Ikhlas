import { Suspense } from 'react'
import Report from './report'

export const metadata = { title: 'Laporan' }

export default function Page() {
  return (
    <Suspense>
      <Report />
    </Suspense>
  )
}
