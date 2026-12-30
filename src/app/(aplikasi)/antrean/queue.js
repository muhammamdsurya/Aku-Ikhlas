'use client'
import { ClipboardCheck } from 'lucide-react'
import EmptyState from '@/components/empty-state'
import { useSession } from '@/components/session-provider'
import VerifyList from './verify-list'

export default function Queue() {
  const { role } = useSession()
  if (role === 'bendahara') return <VerifyList />
  return <EmptyState icon={ClipboardCheck} text="Tidak ada yang menunggu" />
}
