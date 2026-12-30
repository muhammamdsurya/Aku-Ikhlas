/** @type {import('next').NextConfig} */
const nextConfig = {
  // AR-1: static files only, so no server code can touch financial data.
  output: 'export',
  images: { unoptimized: true },
}

export default nextConfig
