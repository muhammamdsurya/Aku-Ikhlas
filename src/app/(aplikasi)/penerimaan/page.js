import { Suspense } from 'react'
import ReceiptList from './receipt-list'

export const metadata = { title: 'Uang masuk' }

export default function Page() {
  return (
    <Suspense>
      <ReceiptList />
    </Suspense>
  )
}
