import { Poppins } from 'next/font/google'
import AppUpdate from '@/components/app-update'
import './globals.css'

const poppins = Poppins({
  weight: ['400', '500', '600', '700'],
  subsets: ['latin'],
  variable: '--font-poppins',
})

export const metadata = {
  title: { default: 'Keuangan Al-Ikhlas', template: '%s | Keuangan Al-Ikhlas' },
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Al-Ikhlas', statusBarStyle: 'black-translucent' },
}

export const viewport = { themeColor: '#0F766E', viewportFit: 'cover' }

export default function RootLayout({ children }) {
  return (
    <html lang="id" className={poppins.variable}>
      <body>
        {children}
        <AppUpdate />
      </body>
    </html>
  )
}
