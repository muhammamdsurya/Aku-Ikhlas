import { Suspense } from 'react'
import AccountDetail from './account-detail'

export const metadata = { title: 'Buku mutasi' }

export default function Page() {
  return (
    <Suspense>
      <AccountDetail />
    </Suspense>
  )
}
