'use client'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { SearchX, Send } from 'lucide-react'
import Choice from '@/components/choice'
import { Card, Pair } from '@/components/detail'
import { Button, Field, Modal, MoneyInput, Notice, inputClass } from '@/components/form'
import OwnerFields, { firstOwner } from '@/components/owner-fields'
import PhotoInput from '@/components/photo-input'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { getDraft, sendDraft } from '@/lib/draf-offline'
import { formatRupiah, today } from '@/lib/format'
import { accountsOf, categoriesOf, loadOptions, pick } from '@/lib/options'
import { must, rpc } from '@/lib/rpc'
import { PAYMENT, RECEIPT_KIND } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useIdParam } from '@/lib/use-id-param'
import { useQuery } from '@/lib/use-query'

const NOTES = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100]
const KINDS = Object.entries(RECEIPT_KIND).map(([key, [label, icon]]) => [key, label, icon])
const COLUMNS =
  'id, id_klien, jenis, tanggal, id_divisi, id_unit, id_program, id_jenis_dana, id_kategori, id_rekening, nilai, cara_bayar, nama_donatur, no_hp_donatur, keterangan'

export default function ReceiptForm() {
  const { scope, user } = useSession()
  const id = useIdParam()
  const params = useSearchParams()
  const editing = params.has('id')
  const draftId = params.get('draf')
  const start = useQuery(async () => {
    try {
      const draft = draftId && (await getDraft(draftId, user.id))
      const [options, rows] = await Promise.all([
        loadOptions(scope),
        draftId ? (draft ? [draft.data] : []) : editing
          ? must(supabase.from('penerimaan').select(`${COLUMNS}, hitung_kotak_infaq(pecahan, saksi_1, saksi_2)`).match({ id, status: 'draf', dibuat_oleh: user.id }))
          : [{}],
      ])
      return { data: rows.map((row) => ({ options, row, photos: draft?.files })) }
    } catch (error) {
      return { error }
    }
  }, [scope.id, id, draftId], { offline: !editing })
  return (
    <QueryState query={start} icon={SearchX} empty="Data tidak ditemukan">
      {([data]) => <Form key={`${scope.id}${data.row.id_klien}`} {...data} scope={scope} />}
    </QueryState>
  )
}

function Form({ options, scope, row, photos = [] }) {
  const { user } = useSession()
  const router = useRouter()
  const [values, setValues] = useState(() => {
    const { hitung_kotak_infaq: count, ...saved } = row
    const filled = Object.fromEntries(Object.entries(saved).filter(([, v]) => v !== null))
    return {
      id_klien: crypto.randomUUID(), // UG-10
      jenis: 'uang', tanggal: today(), cara_bayar: 'tunai', id_jenis_dana: '', id_kategori: '', id_rekening: '',
      pecahan: count?.pecahan ?? {}, saksi_1: count?.saksi_1 ?? '', saksi_2: count?.saksi_2 ?? '',
      ...firstOwner(scope), ...filled,
    }
  })
  const [files, setFiles] = useState(photos)
  const [{ busy, error }, run] = useAction()
  const [duplicate, setDuplicate] = useState(null)
  const set = (patch) => setValues((old) => ({ ...old, ...patch }))
  const input = (name) => ({ name, value: values[name] ?? '', onChange: (e) => set({ [name]: e.target.value }) })

  const is = (...kinds) => kinds.includes(values.jenis)
  const fund = options.funds.find((f) => f.id === values.id_jenis_dana)
  const categories = categoriesOf(options, 'masuk', fund)
  const box = is('kotak_infaq') && categories.find((c) => /kotak/i.test(c.nama))?.id
  const category = pick(categories, values.id_kategori) || box || ''
  const accounts = accountsOf(options, values.id_divisi, values.id_unit)
  const account = pick(accounts, values.id_rekening)
  const counted = NOTES.reduce((sum, n) => sum + n * (values.pecahan[n] || 0), 0)

  const open = (id) => router.push(`/penerimaan/detail?id=${id}`)
  function save(send) {
    run(async () => {
      const data = { ...values, id_kategori: category, id_rekening: account }
      for (const key in data) if (data[key] === '') data[key] = null
      const saved = await sendDraft({ id: data.id_klien, owner: user.id, kind: 'penerimaan', data, files }, send)
      if (!saved) return router.push('/penerimaan')
      if (send && saved.status === 'draf' && saved.dugaan_ganda) return setDuplicate(saved.id)
      open(saved.id)
    })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(true)
      }}
      className="enter mx-auto grid max-w-2xl gap-4"
    >
      <Card>
        <Choice label="Jenis" name="kind" items={KINDS} value={values.jenis} onChange={(jenis) => set({ jenis })} columns="grid-cols-3 sm:grid-cols-5" />
        {is('kotak_infaq') ? (
          <NoteCounter values={values.pecahan} total={counted} onChange={(pecahan) => set({ pecahan })} />
        ) : (
          <Field label={is('barang') ? 'Perkiraan nilai' : 'Nilai'}>
            <MoneyInput defaultValue={values.nilai} onValue={(nilai) => set({ nilai })} required className="h-16! text-2xl font-bold" />
          </Field>
        )}
      </Card>

      <Card>
        <OwnerFields options={options} scope={scope} values={values} set={set} withFund={!is('belum_teridentifikasi')} />
        {!is('belum_teridentifikasi', 'saldo_awal') && (
          <Field label="Kategori">
            <select value={category} onChange={(e) => set({ id_kategori: e.target.value })} required>
              <option value="">Pilih</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nama}
                </option>
              ))}
            </select>
          </Field>
        )}
        {is('uang', 'belum_teridentifikasi') && <Choice label="Cara bayar" name="payment" items={Object.entries(PAYMENT)} value={values.cara_bayar} onChange={(cara_bayar) => set({ cara_bayar })} />}
        {!is('barang') && (
          <Field label="Masuk ke" hint={values.id_divisi && !accounts.length ? 'Belum ada rekening. Hubungi Bendahara.' : undefined}>
            <select value={account} onChange={(e) => set({ id_rekening: e.target.value })} required>
              <option value="">Pilih</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nama}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Tanggal">
          <input type="date" {...input('tanggal')} max={today()} required className="min-w-0" />
        </Field>
      </Card>

      <Card>
        {is('kotak_infaq') && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Saksi 1">
              <input {...input('saksi_1')} required maxLength={80} autoComplete="off" />
            </Field>
            <Field label="Saksi 2">
              <input {...input('saksi_2')} required maxLength={80} autoComplete="off" />
            </Field>
          </div>
        )}
        {is('uang', 'barang', 'belum_teridentifikasi') && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Donatur (opsional)">
              <input {...input('nama_donatur')} maxLength={80} autoComplete="off" placeholder="Hamba Allah" />
            </Field>
            <Field label="Nomor HP (opsional)">
              <input type="tel" {...input('no_hp_donatur')} maxLength={20} autoComplete="off" />
            </Field>
          </div>
        )}
        <PhotoInput label={['transfer', 'qris'].includes(values.cara_bayar) && is('uang', 'belum_teridentifikasi') ? 'Foto bukti' : 'Foto (opsional)'} files={files} onChange={setFiles} />
        <Field label="Keterangan (opsional)">
          <input {...input('keterangan')} maxLength={200} autoComplete="off" />
        </Field>
      </Card>

      <Notice>{error}</Notice>
      <Pair>
        <Button variant="soft" disabled={busy} onClick={(e) => e.currentTarget.form.reportValidity() && save(false)}>
          Simpan draf
        </Button>
        <Button type="submit" variant="accent" busy={busy}>
          <Send className="size-5" aria-hidden="true" />
          Kirim
        </Button>
      </Pair>

      {duplicate && (
        <Modal title="Mungkin sudah dicatat" onClose={() => setDuplicate(null)}>
          <p>Ada data lain dengan tanggal, nilai, dan rekening yang sama.</p>
          <Notice>{error}</Notice>
          <Button
            variant="accent"
            busy={busy}
            onClick={() =>
              run(async () => {
                await rpc('ajukan_penerimaan', { id: duplicate })
                open(duplicate)
              })
            }
          >
            Tetap kirim
          </Button>
          <Button variant="soft" disabled={busy} onClick={() => setDuplicate(null)}>
            Periksa lagi
          </Button>
        </Modal>
      )}
    </form>
  )
}

/** FR-3.2 */
function NoteCounter({ values, total, onChange }) {
  return (
    <div className="grid gap-3">
      <div className="pattern rounded-kartu p-4 text-white">
        <p className="text-sm">Total</p>
        <output className="block text-3xl font-bold tabular-nums">{formatRupiah(total)}</output>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {NOTES.map((n) => (
          <label key={n} className="grid gap-1 text-sm font-medium tabular-nums">
            {formatRupiah(n)}
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              aria-label={`Lembar ${formatRupiah(n)}`}
              value={values[n] || ''}
              onChange={(e) => onChange({ ...values, [n]: Number(e.target.value.replace(/\D/g, '').slice(0, 5)) })}
              className={inputClass}
            />
          </label>
        ))}
      </div>
    </div>
  )
}
