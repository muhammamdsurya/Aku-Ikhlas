import assert from 'node:assert/strict'
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { today } from '../../src/lib/format.js'
import { attach, call, connectUser, createAccount, createUser, insertRow, loadMaster, loadUnits, publicEnv, receive, setup, signIn, sql } from './helpers.js'

let id, fund, category, users, server
const inbox = [] // what the push service received
const unwrap = ({ data, error }) => {
  if (error) throw new Error(error.message)
  return data
}
const secret = () => sql(`select decrypted_secret from vault.decrypted_secrets where name = 'rahasia_cron'`)
const functionUrl = (name) => `${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/${name}`
const days = (n) => new Date(Date.parse(today()) + n * 86_400_000).toISOString().slice(0, 10)
async function until(check) {
  for (let i = 0; i < 100; i++) {
    const found = await check()
    if (found) return found
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error('Nothing arrived')
}

/** A phone: its keys, and its address at the push service of this test. */
async function phone(user, path) {
  const pair = createECDH('prime256v1')
  pair.generateKeys()
  const auth = randomBytes(16)
  const endpoint = `http://host.docker.internal:${server.address().port}/${path}`
  await insertRow('langganan_notifikasi', { id_pengguna: user.id, endpoint, kunci: { p256dh: pair.getPublicKey('base64url'), auth: auth.toString('base64url') } })
  /** RFC 8291, aes128gcm with one record */
  const open = (body) => {
    const sender = body.subarray(21, 21 + body[20])
    const shared = pair.computeSecret(sender)
    const key = hkdfSync('sha256', shared, auth, Buffer.concat([Buffer.from('WebPush: info\0'), pair.getPublicKey(), sender]), 32)
    const derive = (info, size) => Buffer.from(hkdfSync('sha256', key, body.subarray(0, 16), `Content-Encoding: ${info}\0`, size))
    const cipher = createDecipheriv('aes-128-gcm', derive('aes128gcm', 16), derive('nonce', 12))
    const text = body.subarray(21 + body[20])
    cipher.setAuthTag(text.subarray(-16))
    return JSON.parse(Buffer.concat([cipher.update(text.subarray(0, -16)), cipher.final()]).toString().replace(/\x02\0*$/, ''))
  }
  return { endpoint, open }
}
const draft = (user, more) =>
  call(user, 'simpan_pengajuan', {
    data: { id_klien: crypto.randomUUID(), jenis: 'langsung', keperluan: 'Sembako', tanggal_dibutuhkan: today(), id_divisi: id.SOS, id_jenis_dana: fund['Infaq rutin (GEBU)'], ...more },
    rincian: [{ uraian: 'x', id_kategori: category['keluar/Sembako'], jumlah: 1, harga_satuan: 75_000 }],
  })
const told = async (link, judul) => unwrap(await setup.from('notifikasi').select('id_pengguna, judul, perlu_email').match({ tautan: link, judul }))

before(async () => {
  ;[id, { fund, category }] = await Promise.all([loadUnits(), loadMaster()])
  const make = (name, ...assignments) => createUser(`n-${name}`, assignments)
  const [staff, head, otherHead, oldHead, offHead, treasurer, chair, audit, admin] = await Promise.all([
    make('staf', { peran: 'staf', id_divisi: id.SOS }),
    make('kepala', { peran: 'kepala', id_divisi: id.SOS }),
    make('kepala-lain', { peran: 'kepala', id_divisi: id.PDK }),
    make('kepala-lama', { peran: 'kepala', id_divisi: id.SOS, berakhir: '2026-06-30' }),
    make('kepala-nonaktif', { peran: 'kepala', id_divisi: id.SOS }),
    make('bendahara', { peran: 'bendahara' }),
    make('ketua', { peran: 'ketua' }),
    make('pengawas', { peran: 'pengawas' }),
    make('admin', { peran: 'admin' }),
  ])
  users = { staff, head, otherHead, oldHead, offHead, treasurer, chair, audit, admin }
  unwrap(await setup.from('pengguna').update({ aktif: false }).eq('id', offHead.id))
  server = createServer((req, res) => {
    const parts = []
    req.on('data', (d) => parts.push(d)).on('end', () => {
      inbox.push({ path: req.url, headers: req.headers, body: Buffer.concat(parts) })
      res.writeHead(req.url === '/gone' ? 410 : 201).end()
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
})
after(async () => {
  await setup.from('langganan_notifikasi').delete().like('endpoint', 'http://host.docker.internal%')
  server.close()
})

test('T-11 (AK-3, FR-7.4) a request tells only people who may act on it, on every stage', async () => {
  const account = await createAccount(id.SOS)
  await receive(users.staff, users.treasurer, { nilai: 500_000, id_divisi: id.SOS, id_rekening: account.id, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_kategori: category['masuk/Infaq transfer'] })
  const { id: row } = await draft(users.staff)
  const link = `/pengajuan/detail?id=${row}`
  await call(users.staff, 'ajukan_pengajuan', { id: row })
  await call(users.head, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await call(users.treasurer, 'putuskan_pengajuan', { id: row, hasil: 'setuju' })
  await attach(users.treasurer, 'pencairan', row)
  const [first] = await told(link, 'Menunggu persetujuan')
  assert.equal(first.perlu_email, true)

  // Every receiver, checked against the assignments of today
  const outside = sql(`select count(*) from notifikasi n join pengajuan r on r.id = '${row}' where n.tautan = '${link}' and n.id_pengguna <> r.id_pemohon and not exists (
    select 1 from penugasan a join pengguna u on u.id = a.id_pengguna and u.aktif where a.id_pengguna = n.id_pengguna and hari_ini() between a.mulai and coalesce(a.berakhir, 'infinity')
      and (a.peran in ('bendahara', 'ketua') or a.peran = 'kepala' and a.id_divisi = r.id_divisi))`)
  assert.equal(outside, '0')
  const seen = new Set(unwrap(await setup.from('notifikasi').select('id_pengguna').eq('tautan', link)).map((n) => n.id_pengguna))
  assert.deepEqual([users.staff, users.head, users.treasurer].map((u) => seen.has(u.id)), [true, true, true])
  for (const u of [users.otherHead, users.oldHead, users.offHead, users.audit, users.admin]) assert.equal(seen.has(u.id), false)

  // The list in the app is private
  assert.equal(unwrap(await users.otherHead.db.from('notifikasi').select('id').eq('tautan', link)).length, 0)
  const own = unwrap(await users.head.db.from('notifikasi').select('id, id_pengguna').eq('tautan', link))
  assert.ok(own.length === 1 && own[0].id_pengguna === users.head.id)
  unwrap(await users.otherHead.db.from('notifikasi').update({ dibaca_pada: new Date().toISOString() }).eq('id', own[0].id))
  assert.equal(unwrap(await setup.from('notifikasi').select('dibaca_pada').eq('id', own[0].id).single()).dibaca_pada, null)
  assert.match((await users.head.db.from('notifikasi').update({ isi: 'x' }).eq('id', own[0].id)).error.message, /permission denied/)
})

test('T-11 (FR-7.4, FR-7.7) cron sends the push to the phone of the right person, encrypted, without account numbers', async () => {
  const [mine, other, off] = await Promise.all([phone(users.head, 'mine'), phone(users.otherHead, 'other'), phone(users.offHead, 'off'), phone(users.head, 'gone')])
  // Older tests may have used up the rows of one run and the mails of today
  sql(`update notifikasi set push_pada = now(), email_pada = now() where push_pada is null or email_pada is null; delete from email_terkirim where jenis = 'notifikasi'`)
  const { id: row } = await draft(users.staff, { keperluan: 'Kirim ke 1234 5678-90' })
  await call(users.staff, 'ajukan_pengajuan', { id: row })
  await insertRow('notifikasi', { id_pengguna: users.offHead.id, judul: 'x', isi: 'x', tautan: '/' })
  sql(`select public.panggil_fungsi('kirim-notifikasi')`)

  const link = `/pengajuan/detail?id=${row}`
  const got = await until(() => inbox.filter((m) => m.path === '/mine').map((m) => ({ ...m, message: mine.open(m.body) })).find((m) => m.message.tautan === link))
  assert.deepEqual(got.message, { judul: 'Menunggu persetujuan', isi: 'Kirim ke ***, Rp75.000', tautan: link })
  assert.equal(got.headers['content-encoding'], 'aes128gcm')

  // Signed with the VAPID key the browser knows
  const [, token, key] = got.headers.authorization.match(/^vapid t=([^,]+), k=(.+)$/)
  assert.equal(key, readFileSync('.env.local', 'utf8').match(/VAPID_PUBLIC_KEY=(\S+)/)[1])
  const raw = Buffer.from(key, 'base64url')
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } })
  const [head, claims, signature] = token.split('.')
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')))

  await until(async () => !unwrap(await setup.from('langganan_notifikasi').select('id').like('endpoint', '%/gone')).length) // 410
  assert.equal(inbox.some((m) => m.path === '/off'), false)
  assert.equal(inbox.filter((m) => m.path === '/other').some((m) => other.open(m.body).tautan === link), false)
  assert.ok(off.endpoint)
  // A second run sends nothing twice
  const before = inbox.length
  assert.equal((await fetch(functionUrl('kirim-notifikasi'), { method: 'POST', headers: { 'x-rahasia': secret() } })).status, 200)
  assert.equal(inbox.slice(before).some((m) => m.path === '/mine' && mine.open(m.body).tautan === link), false)
  // Mail for the same row, counted
  const mails = await until(async () => {
    const rows = unwrap(await setup.from('email_terkirim').select('jenis').eq('tujuan', users.head.email).eq('jenis', 'notifikasi'))
    return rows.length && rows
  })
  assert.ok(mails.length >= 1)
  assert.equal(unwrap(await setup.from('email_terkirim').select('id').eq('tujuan', users.otherHead.email)).length, 0)
})

test('FR-7.6 after 80 mails in a day only OTP is left', () => {
  const pending = `insert into notifikasi (id_pengguna, judul, isi, tautan, perlu_email) select '${users.head.id}', 'x', 'x', '/', true from generate_series(1, 90)`
  const take = `select jsonb_array_length(ambil_notifikasi((select decrypted_secret from vault.decrypted_secrets where name = 'rahasia_cron')) -> 'email')`
  const run = (used) =>
    sql(`begin; delete from email_terkirim; update notifikasi set email_pada = now(), push_pada = now(); ${pending};
      insert into email_terkirim (tujuan, jenis) select 'x', case when g % 2 = 0 then 'otp' else 'notifikasi' end from generate_series(1, ${used}) g; ${take}; ${take}; rollback;`)
      .split('\n').filter((l) => /^\d+$/.test(l)).slice(-2)
  assert.deepEqual(run(0).map(Number), [80, 10]) // counted after sending, by the Edge Function
  assert.deepEqual(run(75).map(Number), [5, 5])
  assert.deepEqual(run(80).map(Number), [0, 0])
})

test('FR-7.5 LPJ reminders on day -3, day 0 and every late day, once per day', async () => {
  const account = await createAccount(id.SOS)
  const mover = await createUser('n-pindah', [{ peran: 'staf', id_divisi: id.SOS, berakhir: '2026-06-30' }, { peran: 'staf', id_divisi: id.PDK }])
  const advance = (left, by = users.staff) =>
    insertRow('pengajuan', {
      id_klien: crypto.randomUUID(), jenis: 'uang_muka', keperluan: `Sisa ${left}`, tanggal_dibutuhkan: '2026-11-01', tanggal_selesai_kegiatan: days(left - 14), nilai: 1000,
      id_divisi: id.SOS, id_jenis_dana: fund['Infaq rutin (GEBU)'], id_pemohon: by.id, status: 'dicairkan', id_rekening_asal: account.id, dicairkan_pada: '2026-11-01', nomor_bukti: `UJI/${crypto.randomUUID()}`,
    })
  const rows = await Promise.all([4, 3, 2, 1, 0, -1, -9].map((n) => advance(n)))
  const moved = await advance(-2, mover)
  const run = `select tugas_harian((select decrypted_secret from vault.decrypted_secrets where name = 'rahasia_cron'))`
  const out = sql(`begin; ${run}; ${run};
    select '#', r.keperluan, n.judul, n.perlu_email, count(*) from notifikasi n join pengajuan r on n.tautan = '/pengajuan/detail?id=' || r.id
      where r.id in (${rows.map((r) => `'${r.id}'`)}) and n.id_pengguna = '${users.staff.id}' group by 2, 3, 4 order by 2;
    select '@', n.id_pengguna from notifikasi n where n.tautan = '/pengajuan/detail?id=${moved.id}';
    select '!', count(*) from notifikasi n where n.id_pengguna = '${users.admin.id}' and n.judul = 'Cadangan malam tidak ada'; rollback;`).split('\n')
  assert.deepEqual(out.filter((l) => l.startsWith('#')), [
    '#|Sisa -1|LPJ terlambat 1 hari|t|1',
    '#|Sisa -9|LPJ terlambat 9 hari|t|1',
    '#|Sisa 0|LPJ jatuh tempo hari ini|f|1',
    '#|Sisa 3|LPJ jatuh tempo 3 hari lagi|f|1',
  ])
  // AK-3: who left the division hears nothing, its head does
  const heads = out.filter((l) => l.startsWith('@')).map((l) => l.slice(2))
  assert.ok(heads.includes(users.head.id) && !heads.includes(mover.id) && !heads.includes(users.otherHead.id) && !heads.includes(users.offHead.id))
  assert.ok(out.includes('!|1'))
  await setup.from('pengajuan').update({ status: 'selesai' }).in('id', [...rows, moved].map((r) => r.id)) // no late LPJ left for other tests
})

test('AK-4 only cron can start the senders', async () => {
  for (const name of ['kirim-notifikasi', 'tugas-harian']) {
    for (const headers of [{}, { 'x-rahasia': 'salah' }, { Authorization: `Bearer ${users.admin.session.access_token}` }]) {
      assert.equal((await fetch(functionUrl(name), { method: 'POST', headers })).status, 403, name)
    }
  }
  for (const [name, args] of [['ambil_notifikasi', { rahasia: 'x' }], ['tugas_harian', { rahasia: 'x' }], ['panggil_fungsi', { nama: 'x' }], ['cek_rahasia_cron', { rahasia: 'x' }], ['kabari_harian', { penerima: [], judul: '', isi: '', tautan: '' }]]) {
    for (const db of [users.admin.db, connectUser()]) assert.match((await db.rpc(name, args)).error.message, /permission denied/, name)
  }
  assert.equal((await fetch(functionUrl('tugas-harian'), { method: 'POST', headers: { 'x-rahasia': secret() } })).status, 200)
})

test('FR-7.4 a phone can only be registered at a known push service and belongs to the last user', async () => {
  const kunci = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }
  const save = (user, endpoint, k = kunci) => call(user, 'simpan_langganan', { endpoint, kunci: k })
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.jahat.test/x', 'https://jahat.test/fcm.googleapis.com/x', 'https://x@fcm.googleapis.com/x', 'https://169.254.169.254/x', 'https://jahat.testpush.apple.com/x', '']) {
    await assert.rejects(save(users.head, bad), /belum didukung/, bad)
  }
  const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
  await assert.rejects(save(users.head, endpoint, { auth: 'x' }), /belum didukung/)
  await save(users.head, endpoint)
  await call(users.otherHead, 'hapus_langganan', { endpoint }) // not theirs
  const owner = async () => unwrap(await setup.from('langganan_notifikasi').select('id_pengguna').eq('endpoint', endpoint)).map((l) => l.id_pengguna)
  assert.deepEqual(await owner(), [users.head.id])
  await save(users.staff, endpoint)
  assert.deepEqual(await owner(), [users.staff.id])
  await call(users.staff, 'hapus_langganan', { endpoint })
  assert.deepEqual(await owner(), [])
  for (const host of ['web.push.apple.com', 'updates.push.services.mozilla.com', 'wns2-sg2p.notify.windows.com']) {
    await save(users.staff, `https://${host}/${crypto.randomUUID()}`)
  }
  await setup.from('langganan_notifikasi').delete().eq('id_pengguna', users.staff.id)
  const guest = await createUser('n-tanpa-otp', [{ peran: 'ketua' }], { otp: false })
  await assert.rejects(save(guest, endpoint), /masuk kembali/)
})

test('FR-7.2 FR-7.3 sign-ins, failed sign-ins and exports are on record, for ketua and pengawas only', async () => {
  const email = `gagal.${crypto.randomUUID().slice(0, 8)}@uji.test`
  const guest = connectUser()
  await Promise.all(Array.from({ length: 14 }, () => guest.rpc('catat_gagal_masuk', { email: ` ${email.toUpperCase()}` }).then(unwrap)))
  for (const bad of ['', 'bukan-email', `${'x'.repeat(300)}@uji.test`, null]) assert.equal((await guest.rpc('catat_gagal_masuk', { email: bad })).error, null)
  const failed = (user) => user.db.from('jejak_audit').select('nilai_baru').eq('tindakan', 'masuk_gagal').eq('nilai_baru->>email', email).then(unwrap)
  assert.equal((await failed(users.audit)).length, 10)
  assert.deepEqual((await failed(users.chair))[0].nilai_baru, { email, sumber: 'laporan browser' })
  for (const user of [users.admin, users.treasurer, users.head]) assert.equal((await failed(user)).length, 0)

  assert.match((await guest.rpc('catat_kejadian', { tindakan: 'masuk' })).error.message, /permission denied/)
  await assert.rejects(call(users.head, 'catat_kejadian', { tindakan: 'cadangan', rincian: { berhasil: true } }), /tidak valid/)
  await assert.rejects(call(users.head, 'catat_kejadian', { tindakan: 'ekspor', rincian: { x: 'x'.repeat(2000) } }), /tidak valid/)
  await call(users.head, 'catat_kejadian', { tindakan: 'ekspor', rincian: { berkas: 'Laporan.pdf' } })
  const [row] = unwrap(await users.audit.db.from('jejak_audit').select('tindakan, nilai_baru').eq('id_pengguna', users.head.id).eq('tindakan', 'ekspor'))
  assert.deepEqual(row.nilai_baru, { berkas: 'Laporan.pdf' })
})

test('FR-7.2 a repeated sign-in entry counts once per session', async () => {
  const user = await createUser('masuk-sekali', [{ peran: 'staf', id_divisi: id.SOS }])
  const entries = async (action) => unwrap(await users.audit.db.from('jejak_audit').select('id').eq('id_pengguna', user.id).eq('tindakan', action)).length
  const send = (who, action) => Promise.all([1, 2, 3].map(() => call(who, 'catat_kejadian', { tindakan: action })))
  await send(user, 'masuk')
  assert.equal(await entries('masuk'), 1)
  await send(await signIn(user.email, user.password), 'masuk') // a second device
  assert.equal(await entries('masuk'), 2)
  await send(user, 'ekspor')
  assert.equal(await entries('ekspor'), 3)
})

test('NF-5 the nightly backup reports with its secret, a failure tells admins only', async () => {
  const key = readFileSync('supabase/.env', 'utf8').match(/RAHASIA_CADANGAN=(\S+)/)[1]
  const report = (secret, body) =>
    fetch(functionUrl('lapor-cadangan'), { method: 'POST', headers: secret && { 'x-rahasia': secret }, body: JSON.stringify(body) }).then((r) => r.status)
  const last = async () => (await call(users.admin, 'status_sistem')).cadangan
  const alerts = async (user) => unwrap(await user.db.from('notifikasi').select('id').eq('judul', 'Cadangan malam gagal')).length

  const before = await last()
  for (const secret of [undefined, 'salah', `${key}x`]) assert.equal(await report(secret, { berhasil: true }), 403)
  assert.deepEqual(await last(), before)
  assert.equal(await report(key, { berhasil: true }), 200)
  assert.equal((await last()).berhasil, true)
  const count = await alerts(users.admin)
  assert.equal(await report(key, { berhasil: false }), 200)
  assert.equal((await last()).berhasil, false)
  assert.equal(await alerts(users.admin), count + 1)
  assert.equal(await report(key, 'rusak'), 200) // anything unclear counts as a failure
  assert.equal((await last()).berhasil, false)
  for (const user of [users.chair, users.treasurer, users.head]) assert.equal(await alerts(user), 0)
  for (const user of [users.admin, users.chair]) await assert.rejects(call(user, 'catat_cadangan', { berhasil: true }), /permission denied/)
})
