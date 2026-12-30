import { must } from './rpc'
import { supabase } from './supabase'

/** Tells the bell in the header to count again. */
export const READ_EVENT = 'notices-read'

/** Marks one notification as read, or all of them. RLS limits it to the user's own rows. */
export async function markRead(id) {
  const query = supabase.from('notifikasi').update({ dibaca_pada: new Date().toISOString() }).is('dibaca_pada', null)
  await must(id ? query.eq('id', id) : query)
  window.dispatchEvent(new Event(READ_EVENT))
}
