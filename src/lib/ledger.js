import { supabase } from './supabase'

/** Adds the request id to LPJ rows, because the LPJ page opens by request. */
export async function withRequests({ data, error }) {
  const reports = data?.filter((m) => m.sumber === 'lpj').map((m) => m.id_sumber) ?? []
  if (!reports.length) return { data, error }
  const found = await supabase.from('lpj').select('id, id_pengajuan').in('id', reports)
  return { data: data.map((m) => ({ ...m, request: found.data?.find((l) => l.id === m.id_sumber)?.id_pengajuan })) }
}

/** Page of the document behind a ledger row, if it has one. */
export const sourceHref = (m) =>
  ({ penerimaan: `/penerimaan/detail?id=${m.id_sumber}`, pengajuan: `/pengajuan/detail?id=${m.id_sumber}`, lpj: m.request && `/pengajuan/lpj?id=${m.request}` })[m.sumber]
