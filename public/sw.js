// Web Push (FR-7.4). The text never holds donor names or account numbers (FR-7.7).
self.addEventListener('push', (event) => {
  const { judul, isi, tautan } = event.data.json()
  event.waitUntil(
    self.registration.showNotification(judul, { body: isi, icon: '/lambang.png', badge: '/lambang.png', tag: judul + tautan, data: tautan }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data, self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => {
      const open = windows.find((w) => w.visibilityState === 'visible') // hidden windows may hold a half filled form
      return open ? open.focus().then(() => open.navigate(url.href)) : self.clients.openWindow(url.href)
    }),
  )
})
