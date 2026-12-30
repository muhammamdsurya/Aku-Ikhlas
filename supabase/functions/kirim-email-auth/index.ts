import { withSupabase } from 'npm:@supabase/server@1'
import { Webhook } from 'npm:standardwebhooks@1.0.0'
import { sendCode } from '../_shared/email.ts'

const TITLES = { recovery: 'Kode atur kata sandi' }

/** Supabase Auth "Send Email" hook. */
export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    let event
    try {
      const secret = Deno.env.get('SEND_EMAIL_HOOK_SECRET')!.replace('v1,whsec_', '')
      event = new Webhook(secret).verify(await req.text(), Object.fromEntries(req.headers))
    } catch {
      return Response.json({ error: { http_code: 401, message: 'Invalid signature' } }, { status: 401 })
    }
    const title = TITLES[event.email_data.email_action_type]
    if (!title) return Response.json({ error: { http_code: 400, message: 'Unsupported email type' } }, { status: 400 })
    await sendCode(ctx.supabaseAdmin, event.user.email, title, event.email_data.token)
    return Response.json({})
  }),
}
