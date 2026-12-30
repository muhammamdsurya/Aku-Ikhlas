// NF-5: backs up the local database, wipes it, restores it and compares every row. `npm run test:restore`
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { attach, call, createAccount, createUser, loadMaster, loadUnits, receive, setup, signIn, sql, status } from './helpers.js'

const drive = mkdtempSync(join(tmpdir(), 'cadangan-')) // stands in for Google Drive
const backup = (args, env = {}) =>
  execFileSync(
    'docker',
    ['run', '--rm', '--network', 'supabase_network_AkuIkhlas', '-w', '/drive', '-v', `${drive}:/drive`, '-v', `${resolve('scripts')}:/scripts:ro`]
      .concat(
        Object.entries({
          RCLONE_CONFIG_DRIVE_TYPE: 'local',
          DATABASE_URL: 'postgresql://postgres:postgres@supabase_db_AkuIkhlas:5432/postgres',
          SUPABASE_URL: 'http://host.docker.internal:54321',
          KUNCI_CADANGAN: 'hanya untuk uji',
          STORAGE_REGION: status.S3_PROTOCOL_REGION,
          STORAGE_KEY_ID: status.S3_PROTOCOL_ACCESS_KEY_ID,
          STORAGE_KEY_SECRET: status.S3_PROTOCOL_ACCESS_KEY_SECRET,
          ...env,
        }).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
      )
      .concat('postgres:17-alpine', 'sh', '-c', `apk add -q rclone && sh /scripts/backup.sh ${args}`),
    { encoding: 'utf8' },
  )
/** One checksum per table. Cron may mark waiting notifications in the meantime, so these are only counted. */
const checksums = () =>
  Object.fromEntries(
    sql("select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public' or schemaname || '.' || tablename in ('auth.users', 'auth.identities') order by 1")
      .split('\n')
      .map((table) => [table, sql(`select count(*)${/notifikasi|email/.test(table) ? '' : ", md5(string_agg(t::text, '' order by t::text))"} from ${table} t`)]),
  )

try {
  const [id, master] = await Promise.all([loadUnits(), loadMaster()])
  const staff = await createUser('pulih-staf', [{ peran: 'staf', id_divisi: id.SOS }])
  const treasurer = await createUser('pulih-bendahara', [{ peran: 'bendahara' }])
  const account = await createAccount(id.SOS)
  const receipt = await receive(staff, treasurer, {
    id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], id_kategori: master.category['masuk/Infaq transfer'], nilai: 123_456, nama_donatur: 'Donatur "Uji", \\ ; é',
  })
  const { id: draft } = await call(staff, 'simpan_penerimaan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'uang', tanggal: '2026-06-01', cara_bayar: 'tunai', nilai: 5000, id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: master.fund['Infaq rutin (GEBU)'], id_kategori: master.category['masuk/Infaq transfer'] },
  })
  const photo = await attach(staff, 'penerimaan', draft)
  const bytes = async (db) => {
    const { data, error } = await db.storage.from('bukti').download(photo)
    if (error) throw error
    return Buffer.from(await data.arrayBuffer())
  }
  const original = await bytes(staff.db)

  backup('save')
  const before = checksums()
  backup('save') // the second night: nothing doubles
  const names = readdirSync(drive, { recursive: true }).join('\n')
  assert.doesNotMatch(names, /harian|bulanan|lampiran|\.sql|\.jpg/, 'names are encrypted')
  const file = backup('list').match(/harian\/\S+/)[0]
  assert.throws(() => backup(`restore ${file}`), 'a project with data is never overwritten')

  execFileSync(process.execPath, ['node_modules/supabase/dist/supabase.js', 'db', 'reset', '--local', '--yes'], { stdio: 'ignore' })
  assert.equal(sql('select count(*) from auth.users'), '0')
  assert.ok((await setup.storage.from('bukti').download(photo)).error, 'the photo is gone')
  assert.throws(() => backup(`restore ${file}`, { KUNCI_CADANGAN: 'kunci salah' }), 'useless without the key')
  console.log(backup(`restore ${file}`))
  assert.deepEqual(checksums(), before)

  // People can work again: same password, same photo, next receipt number
  const { db, session } = await signIn(staff.email, staff.password)
  const { session_id } = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url'))
  await setup.from('sesi_lolos_otp').insert({ id_sesi: session_id, id_pengguna: staff.id })
  assert.deepEqual(await bytes(db), original)
  assert.equal((await db.from('penerimaan').select('nama_donatur').eq('id', receipt).single()).data.nama_donatur, 'Donatur "Uji", \\ ; é')
  await call({ db }, 'ajukan_penerimaan', { id: draft })
  const again = await signIn(treasurer.email, treasurer.password)
  const claims = JSON.parse(Buffer.from(again.session.access_token.split('.')[1], 'base64url'))
  await setup.from('sesi_lolos_otp').insert({ id_sesi: claims.session_id, id_pengguna: treasurer.id })
  await call({ db: again.db }, 'verifikasi_penerimaan', { id: draft })
  console.log('Restored: every table is equal, sign-in, photos and new receipts work.')
} finally {
  rmSync(drive, { recursive: true, force: true })
}
