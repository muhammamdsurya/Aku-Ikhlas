import {
  ArrowDownLeft, ArrowUpRight, Bell, BookOpen, Building2, ChartColumn, ChartPie, CircleHelp, ClipboardCheck, FileSearch,
  FileText, HandCoins, House, Landmark, LayoutGrid, ListChecks, Newspaper, Receipt, Settings2,
  SquarePen, Target, UserRound, Users,
} from 'lucide-react'

/** Routes after login (PRD 8.4). */
export const ROUTES = {
  '/': { title: 'Beranda', icon: House },
  '/penerimaan': { title: 'Uang masuk', icon: ArrowDownLeft },
  '/penerimaan/baru': { title: 'Catat uang masuk', icon: SquarePen },
  '/penerimaan/detail': { title: 'Detail uang masuk', icon: FileText },
  '/pengajuan': { title: 'Pengajuan', icon: ArrowUpRight },
  '/pengajuan/baru': { title: 'Ajukan dana', icon: HandCoins },
  '/pengajuan/detail': { title: 'Detail pengajuan', icon: FileText },
  '/pengajuan/lpj': { title: 'LPJ', icon: Receipt },
  '/antrean': { title: 'Antrean', icon: ClipboardCheck },
  '/rekening': { title: 'Rekening', icon: Landmark },
  '/rekening/detail': { title: 'Buku mutasi', icon: Landmark },
  '/rekening/rekonsiliasi': { title: 'Rekonsiliasi', icon: ListChecks },
  '/dashboard': { title: 'Dashboard', icon: ChartColumn },
  '/laporan': { title: 'Laporan', icon: ChartPie },
  '/akuntansi': { title: 'Akuntansi', icon: BookOpen },
  '/laporan/papan': { title: 'Papan pengumuman', icon: Newspaper },
  '/program': { title: 'Program', icon: Target },
  '/program/detail': { title: 'Detail program', icon: Target },
  '/master': { title: 'Data master', icon: Settings2 },
  '/pengguna': { title: 'Pengguna', icon: Users },
  '/divisi': { title: 'Divisi', icon: Building2 },
  '/audit': { title: 'Jejak audit', icon: FileSearch },
  '/notifikasi': { title: 'Notifikasi', icon: Bell },
  '/profil': { title: 'Profil', icon: UserRound },
  '/bantuan': { title: 'Bantuan', icon: CircleHelp },
  '/lainnya': { title: 'Lainnya', icon: LayoutGrid },
}

export const INPUT = 'input'

/** Bottom menu per role (PRD 8.3): path, or [path, label]. Display only, RLS guards access (AK-10). */
export const MENU = {
  staf: ['/', '/penerimaan', INPUT, '/pengajuan', '/lainnya'],
  panitia: ['/', '/penerimaan', INPUT, '/pengajuan', '/lainnya'],
  kepala: ['/', ['/antrean', 'Persetujuan'], INPUT, '/laporan', '/lainnya'],
  sekretaris: ['/', ['/antrean', 'Persetujuan'], INPUT, '/laporan', '/lainnya'],
  bendahara: ['/', '/antrean', INPUT, '/rekening', '/lainnya'],
  ketua: ['/', ['/antrean', 'Persetujuan'], '/rekening', '/laporan', '/lainnya'],
  // PRD has no "Transaksi" route, so it opens /penerimaan.
  pengawas: ['/', ['/penerimaan', 'Transaksi'], '/laporan', '/audit', '/lainnya'],
  pembina: ['/', '/laporan', '/lainnya'],
  admin: ['/', '/pengguna', '/divisi', '/lainnya'],
}

/** Allowed pages that do not fit in the bottom menu. */
const EXTRA = {
  staf: ['/dashboard', '/rekening', '/laporan', '/program'],
  panitia: ['/dashboard', '/program', '/laporan'],
  kepala: ['/dashboard', '/akuntansi', '/penerimaan', '/pengajuan', '/rekening', '/program'],
  sekretaris: ['/dashboard', '/akuntansi', '/penerimaan', '/pengajuan', '/rekening', '/program'],
  bendahara: ['/dashboard', '/akuntansi', '/penerimaan', '/pengajuan', '/laporan', '/program', '/master'],
  ketua: ['/dashboard', '/akuntansi', '/penerimaan', '/pengajuan', '/program', '/master', '/audit'],
  pengawas: ['/dashboard', '/akuntansi', '/pengajuan', '/rekening', '/program'],
  pembina: ['/dashboard', '/akuntansi'],
  admin: [],
}
const COMMON = ['/notifikasi', '/profil', '/bantuan', '/lainnya']
const menuPaths = (role) => MENU[role].filter((i) => i !== INPUT).map((i) => [i].flat()[0])
const allPaths = (roles) => [...new Set([...roles.flatMap((r) => [...menuPaths(r), ...EXTRA[r]]), ...COMMON])]

/** Everything the user may open that is not in the current bottom menu, other roles included. */
export const moreMenu = (role, roles) => allPaths([role, ...roles]).filter((p) => !menuPaths(role).includes(p))

/** '/penerimaan/detail' belongs to '/penerimaan', the forms only open for roles with the Input button. */
export const canOpen = (path, roles) =>
  allPaths(roles).includes('/' + path.split('/')[1]) && (!path.endsWith('/baru') || roles.some((r) => MENU[r].includes(INPUT)))
