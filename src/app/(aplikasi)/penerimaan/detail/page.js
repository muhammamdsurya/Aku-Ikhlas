import { Suspense } from 'react'
import ReceiptDetail from './receipt-detail'

export const metadata = { title: 'Detail uang masuk' }

export default function Page() {
  return (
    <Suspense>
      <ReceiptDetail />
    </Suspense>
  )
}
