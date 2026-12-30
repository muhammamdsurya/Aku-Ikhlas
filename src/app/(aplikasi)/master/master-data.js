'use client'
import { useState } from 'react'
import { useSession } from '@/components/session-provider'
import Tabs from '@/components/tabs'
import LimitCard from './limit-card'
import SectionList from './section-list'
import { SECTIONS } from './sections'

const TABS = [...Object.entries(SECTIONS).map(([key, s]) => [key, s.label]), ['pengaturan', 'Pengaturan']]

export default function MasterData() {
  const { roles } = useSession()
  const treasurer = roles.includes('bendahara')
  const [tab, setTab] = useState(treasurer ? 'kategori' : 'pengaturan')
  return (
    <div className="grid gap-4">
      {treasurer && <Tabs label="Data master" items={TABS} value={tab} onChange={setTab} />}
      {tab === 'pengaturan' ? <LimitCard editable={roles.includes('ketua')} /> : <SectionList key={tab} table={tab} />}
    </div>
  )
}
