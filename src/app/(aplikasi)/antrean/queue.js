'use client'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import { QUEUES, countQueues } from '@/lib/queues'
import { useQuery } from '@/lib/use-query'
import AllocationQueue from './allocation-queue'
import LpjQueue from './lpj-queue'
import RequestQueue from './request-queue'
import VerifyList from './verify-list'

const LISTS = { verify: VerifyList, lpj: LpjQueue, allocation: AllocationQueue }

/** One queue per role (8.4). ?tab= opens one of them. */
export default function Queue() {
  const { role, scope } = useSession()
  const tabs = QUEUES[role]
  if (!tabs || role === 'kepala' || role === 'sekretaris') return <RequestQueue key={scope.id} status="menunggu_kepala" />
  return <TabbedQueue key={role} tabs={tabs} />
}

function TabbedQueue({ tabs }) {
  const session = useSession()
  const wanted = useSearchParams().get('tab')
  const [tab, setTab] = useState(tabs[wanted] ? wanted : Object.keys(tabs)[0])
  const counts = useQuery(() => countQueues(session))
  const List = LISTS[tab] ?? RequestQueue
  return (
    <div className="grid gap-4">
      <Tabs label="Antrean" items={Object.entries(tabs).map(([key, [label]], i) => [key, label, counts.data?.[i]])} value={tab} onChange={setTab} />
      <List key={tab} status={tabs[tab][2]} onChange={counts.reload} />
    </div>
  )
}
