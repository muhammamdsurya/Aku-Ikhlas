'use client'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Plus, SearchX, Send, Trash2 } from 'lucide-react'
import Choice from '@/components/choice'
import { Card, Pair } from '@/components/detail'
import { Button, Field, MoneyInput, Notice } from '@/components/form'
import FundCheck from '@/components/fund-check'
import OwnerFields, { firstOwner } from '@/components/owner-fields'
import PhotoInput from '@/components/photo-input'
import QueryState from '@/components/query-state'
import { useSession } from '@/components/session-provider'
import { getDraft, sendDraft } from '@/lib/draf-offline'
import { formatRupiah, today } from '@/lib/format'
import { categoriesOf, loadOptions, pick } from '@/lib/options'
import { must } from '@/lib/rpc'
import { REQUEST_KIND } from '@/lib/status'
import { supabase } from '@/lib/supabase'
import { useAction } from '@/lib/use-action'
import { useIdParam } from '@/lib/use-id-param'
import { useQuery } from '@/lib/use-query'

const KINDS = Object.entries(REQUEST_KIND).map(([key, [label, icon]]) => [key, label, icon])
const COLUMNS =
  'id, id_klien, jenis, keperluan, tanggal_dibutuhkan, tanggal_selesai_kegiatan, id_divisi, id_unit, id_program, id_jenis_dana, id_penerima, nama_penerima, id_lpj_asal'
const newItem = () => ({ key: crypto.randomUUID(), uraian: '', id_kategori: '', jumlah: '1', harga_satuan: null })
const amount = (text) => Number(String(text).replace(',', '.')) || 0
const lineTotal = (i) => Math.round(amount(i.jumlah) * (i.harga_satuan ?? 0) * 100) / 100

export default function RequestForm() {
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
        draftId
          ? (draft ? [{ ...draft.data, rincian_pengajuan: draft.items.map((i, n) => ({ ...i, urutan: n })) }] : [])
          : editing
          ? must(
              supabase
                .from('pengajuan')
                .select(`${COLUMNS}, rincian_pengajuan(urutan, uraian, id_kategori, jumlah, harga_satuan)`)
                .match({ id, id_pemohon: user.id })
                .in('status', ['draf', 'dikembalikan']),
            )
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
    const { rincian_pengajuan: saved, ...rest } = row
    const filled = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null))
    return {
      id_klien: crypto.randomUUID(), // UG-10
      jenis: 'langsung', keperluan: '', tanggal_dibutuhkan: today(), tanggal_selesai_kegiatan: '', id_jenis_dana: '', id_penerima: '', nama_penerima: '',
      ...firstOwner(scope), ...filled,
      items: saved?.length
        ? saved.sort((a, b) => a.urutan - b.urutan).map((i) => ({ ...i, key: crypto.randomUUID(), jumlah: String(i.jumlah).replace('.', ',') }))
        : [newItem()],
    }
  })
  const [files, setFiles] = useState(photos)
  const [{ busy, error }, run] = useAction()
  const set = (patch) => setValues((old) => ({ ...old, ...patch }))
  const input = (name) => ({ name, value: values[name] ?? '', onChange: (e) => set({ [name]: e.target.value }) })
  const setItem = (key, patch) => set({ items: values.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) })

  const fund = options.funds.find((f) => f.id === values.id_jenis_dana)
  const categories = categoriesOf(options, 'keluar', fund)
  const total = values.items.reduce((sum, i) => sum + lineTotal(i), 0)
  const fixed = !!values.id_lpj_asal // amount and fund follow the LPJ

  function save(send) {
    run(async () => {
      const { items, ...data } = values
      for (const key in data) if (data[key] === '') data[key] = null
      const saved = await sendDraft(
        { id: data.id_klien, owner: user.id, kind: 'pengajuan', data, items: items.map((i) => ({ uraian: i.uraian, id_kategori: pick(categories, i.id_kategori) || null, jumlah: amount(i.jumlah), harga_satuan: i.harga_satuan })), files },
        send,
      )
      router.push(saved ? `/pengajuan/detail?id=${saved.id}` : '/pengajuan')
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
      {!fixed && (
        <Card>
          <Choice label="Jenis" name="kind" items={KINDS} value={values.jenis} onChange={(jenis) => set({ jenis })} />
          <OwnerFields options={options} scope={scope} values={values} set={set} />
          {values.id_divisi && fund && (!fund.wajib_program || values.id_program) && <FundCheck request={values} value={total} />}
        </Card>
      )}
      <Card>
        <Field label="Keperluan">
          <input {...input('keperluan')} required maxLength={120} autoComplete="off" />
        </Field>
        <div className={`grid gap-4 ${values.jenis === 'uang_muka' ? 'sm:grid-cols-2' : ''}`}>
          <Field label="Dibutuhkan">
            <input type="date" {...input('tanggal_dibutuhkan')} required className="min-w-0" />
          </Field>
          {values.jenis === 'uang_muka' && (
            <Field label="Kegiatan selesai">
              <input type="date" {...input('tanggal_selesai_kegiatan')} required className="min-w-0" />
            </Field>
          )}
        </div>
        <Field label="Dibayar ke">
          <select value={values.id_penerima} onChange={(e) => set({ id_penerima: e.target.value })}>
            <option value="">{values.jenis === 'langsung' ? 'Tulis nama' : 'Saya sendiri atau tulis nama'}</option>
            {options.payees.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nama}
              </option>
            ))}
          </select>
        </Field>
        {!values.id_penerima && (
          <Field label={values.jenis === 'langsung' ? 'Nama penerima' : 'Nama penerima (opsional)'}>
            <input {...input('nama_penerima')} required={values.jenis === 'langsung'} maxLength={80} autoComplete="off" />
          </Field>
        )}
      </Card>

      <Card title="Rincian">
        <ul className="grid gap-4">
          {values.items.map((i, n) => (
            <li key={i.key}>
              <fieldset disabled={fixed} className="grid gap-3 rounded-kartu bg-latar p-3">
                <legend className="sr-only">Rincian {n + 1}</legend>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Field label="Uraian">
                      <input value={i.uraian} onChange={(e) => setItem(i.key, { uraian: e.target.value })} required maxLength={120} autoComplete="off" />
                    </Field>
                  </div>
                  {values.items.length > 1 && !fixed && (
                    <Button variant="danger" onClick={() => set({ items: values.items.filter((x) => x !== i) })} aria-label={`Hapus rincian ${n + 1}`} className="px-3.5">
                      <Trash2 className="size-5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                <Field label="Kategori">
                  <select value={pick(categories, i.id_kategori)} onChange={(e) => setItem(i.key, { id_kategori: e.target.value })} required>
                    <option value="">Pilih</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nama}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-[5.5rem_1fr] gap-3">
                  <Field label="Jumlah">
                    <input
                      value={i.jumlah}
                      onChange={(e) => setItem(i.key, { jumlah: e.target.value.replace(/[^\d,]/g, '').slice(0, 8) })}
                      inputMode="decimal"
                      pattern="\d+(,\d{1,2})?"
                      title="Contoh: 2 atau 2,5"
                      required
                      autoComplete="off"
                    />
                  </Field>
                  <Field label="Harga satuan">
                    <MoneyInput defaultValue={i.harga_satuan} onValue={(harga_satuan) => setItem(i.key, { harga_satuan })} required />
                  </Field>
                </div>
                <p className="text-right font-semibold tabular-nums">{formatRupiah(lineTotal(i))}</p>
              </fieldset>
            </li>
          ))}
        </ul>
        {!fixed && values.items.length < 50 && (
          <Button variant="soft" onClick={() => set({ items: [...values.items, newItem()] })}>
            <Plus className="size-5" aria-hidden="true" />
            Tambah rincian
          </Button>
        )}
        <div className="pattern flex items-baseline justify-between gap-3 rounded-kartu p-4 text-white">
          <span className="text-sm">Total</span>
          <output className="text-2xl font-bold tabular-nums">{formatRupiah(total)}</output>
        </div>
      </Card>

      <Card>
        <PhotoInput label="Penawaran atau foto (opsional)" files={files} onChange={setFiles} />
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
    </form>
  )
}
