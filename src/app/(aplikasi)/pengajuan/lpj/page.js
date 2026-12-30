import { Suspense } from 'react'
import LpjPage from './lpj-page'

export const metadata = { title: 'LPJ' }

export default function Page() {
  return (
    <Suspense>
      <LpjPage />
    </Suspense>
  )
}
