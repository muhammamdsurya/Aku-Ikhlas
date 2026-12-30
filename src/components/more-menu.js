'use client'
import Link from '@/components/link'
import { ROUTES, moreMenu } from '@/lib/menu'
import { useSession } from './session-provider'

export default function MoreMenu() {
  const { role, roles } = useSession()
  return (
    <ul className="enter grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-6">
      {moreMenu(role, roles).map((path) => {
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
  )
}
