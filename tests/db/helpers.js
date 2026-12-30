import { execFileSync, spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

// URL and keys come from the local CLI, so tests can never reach production.
export const status = JSON.parse(
  execFileSync(process.execPath, ['node_modules/supabase/dist/supabase.js', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
)
const connect = (key) => createClient(status.API_URL, key, { auth: { persistSession: false } })

/** Secret key: prepares data only, never tests RLS (PRD 10). */
export const setup = connect(status.SECRET_KEY ?? status.SERVICE_ROLE_KEY)

export const publicEnv = { NEXT_PUBLIC_SUPABASE_URL: status.API_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY }

/** Catalog queries the API cannot reach. */
export const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_AkuIkhlas', 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1', '-c', query],
    { encoding: 'utf8' },
  ).trim()

const unwrap = ({ data, error }) => {
  if (error) throw new Error(error.message)
  return data
}

export const connectUser = () => connect(status.PUBLISHABLE_KEY ?? status.ANON_KEY)

export async function signIn(email, password) {
  const db = connectUser()
  const { session } = unwrap(await db.auth.signInWithPassword({ email, password }))
  return { db, session }
}

/** Latest code mailed to this address, read from the local Edge Function log (PRD Q-3). */
export async function mailedCode(email, except) {
  for (let i = 0; i < 20; i++) {
    const { stdout, stderr } = spawnSync('docker', ['logs', '--since', '5m', 'supabase_edge_runtime_AkuIkhlas'], { encoding: 'utf8' })
    const code = (stdout + stderr).split('\n').filter((l) => l.includes(`[local mail] ${email} `)).at(-1)?.match(/(\d{6})\s*$/)?.[1]
    if (code && code !== except) return code
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`No code mailed to ${email}`)
}

/** Creates a fictional user with the given assignments and signs in with a real token. */
export async function createUser(name, assignments = [], { otp = true } = {}) {
  const email = `${name}.${crypto.randomUUID().slice(0, 8)}@uji.test`
  const password = crypto.randomUUID()
  const { user } = unwrap(await setup.auth.admin.createUser({ email, password, email_confirm: true }))
  unwrap(await setup.from('pengguna').insert({ id: user.id, nama: name, email }))
  for (const a of assignments) {
    unwrap(await setup.from('penugasan').insert({ mulai: '2026-01-01', ...a, id_pengguna: user.id }))
  }
  const { db, session } = await signIn(email, password)
  if (otp) {
    const { session_id } = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url'))
    unwrap(await setup.from('sesi_lolos_otp').insert({ id_sesi: session_id, id_pengguna: user.id }))
  }
  return { id: user.id, email, password, db, session }
}

/** { PDK: 'uuid', 'PDK/TK': 'uuid', ... } */
export async function loadUnits() {
  const rows = unwrap(await setup.from('divisi').select('id, kode, unit(id, nama)'))
  return Object.fromEntries(rows.flatMap((d) => [[d.kode, d.id], ...d.unit.map((u) => [`${d.kode}/${u.nama}`, u.id])]))
}

/** { fund: { name: id }, category: { 'masuk/Kotak infaq': id } } */
export async function loadMaster() {
  const [funds, categories] = await Promise.all([setup.from('jenis_dana').select('id, nama'), setup.from('kategori').select('id, nama, arah')])
  return {
    fund: Object.fromEntries(unwrap(funds).map((f) => [f.nama, f.id])),
    category: Object.fromEntries(unwrap(categories).map((c) => [`${c.arah}/${c.nama}`, c.id])),
  }
}

/** Inserts with the secret key and returns the row. For fixtures only. */
export const insertRow = async (table, row) => unwrap(await setup.from(table).insert(row).select().single())

export const createAccount = (id_divisi, id_unit = null, jenis = 'kas_tunai') =>
  insertRow('rekening', { nama: `Uji ${crypto.randomUUID().slice(0, 8)}`, jenis, id_divisi, id_unit })

export const createProgram = (id_divisi, id_unit = null) =>
  insertRow('program', { nama: `Uji ${crypto.randomUUID().slice(0, 8)}`, id_divisi, id_unit, mulai: '2026-01-01', selesai: '2026-12-31' })

/** Calls a database function as this user. Throws its message, so assert.rejects can check it. */
export const call = async (user, name, args) => unwrap(await user.db.rpc(name, args))

const JPG = new Blob([new Uint8Array([255, 216, 255, 217])], { type: 'image/jpeg' })
export async function attach(user, sumber, id_sumber) {
  const path = await call(user, 'daftarkan_lampiran', { sumber, id_sumber, tipe: 'image/jpeg', ukuran: JPG.size })
  unwrap(await user.db.storage.from('bukti').upload(path, JPG))
  return path
}

/** Records and verifies income. Returns the receipt id. */
export async function receive(staff, treasurer, data) {
  const { id } = await call(staff, 'simpan_penerimaan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'uang', tanggal: '2026-06-01', cara_bayar: 'tunai', ...data },
  })
  await call(staff, 'ajukan_penerimaan', { id })
  await call(treasurer, 'verifikasi_penerimaan', { id })
  return id
}

export const balance = async (table, filter) =>
  unwrap(await setup.from(table).select('nilai').match(filter)).reduce((sum, r) => sum + r.nilai, 0)
