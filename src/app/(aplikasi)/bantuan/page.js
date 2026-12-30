import { Bell, EllipsisVertical, MonitorDown, Share, Smartphone, SquarePlus, WifiOff } from 'lucide-react'
import { Card } from '@/components/detail'
import Link from '@/components/link'

export const metadata = { title: 'Bantuan' }

const GUIDES = [
  ['iPhone', [[Share, 'Buka di Safari, ketuk Bagikan'], [SquarePlus, 'Pilih Tambah ke Layar Utama'], [Smartphone, 'Buka dari ikon baru, lalu masuk']]],
  ['Android', [[EllipsisVertical, 'Buka di Chrome, ketuk titik tiga'], [MonitorDown, 'Pilih Instal aplikasi'], [Smartphone, 'Buka dari ikon baru']]],
]

/** PW-7: on iPhone, Web Push works only after the app is installed. */
export default function Page() {
  return (
    <div className="enter grid items-start gap-4 lg:grid-cols-2">
      {GUIDES.map(([name, steps]) => (
        <Card key={name} title={`Pasang di ${name}`}>
          <ol className="grid gap-3">
            {steps.map(([Icon, text], i) => (
              <li key={text} className="flex items-center gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-utama-muda text-utama-gelap">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="font-medium">
                  {i + 1}. {text}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      ))}
      <Card title="Notifikasi">
        <p className="flex items-center gap-4">
          <Bell className="size-6 shrink-0 text-utama" aria-hidden="true" />
          Di iPhone, pasang aplikasinya dulu.
        </p>
        <Link href="/notifikasi" className="inline-flex min-h-12 items-center justify-center rounded-tombol bg-utama px-5 font-semibold text-white">
          Atur notifikasi
        </Link>
      </Card>
      <Card title="Tanpa internet">
        <p className="flex items-center gap-4">
          <WifiOff className="size-6 shrink-0 text-utama" aria-hidden="true" />
          Uang masuk dan pengajuan tetap bisa diisi. Kirim setelah online.
        </p>
      </Card>
    </div>
  )
}
