import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'

// Same headers as Vercel, plus the address of the local Supabase
const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8').replaceAll('https://*.supabase.co', 'http://127.0.0.1:54321'))
writeFileSync('.next/serve.json', JSON.stringify({ headers: headers.map((h) => ({ ...h, source: '**/*' })) }))

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 60_000,
  expect: { timeout: 15_000 }, // Edge Functions start cold on a busy machine
  reporter: 'line',
  use: {
    baseURL: 'http://localhost:3100',
    serviceWorkers: 'block', // allowed where a test needs it, each new context would load the whole app
    channel: 'msedge', // use the installed Edge, no browser download
    viewport: { width: 360, height: 740 },
  },
  webServer: { command: `serve out -L -l 3100 -c ${resolve('.next/serve.json')}`, url: 'http://localhost:3100', reuseExistingServer: false }, // a long-running `serve` runs out of file handles
})
