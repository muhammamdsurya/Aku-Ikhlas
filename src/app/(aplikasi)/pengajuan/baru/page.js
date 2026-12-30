import { Suspense } from 'react'
import RequestForm from './request-form'

export const metadata = { title: 'Ajukan dana' }

export default function Page() {
  return (
    <Suspense>
      <RequestForm />
    </Suspense>
  )
}
