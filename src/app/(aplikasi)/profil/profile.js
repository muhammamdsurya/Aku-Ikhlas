'use client'
import Link from '@/components/link'
import { useState } from 'react'
import { KeyRound, LogOut } from 'lucide-react'
import Badge from '@/components/badge'
import { Button } from '@/components/form'
import { signOut, useSession } from '@/components/session-provider'
import { ROLE_LABEL } from '@/lib/access'
import { initials } from '@/lib/format'

export default function Profile() {
  const { user, roles } = useSession()
  const [busy, setBusy] = useState(false)
  return (
    <div className="enter mx-auto grid max-w-lg gap-4">
      <section className="grid justify-items-center gap-4 rounded-kartu bg-white p-6 text-center shadow-kartu">
        <span className="pattern grid size-24 place-items-center rounded-full text-3xl font-semibold text-white">{initials(user.nama)}</span>
        <div className="min-w-0 max-w-full">
          <p className="text-xl font-semibold">{user.nama}</p>
          <p className="text-sm break-words text-gray-600">{user.email}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {roles.map((r) => (
            <Badge key={r}>{ROLE_LABEL[r]}</Badge>
          ))}
        </div>
      </section>
      <Link href="/lupa-sandi" className="flex min-h-14 items-center gap-3 rounded-kartu bg-white px-5 font-medium shadow-kartu hover:bg-utama-muda/40">
        <KeyRound className="size-5 text-utama" aria-hidden="true" />
        Ganti kata sandi
      </Link>
      <Button
        variant="danger"
        className="bg-white shadow-kartu"
        busy={busy}
        onClick={() => {
          setBusy(true)
          signOut()
        }}
      >
        <LogOut className="size-5" aria-hidden="true" />
        Keluar
      </Button>
    </div>
  )
}
