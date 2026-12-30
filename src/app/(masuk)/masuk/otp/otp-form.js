'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import CodeInput from '@/components/code-input'
import { Button, Field, Notice } from '@/components/form'
import { DEVICE_KEY, signOut } from '@/components/session-provider'
import { functionMessage } from '@/lib/messages'
import { supabase } from '@/lib/supabase'

const WAIT = 60

const MESSAGES = {
  salah: 'Kode salah. Periksa lagi.',
  kedaluwarsa: 'Kode sudah kedaluwarsa. Minta kode baru.',
  habis: 'Sudah 5 kali salah. Minta kode baru.',
  terlalu_sering: 'Terlalu sering meminta kode. Coba lagi 15 menit lagi.',
  nonaktif: 'Akun Anda tidak aktif. Hubungi admin.',
}

export default function OtpForm() {
  const router = useRouter()
  const started = useRef(false)
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('')
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(true)
  const [wait, setWait] = useState(0)

  const call = useCallback(
    async (name, body) => {
      setBusy(true)
      setFailure('')
      const { data, error } = await supabase.functions.invoke(name, { body })
      setBusy(false)
      if (error) {
        setFailure(await functionMessage(error))
        return null
      }
      setStatus(data.status)
      if (data.token_perangkat) localStorage.setItem(DEVICE_KEY, data.token_perangkat)
      if (data.status === 'lolos') router.replace('/')
      return data.status
    },
    [router],
  )
  const send = useCallback(async () => {
    if ((await call('kirim-otp', {})) === 'terkirim') setWait(WAIT)
  }, [call])

  useEffect(() => {
    if (started.current) return // one code per visit, also in React strict mode
    started.current = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return router.replace('/masuk')
      setEmail(data.session.user.email)
      const state = await call('verifikasi-otp', { token_perangkat: localStorage.getItem(DEVICE_KEY) })
      if (state === 'perlu_otp') send()
    })
  }, [call, router, send])

  useEffect(() => {
    if (!wait) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const state = await call('verifikasi-otp', { kode: new FormData(form).get('code') })
    if (state !== 'lolos') form.reset()
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Cek email Anda</h1>
        <p className="text-sm break-words text-gray-600">{email}</p>
      </div>
      <Notice>{failure || MESSAGES[status]}</Notice>
      {status !== 'nonaktif' && (
        <>
          <Field label="Kode 6 angka">
            <CodeInput name="code" onChange={(e) => e.target.value.length === 6 && e.target.form.requestSubmit()} />
          </Field>
          <Button type="submit" busy={busy}>
            Lanjut
          </Button>
          <Button variant="plain" onClick={send} disabled={busy || wait > 0}>
            {wait > 0 ? `Kirim ulang (${wait})` : 'Kirim ulang'}
          </Button>
        </>
      )}
      <Button variant="plain" onClick={() => signOut().then(() => router.replace('/masuk'))}>
        Ganti akun
      </Button>
    </form>
  )
}
