'use client'
import { Field } from '@/components/form'
import { ownerLabel } from '@/lib/access'
import { formatRupiah } from '@/lib/format'
import { groupBy } from '@/lib/group'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@/lib/use-query'

export const useAccounts = () =>
  useQuery(() =>
    supabase.from('saldo_rekening_kini').select('id, nama, jenis, saldo, id_divisi, id_unit, divisi(nama), unit(nama)').eq('aktif', true).order('nama').order('id'),
  )
export const sameOwner = (a, b) => a.id_divisi === b.id_divisi && a.id_unit === b.id_unit

/** Accounts grouped by owner, with their balance. */
export default function AccountSelect({ label, accounts = [], value, onChange }) {
  const groups = groupBy(accounts, (a) => ownerLabel(a.divisi, a.unit)).sort(([a], [b]) => a.localeCompare(b))
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">Pilih</option>
        {groups.map(([owner, list]) => (
          <optgroup key={owner} label={owner}>
            {list.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nama}, {formatRupiah(a.saldo)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </Field>
  )
}
