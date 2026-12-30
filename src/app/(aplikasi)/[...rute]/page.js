import EmptyState from '@/components/empty-state'
import { ROUTES } from '@/lib/menu'

// ponytail: one file for every page not built yet. Add a route here once it has its own page.js.
const BUILT = ['/', '/laporan', '/laporan/papan', '/penerimaan', '/penerimaan/baru', '/penerimaan/detail', '/pengajuan', '/pengajuan/baru', '/pengajuan/detail', '/pengajuan/lpj', '/antrean', '/rekening', '/rekening/detail', '/rekening/rekonsiliasi', '/lainnya', '/profil', '/pengguna', '/divisi', '/master', '/program', '/program/detail', '/notifikasi', '/audit']

export const dynamicParams = false

export function generateStaticParams() {
  return Object.keys(ROUTES)
    .filter((path) => !BUILT.includes(path))
    .map((path) => ({ rute: path.split('/').filter(Boolean) }))
}

const findRoute = async (params) => ROUTES['/' + (await params).rute.join('/')]

export async function generateMetadata({ params }) {
  return { title: (await findRoute(params)).title }
}

export default async function PlaceholderPage({ params }) {
  return <EmptyState icon={(await findRoute(params)).icon} />
}
