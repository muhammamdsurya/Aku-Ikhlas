// Prepares local development: secrets, Supabase, migrations, .env.local and test users. Safe to repeat.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { TEST_OWNERS, TEST_PASSWORD, TEST_PROGRAMS, TEST_USERS } from './test-users.js'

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
const save = async (query) => {
  const { data, error } = await query
  if (error) throw error
  return data
}
const owner = (key) => ({ id_divisi: id[key.split('/')[0]], id_unit: key.includes('/') ? id[key] : null })

const existing = await save(setup.from('program').select('id, nama'))
const programs = Object.fromEntries(existing.map((p) => [p.nama, p.id]))
for (const { divisi, ...program } of TEST_PROGRAMS) {
  programs[program.nama] ??= (await save(setup.from('program').insert({ ...program, ...owner(divisi) }).select('id').single())).id
}
await save(
  setup.from('rekening').upsert(
    TEST_OWNERS.flatMap((key, i) => {
      const label = key.split('/').at(-1)
      return [
        { nama: `Bank ${label}`, jenis: 'bank', nama_bank: 'Bank Uji', nomor: `90000000${i + 10}`, ...owner(key) },
        { nama: `Kas ${label}`, jenis: 'kas_tunai', ...owner(key) },
      ]
    }),
    { onConflict: 'id_divisi,id_unit,nama', ignoreDuplicates: true, defaultToNull: false },
  ),
)

for (const [name, nama, { peran, divisi, unit, program }] of TEST_USERS) {
  const email = `${name}@uji.test`
  const { data, error } = await setup.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true })
  if (error?.code === 'email_exists') continue
  if (error) throw error
  const id_pengguna = data.user.id
  await save(setup.from('pengguna').insert({ id: id_pengguna, nama, email }))
  await save(
    setup.from('penugasan').insert({ id_pengguna, peran, id_divisi: id[divisi], id_unit: id[unit], id_program: programs[program], mulai: '2026-01-01' }),
  )
}
console.log(`Ready. Accounts are in tests/db/test-users.js, OTP codes in: docker logs -f supabase_edge_runtime_AkuIkhlas`)
