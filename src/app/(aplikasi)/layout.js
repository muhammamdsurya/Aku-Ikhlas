import AppShell from '@/components/app-shell'
import SessionProvider from '@/components/session-provider'

export default function AppLayout({ children }) {
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  )
}
