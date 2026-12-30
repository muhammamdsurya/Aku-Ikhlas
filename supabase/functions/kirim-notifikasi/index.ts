import { Buffer } from 'node:buffer'
import { createECDH } from 'node:crypto'
import { withSupabase } from 'npm:@supabase/server@1'
import webpush from 'npm:web-push@3.6.7'
import { sendNotices } from '../_shared/email.ts'

const app = Deno.env.get('APP_URL') ?? ''
function vapid() {
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')!
  const pair = createECDH('prime256v1')
  pair.setPrivateKey(Buffer.from(privateKey, 'base64url'))
  return { subject: app.startsWith('https://') ? app : 'https://example.com', publicKey: Buffer.from(pair.getPublicKey()).toString('base64url'), privateKey }
}

/** Called by Supabase Cron. Sends the notifications that are still waiting (FR-7.4, FR-7.6). */
export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    const { data, error } = await ctx.supabaseAdmin.rpc('ambil_notifikasi', { rahasia: req.headers.get('x-rahasia') })
    if (error) return Response.json({ pesan: 'Anda tidak berwenang melakukan tindakan ini.' }, { status: 403 })

    if (data.email.length) {
      try {
        await sendNotices(ctx.supabaseAdmin, data.email)
      } catch (e) {
        console.error('Mail failed', e.message) // tried again in the next minute
        await ctx.supabaseAdmin.from('notifikasi').update({ email_pada: null }).in('id', data.email.map((m) => m.id))
      }
    }

    // ponytail: a push is tried once. The list in the app keeps every notification.
    const gone = new Set<string>()
    const results = await Promise.allSettled(
      data.push.map(async ({ endpoint, keys, pesan }) => {
        const out = webpush.generateRequestDetails({ endpoint, keys }, JSON.stringify(pesan), { vapidDetails: vapid(), TTL: 86_400 })
        const res = await fetch(endpoint, { method: 'POST', headers: out.headers, body: out.body, redirect: 'error', signal: AbortSignal.timeout(10_000) })
        await res.body?.cancel()
        if (res.status === 404 || res.status === 410) gone.add(endpoint) // the phone removed the app
        else if (!res.ok) throw new Error(`Push ${res.status}`)
      }),
    )
    if (gone.size) await ctx.supabaseAdmin.from('langganan_notifikasi').delete().in('endpoint', [...gone])
    const failed = results.filter((r) => r.status === 'rejected')
    if (failed.length) console.error('Push failed', failed.length, failed[0].reason?.message)
    return Response.json({ email: data.email.length, push: data.push.length })
  }),
}
