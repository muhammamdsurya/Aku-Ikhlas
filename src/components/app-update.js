'use client'
import { useEffect, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { Button } from './form'

/** Installs the service worker and tells about a new version (PW-6). It never reloads by itself. */
export default function AppUpdate() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    const { serviceWorker } = navigator
    const first = !serviceWorker.controller
    let registration
    const found = () => setReady(true)
    const onUpdate = () => {
      const next = registration.installing
      next?.addEventListener('statechange', () => next.state === 'installed' && serviceWorker.controller && found())
    }
    const onChange = () => first || found() // another window took the new version
    const onVisible = () => document.visibilityState === 'visible' && registration?.update().catch(() => {})
    serviceWorker.register('/sw.js').then((r) => {
      registration = r
      if (r.waiting && serviceWorker.controller) found()
      r.addEventListener('updatefound', onUpdate)
    }, () => {})
    serviceWorker.addEventListener('controllerchange', onChange)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      registration?.removeEventListener('updatefound', onUpdate)
      serviceWorker.removeEventListener('controllerchange', onChange)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  async function reload() {
    const waiting = (await navigator.serviceWorker.getRegistration())?.waiting
    if (!waiting) return location.reload()
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
    waiting.postMessage('activate')
  }
  if (!ready) return null
  return (
    <div role="status" className="enter fixed inset-x-4 bottom-28 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-kartu bg-teks p-3 pl-5 text-white shadow-xl lg:right-6 lg:bottom-6 lg:left-auto lg:mx-0">
      <p className="font-medium">Versi baru tersedia</p>
      <Button variant="soft" onClick={reload} className="shrink-0 whitespace-nowrap">
        <RotateCw className="size-5" aria-hidden="true" />
        Muat ulang
      </Button>
    </div>
  )
}
