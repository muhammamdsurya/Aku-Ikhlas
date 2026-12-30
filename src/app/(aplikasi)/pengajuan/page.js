import { Suspense } from 'react'
import RequestList from './request-list'

export const metadata = { title: 'Pengajuan' }

export default function Page() {
  return (
    <Suspense>
      <RequestList />
    </Suspense>
  )
}
