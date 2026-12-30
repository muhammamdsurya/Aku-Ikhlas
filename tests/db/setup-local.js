// Prepares local development: secrets, Supabase, migrations, .env.local and test users. Safe to repeat.
import { execFileSync } from 'node:child_process'
import { createECDH, randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { TEST_OWNERS, TEST_PASSWORD, TEST_PROGRAMS, TEST_USERS } from './test-users.js'

const supabase = (...args) =>
  execFileSync(process.execPath, ['node_modules/supabase/dist/supabase.js', ...args], { stdio: ['ignore', 'ignore', 'inherit'] })

/** Adds the values that are not in the file yet. */
function addEnv(file, values) {
  const old = existsSync(file) ? readFileSync(file, 'utf8') : ''
  for (const [key, value] of Object.entries(values)) if (!old.includes(`${key}=`)) appendFileSync(file, `${key}=${value}\n`)
}
const pair = createECDH('prime256v1')
pair.generateKeys()
addEnv('supabase/.env', {
  SEND_EMAIL_HOOK_SECRET: `v1,whsec_${randomBytes(32).toString('base64')}`,
  VAPID_PRIVATE_KEY: pair.getPrivateKey('base64url'),
  APP_URL: 'http://localhost:3000',
  RAHASIA_CADANGAN: randomBytes(32).toString('hex'),
})
pair.setPrivateKey(readFileSync('supabase/.env', 'utf8').match(/VAPID_PRIVATE_KEY=(\S+)/)[1], 'base64url')
supabase('start')
supabase('migration', 'up')

const { loadUnits, publicEnv, setup, sql } = await import('./helpers.js') // needs a running stack
addEnv('.env.local', { ...publicEnv, NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.getPublicKey('base64url') })
// Address of the project as seen from inside the database container
sql(`select vault.create_secret('http://kong:8000', 'alamat_proyek') where not exists (select 1 from vault.secrets where name = 'alamat_proyek')`)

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
