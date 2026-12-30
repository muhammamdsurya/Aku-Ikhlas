export const dynamic = 'force-static'

/** PW-1 */
export default function manifest() {
  return {
    name: 'Keuangan Al-Ikhlas',
    short_name: 'Al-Ikhlas',
    lang: 'id',
    id: '/',
    start_url: '/',
    display: 'standalone',
    theme_color: '#0F766E',
    background_color: '#134E4A',
    icons: [
      { src: '/ikon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/ikon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/ikon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
