// Prepares local development: secrets, Supabase, migrations, .env.local and test users. Safe to repeat.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { TEST_PASSWORD, TEST_USERS } from './test-users.js'

const supabase = (...args) =>
  execFileSync(process.execPath, ['node_modules/supabase/dist/supabase.js', ...args], { stdio: ['ignore', 'ignore', 'inherit'] })

if (!existsSync('supabase/.env')) {
  writeFileSync('supabase/.env', `# Local only\nSEND_EMAIL_HOOK_SECRET=v1,whsec_${randomBytes(32).toString('base64')}\n`)
}
supabase('start')
supabase('migration', 'up')

const { loadUnits, publicEnv, setup } = await import('./helpers.js') // needs a running stack
if (!existsSync('.env.local')) writeFileSync('.env.local', publicEnv)

const id = await loadUnits()
for (const [name, nama, { peran, divisi, unit }] of TEST_USERS) {
  const email = `${name}@uji.test`
  const { data, error } = await setup.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true })
  if (error?.code === 'email_exists') continue
  if (error) throw error
  const id_pengguna = data.user.id
  for (const [table, row] of [
    ['pengguna', { id: id_pengguna, nama, email }],
    ['penugasan', { id_pengguna, peran, id_divisi: id[divisi], id_unit: id[unit], mulai: '2026-01-01' }],
  ]) {
    const saved = await setup.from(table).insert(row)
    if (saved.error) throw saved.error
  }
}
console.log(`Ready. Accounts are in tests/db/test-users.js, OTP codes in: docker logs -f supabase_edge_runtime_AkuIkhlas`)
