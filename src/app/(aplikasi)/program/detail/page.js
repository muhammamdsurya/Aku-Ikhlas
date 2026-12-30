import { Suspense } from 'react'
import ProgramDetail from './program-detail'

export const metadata = { title: 'Detail program' }

export default function Page() {
  return (
    <Suspense>
      <ProgramDetail />
    </Suspense>
  )
}
