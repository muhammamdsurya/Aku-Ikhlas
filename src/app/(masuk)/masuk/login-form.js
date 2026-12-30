'use client'
import Link from '@/components/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button, Field, Notice } from '@/components/form'
import PasswordInput from '@/components/password-input'
import { SIGNED_IN_KEY } from '@/components/session-provider'
import { isIdle, touch } from '@/lib/idle'
import { authMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'

const subscribe = () => () => {}

export default function LoginForm() {
  const router = useRouter()
  const idle = useSyncExternalStore(subscribe, isIdle, () => false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => data.session && !isIdle() && router.replace('/'))
  }, [router])

  async function submit(event) {
    event.preventDefault()
    const { email, password } = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      if (error.code === 'invalid_credentials') supabase.rpc('catat_gagal_masuk', { email }).then() // FR-7.2
      setError(authMessage(error))
      return setBusy(false)
    }
    sessionStorage.setItem(SIGNED_IN_KEY, '1')
    touch()
    router.replace('/') // the session check there decides whether OTP is needed
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Masuk</h1>
      {idle && !error && <Notice tone="info">Anda keluar otomatis setelah 30 menit.</Notice>}
      <Notice>{error}</Notice>
      <Field label="Email">
        <input name="email" type="email" autoComplete="username" required />
      </Field>
      <Field label="Kata sandi">
        <PasswordInput name="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" busy={busy}>
        Masuk
      </Button>
      <Link href="/lupa-sandi" className="grid min-h-12 place-items-center rounded-tombol font-semibold text-utama hover:bg-utama-muda/50">
        Lupa sandi?
      </Link>
    </form>
  )
}
