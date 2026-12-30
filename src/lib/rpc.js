import { dbMessage } from './messages'
import { supabase } from './supabase'

/** Unwraps a Supabase result. Throws an Error whose message can be shown as is. */
export async function must(query) {
  const { data, error } = await query
  if (error) throw Object.assign(new Error(dbMessage(error)), { offline: !error.code })
  return data
}

export const rpc = (name, args) => must(supabase.rpc(name, args))
