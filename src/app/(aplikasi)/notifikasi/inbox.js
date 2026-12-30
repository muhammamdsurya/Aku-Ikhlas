'use client'
import { useEffect, useState } from 'react'
import { Bell, BellOff, BellRing, CheckCheck, Smartphone } from 'lucide-react'
import { Button, Notice } from '@/components/form'
import Link from '@/components/link'
import Pager, { PAGE, pageRange } from '@/components/pager'
import QueryState from '@/components/query-state'
import { formatDateTime } from '@/lib/format'
import { markRead } from '@/lib/notices'
import { pushState, turnOffPush, turnOnPush } from '@/lib/push'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useQuery } from '@/lib/use-query'

/** FR-7.4. RLS returns the user's own rows only. */
export default function Inbox() {
  const [page, setPage] = useState(0)
  const list = useQuery(
    () => pageRange(supabase.from('notifikasi').select('id, judul, isi, tautan, dibaca_pada, dibuat_pada').order('dibuat_pada', { ascending: false }).order('id'), page),
    [page],
  )
  const [{ busy, error }, run] = useAction()
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <PhoneSwitch />
      <Notice>{error}</Notice>
      <QueryState query={list} icon={Bell} empty="Belum ada notifikasi">
        {(rows) => (
          <>
            {rows.some((n) => !n.dibaca_pada) && (
              <Button variant="soft" busy={busy} className="justify-self-end" onClick={() => run(() => markRead()).then((done) => done && list.reload())}>
                <CheckCheck className="size-5" aria-hidden="true" />
                Tandai dibaca
              </Button>
            )}
            <ul className="enter grid gap-3">
              {rows.slice(0, PAGE).map((n) => (
                <li key={n.id} className={`relative flex items-start gap-4 rounded-kartu p-4 shadow-kartu transition-shadow hover:shadow-lg ${n.dibaca_pada ? 'bg-white' : 'bg-utama-muda/60'}`}>
                  <span className={`grid size-11 shrink-0 place-items-center rounded-full ${n.dibaca_pada ? 'bg-gray-100 text-gray-600' : 'bg-utama text-white'}`}>
                    <Bell className="size-5" aria-hidden="true" />
                  </span>
                  <Link href={n.tautan} onClick={() => n.dibaca_pada || markRead(n.id).catch(() => {})} className="grid min-w-0 gap-0.5 after:absolute after:inset-0 after:rounded-kartu">
                    <span className="font-semibold break-words">
                      {n.judul}
                      {!n.dibaca_pada && <span className="sr-only">, belum dibaca</span>}
                    </span>
                    <span className="text-sm break-words">{n.isi}</span>
                    <span className="text-sm text-gray-600">{formatDateTime(n.dibuat_pada)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Pager page={page} rows={rows} onChange={setPage} />
          </>
        )}
      </QueryState>
    </div>
  )
}

const PHONE = {
  on: [BellRing, 'Notifikasi menyala'],
  off: [Smartphone, 'Terima kabar di perangkat ini'],
  blocked: [BellOff, 'Notifikasi diblokir. Izinkan di pengaturan browser.'],
  install: [Smartphone, 'Pasang aplikasi di iPhone dulu'],
}

function PhoneSwitch() {
  const [state, setState] = useState()
  const [{ busy, error }, run] = useAction()
  useEffect(() => {
    pushState().then(setState)
  }, [])
  if (!PHONE[state]) return null
  const [Icon, text] = PHONE[state]
  const change = (action) => run(action).then(() => pushState().then(setState))
  return (
    <section className="pattern grid gap-3 rounded-kartu p-5 text-white shadow-kartu">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/15">
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <p className="min-w-40 flex-1 font-semibold">{busy && state === 'off' ? 'Menghubungkan, bisa sampai 1 menit' : text}</p>
        {state === 'off' && (
          <Button variant="accent" busy={busy} onClick={() => change(turnOnPush)}>
            Nyalakan
          </Button>
        )}
        {state === 'on' && (
          <Button variant="soft" busy={busy} onClick={() => change(turnOffPush)}>
            Matikan
          </Button>
        )}
        {state === 'install' && (
          <Link href="/bantuan" className="inline-flex min-h-12 items-center rounded-tombol bg-white px-5 font-semibold text-utama-gelap">
            Caranya
          </Link>
        )}
      </div>
      <Notice>{error}</Notice>
    </section>
  )
}
