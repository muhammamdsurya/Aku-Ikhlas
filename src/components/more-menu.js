'use client'
import Link from 'next/link'
import { MENU, ROUTES, moreMenu } from '@/lib/menu'
import { setRole, useRole } from '@/lib/role'

export default function MoreMenu() {
  const role = useRole()
  return (
    <div className="enter grid gap-6">
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-6">
        {moreMenu(role).map((path) => {
          const { title, icon: Icon } = ROUTES[path]
          return (
            <li key={path}>
              <Link
                href={path}
                className="group grid h-full min-h-28 content-center justify-items-center gap-3 rounded-kartu bg-white p-3 text-center text-sm font-medium shadow-kartu transition duration-200 hover:-translate-y-0.5 active:scale-95"
              >
                <span className="grid size-12 place-items-center rounded-kartu bg-utama-muda text-utama transition-colors duration-200 group-hover:bg-utama group-hover:text-white">
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                {title}
              </Link>
            </li>
          )
        })}
      </ul>

      <label className="flex flex-wrap items-center justify-between gap-3 rounded-kartu border border-dashed border-utama/40 p-4 text-sm font-medium">
        Pratinjau peran
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="h-12 rounded-tombol border border-gray-300 bg-white px-3 text-base capitalize"
        >
          {Object.keys(MENU).map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
    </div>
  )
}
