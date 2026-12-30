import { withSupabase } from 'npm:@supabase/server@1'

/** Called by Supabase Cron at 07.00 WIB (FR-7.5). The rules are in the database function. */
export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    const { error } = await ctx.supabaseAdmin.rpc('tugas_harian', { rahasia: req.headers.get('x-rahasia') })
    if (!error) return Response.json({})
    const denied = error.code === '42501'
    if (!denied) console.error('Daily tasks failed', error.message)
    return Response.json({ pesan: 'Tugas harian gagal.' }, { status: denied ? 403 : 500 })
  }),
}
