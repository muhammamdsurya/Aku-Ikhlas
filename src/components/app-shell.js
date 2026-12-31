'use client'
import Image from 'next/image'
import Link from '@/components/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Bell, ChevronLeft, ChevronsUpDown, PanelLeftClose, PanelLeftOpen, Plus, SearchX, WifiOff } from 'lucide-react'
import { ROLE_LABEL } from '@/lib/access'
import { initials } from '@/lib/format'
import { INPUT, MENU, ROUTES, canOpen } from '@/lib/menu'
import { READ_EVENT } from '@/lib/notices'
import { recall } from '@/lib/offline-cache'
import { useOnline } from '@/lib/online'
import { loadOptions } from '@/lib/options'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'
import EmptyState from './empty-state'
import { COMPACT_KEY, useSession } from './session-provider'

const headerButton =
  'grid size-12 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors duration-200 hover:bg-white/20'

export default function AppShell({ children }) {
  const pathname = usePathname()
  const { user, scope, scopes, role, roles } = useSession()
  const online = useOnline()
  const [compact, setCompact] = useState(() => localStorage.getItem(COMPACT_KEY) === '1')
  function toggle() {
    localStorage.setItem(COMPACT_KEY, compact ? '0' : '1')
    setCompact(!compact)
  }
  useEffect(() => {
    // The forms need their choices before the internet goes away (PW-3)
    if (online && MENU[role].includes(INPUT) && !recall(`options ${scope.id}`)) loadOptions(scope).catch(() => {})
  }, [online, role, scope])
  const parent = pathname.slice(0, pathname.lastIndexOf('/'))
  const title = ROUTES[pathname]?.title

  return (
    <div className={`pattern min-h-dvh lg:grid ${compact ? 'lg:grid-cols-[88px_1fr]' : 'lg:grid-cols-[248px_1fr]'}`}>
      <a
        href="#isi"
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-tombol bg-white px-4 py-3 font-medium text-utama focus:translate-y-0"
      >
        Langsung ke isi
      </a>

      <MainMenu pathname={pathname} role={role} compact={compact} onToggle={toggle} />

      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="grid gap-5 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6 text-white lg:px-10 lg:pt-6">
          <div className="flex flex-wrap items-center gap-3">
            <Image src="/lambang.png" alt="Aku-Ikhlas" width={44} height={44} priority className="rounded-kartu lg:hidden" />
            <div className="min-w-0 flex-1 text-xs leading-4">
              <p className="truncate text-sm leading-4 font-semibold">{user.nama}</p>
              <p className="mt-0.5 truncate" data-testid="active-role">
                {scope.roles.map((r) => ROLE_LABEL[r]).join(', ')}
              </p>
              {scopes.length === 1 && (
                <p className="truncate text-white/85" data-testid="active-scope">
                  {scope.label}
                </p>
              )}
            </div>
            {scopes.length > 1 && <ScopeSwitcher />}
            <BellLink pathname={pathname} />
            <Link href="/profil" aria-label="Profil" className={headerButton}>
              <span className="text-sm font-semibold">{initials(user.nama)}</span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            {parent && (
              <Link href={parent} aria-label="Kembali" className={`${headerButton} -ml-1`}>
                <ChevronLeft className="size-6" aria-hidden="true" />
              </Link>
            )}
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight text-balance lg:text-3xl">{title}</h1>
          </div>
        </header>

        <main
          id="isi"
          tabIndex={-1}
          key={pathname}
          className="flex-1 rounded-t-kartu bg-latar px-4 pt-5 pb-32 outline-none lg:rounded-tr-none lg:px-10 lg:pt-8 lg:pb-10"
        >
          <div className={`mx-auto ${compact ? 'max-w-[1600px]' : 'max-w-6xl'}`}>
            {!online && (
              <p role="status" className="mb-4 flex items-center gap-3 rounded-kartu bg-orange-50 p-4 text-sm font-medium text-aksen-tombol">
                <WifiOff className="size-5 shrink-0" aria-hidden="true" />
                Anda sedang offline. Persetujuan, verifikasi, dan pencairan menunggu internet.
              </p>
            )}
            {canOpen(pathname, roles) ? children : <EmptyState icon={SearchX} text="Data tidak ditemukan" />}
          </div>
        </main>
      </div>
    </div>
  )
}

function BellLink({ pathname }) {
  const [seen, setSeen] = useState(0)
  useEffect(() => {
    const again = () => setSeen((n) => n + 1)
    window.addEventListener(READ_EVENT, again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener(READ_EVENT, again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [])
  const { data: unread } = useQuery(
    () => supabase.from('notifikasi').select('id', { count: 'exact', head: true }).is('dibaca_pada', null).then(({ count, error }) => ({ data: count, error })),
    [pathname, seen],
  )
  return (
    <Link href="/notifikasi" aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'} className={`${headerButton} relative`}>
      <Bell className="size-5" aria-hidden="true" />
      {unread > 0 && (
        <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-aksen-tombol px-1 text-xs font-bold">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  )
}

/** Active division (UI-10), shown when there is a choice (FR-1.6). */
function ScopeSwitcher() {
  const { scope, scopes, setScope } = useSession()
  return (
    <div className="relative order-last min-w-0 basis-full lg:order-none lg:basis-72" data-testid="active-scope">
      <select
        value={scope.id}
        onChange={(e) => setScope(e.target.value)}
        aria-label="Divisi aktif"
        className="h-12 w-full appearance-none truncate rounded-tombol bg-white/10 pr-9 pl-3.5 text-sm font-medium text-white transition-colors hover:bg-white/20 *:text-teks"
      >
        {scopes.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
      <ChevronsUpDown className="pointer-events-none absolute top-4 right-3 size-4" aria-hidden="true" />
    </div>
  )
}

/** One menu, two layouts (UI-2): bottom bar on phones, left column from 1024 px. */
function MainMenu({ pathname, role, compact, onToggle }) {
  const Toggle = compact ? PanelLeftOpen : PanelLeftClose
  return (
    <nav
      aria-label="Menu utama"
      data-compact={compact || undefined}
      className="group/menu fixed inset-x-0 bottom-0 z-40 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgb(19_78_74/0.3)] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto lg:bg-transparent lg:p-5 lg:shadow-none"
    >
      <div className="mb-8 hidden items-center gap-3 text-white lg:flex">
        <Image src="/lambang.png" alt="" width={48} height={48} className="shrink-0 rounded-kartu" />
        <p className="text-lg font-semibold group-data-compact/menu:sr-only">Aku-Ikhlas</p>
      </div>

      <ul className="mx-auto flex h-[72px] w-full max-w-xl items-stretch lg:h-auto lg:flex-col lg:gap-1">
        {MENU[role].map((item) => {
          if (item === INPUT) return <InputButton key={INPUT} />
          const [path, label] = [item].flat()
          const { title, icon: Icon } = ROUTES[path]
          const active = pathname === path || (path !== '/' && pathname.startsWith(path + '/'))
          return (
            <li key={path} className="min-w-0 flex-1 lg:flex-none">
              <Link
                href={path}
                aria-current={active ? 'page' : undefined}
                title={compact ? (label ?? title) : undefined}
                className="group flex h-full flex-col items-center justify-center gap-1 text-xs font-medium tracking-tight whitespace-nowrap text-gray-600 aria-[current]:text-utama lg:h-12 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-tombol lg:px-4 lg:text-sm lg:tracking-normal lg:text-white/85 lg:transition-colors lg:duration-200 lg:hover:bg-white/10 lg:aria-[current]:bg-white lg:aria-[current]:text-utama lg:group-data-compact/menu:justify-center lg:group-data-compact/menu:px-0"
              >
                <span className="grid h-8 w-14 place-items-center rounded-full transition-colors duration-200 group-aria-[current]:bg-utama-muda lg:size-auto lg:group-aria-[current]:bg-transparent">
                  <Icon className="size-[22px]" aria-hidden="true" />
                </span>
                <span className="lg:group-data-compact/menu:sr-only">{label ?? title}</span>
              </Link>
            </li>
          )
        })}
      </ul>

      <button
        type="button"
        onClick={onToggle}
        title={compact ? 'Perbesar menu' : undefined}
        className="mt-auto hidden h-12 shrink-0 items-center gap-3 rounded-tombol px-4 text-sm font-medium text-white/85 transition-colors duration-200 hover:bg-white/10 group-data-compact/menu:justify-center group-data-compact/menu:px-0 lg:flex"
      >
        <Toggle className="size-[22px] shrink-0" aria-hidden="true" />
        <span className="group-data-compact/menu:sr-only">{compact ? 'Perbesar menu' : 'Perkecil menu'}</span>
      </button>
    </nav>
  )
}

function InputButton() {
  const menuRef = useRef(null)
  const close = () => menuRef.current.hidePopover()
  return (
    <li className="min-w-0 flex-1 lg:order-first lg:mb-4 lg:flex-none">
      <button
        type="button"
        popoverTarget="input-menu"
        className="group flex h-full w-full flex-col items-center justify-end gap-1 pb-[11px] text-xs font-semibold text-aksen-tombol lg:h-12 lg:flex-row lg:justify-center lg:gap-2 lg:rounded-tombol lg:bg-aksen-tombol lg:pb-0 lg:text-sm lg:text-white lg:transition-[filter] lg:hover:brightness-110"
      >
        <span className="-mt-7 grid size-15 place-items-center rounded-full bg-aksen-tombol text-white shadow-lg ring-4 ring-white transition-transform duration-200 group-active:scale-90 lg:mt-0 lg:size-auto lg:bg-transparent lg:shadow-none lg:ring-0">
          <Plus className="size-7 lg:size-5" strokeWidth={2.5} aria-hidden="true" />
        </span>
        <span className="lg:group-data-compact/menu:sr-only">Input</span>
      </button>

      <div
        ref={menuRef}
        id="input-menu"
        popover="auto"
        className="input-menu fixed inset-auto right-4 bottom-[calc(7rem+env(safe-area-inset-bottom))] left-4 m-0 w-auto max-w-md bg-transparent sm:mx-auto lg:top-40 lg:right-auto lg:bottom-auto lg:left-5 lg:mx-0 lg:w-96"
      >
        <div className="grid grid-cols-2 gap-3">
          <InputOption href="/penerimaan/baru" icon={ArrowDownLeft} color="bg-utama" close={close}>
            Uang masuk
          </InputOption>
          <InputOption href="/pengajuan/baru" icon={ArrowUpRight} color="bg-aksen-tombol" close={close}>
            Pengajuan dana
          </InputOption>
        </div>
      </div>
    </li>
  )
}

function InputOption({ href, icon: Icon, color, close, children }) {
  return (
    <Link
      href={href}
      onClick={close}
      className={`${color} grid min-h-36 content-between rounded-kartu p-4 text-base font-semibold text-white shadow-xl transition-transform duration-200 active:scale-95`}
    >
      <span className="grid size-12 place-items-center rounded-full bg-white/15">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      {children}
    </Link>
  )
}
