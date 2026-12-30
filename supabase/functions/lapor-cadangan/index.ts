import { createHash, timingSafeEqual } from 'node:crypto'
import { withSupabase } from 'npm:@supabase/server@1'

const secret = Deno.env.get('RAHASIA_CADANGAN')
const hash = (text: string) => createHash('sha256').update(text).digest()

/** Called by GitHub Actions after the nightly backup (NF-5). */
export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    if (!secret || !timingSafeEqual(hash(req.headers.get('x-rahasia') ?? ''), hash(secret))) {
      return Response.json({ pesan: 'Anda tidak berwenang melakukan tindakan ini.' }, { status: 403 })
    }
    const { berhasil } = await req.json().catch(() => ({}))
    const { error } = await ctx.supabaseAdmin.rpc('catat_cadangan', { berhasil: berhasil === true })
    if (error) console.error('Backup report failed', error.message)
    return Response.json({}, { status: error ? 500 : 200 })
  }),
}
