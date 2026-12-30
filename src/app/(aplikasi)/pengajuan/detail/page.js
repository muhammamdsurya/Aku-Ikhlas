import { Suspense } from 'react'
import RequestDetail from './request-detail'

export const metadata = { title: 'Detail pengajuan' }

export default function Page() {
  return (
    <Suspense>
      <RequestDetail />
    </Suspense>
  )
}
