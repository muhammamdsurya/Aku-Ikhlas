import { Suspense } from 'react'
import ReceiptForm from './receipt-form'

export const metadata = { title: 'Catat uang masuk' }

export default function Page() {
  return (
    <Suspense>
      <ReceiptForm />
    </Suspense>
  )
}
