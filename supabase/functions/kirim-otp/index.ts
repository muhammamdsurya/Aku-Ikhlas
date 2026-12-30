import { withSupabase } from 'npm:@supabase/server@1'
import { sendCode } from '../_shared/email.ts'
import { hashCode, otpState, randomCode } from '../_shared/otp.ts'

export default {
  fetch: withSupabase({ auth: 'user' }, async (_req, ctx) => {
    const { sub: userId, email } = ctx.jwtClaims
    const state = await otpState(ctx, userId)
    if (state !== 'perlu_otp') return Response.json({ status: state })

    const code = randomCode()
    const { data: allowed, error } = await ctx.supabaseAdmin.rpc('buat_otp', { akun: userId, hash: await hashCode(userId, code) })
    if (error) throw error
    if (!allowed) return Response.json({ status: 'terlalu_sering' })

    await sendCode(ctx.supabaseAdmin, email, 'Kode masuk Keuangan Al-Ikhlas', code)
    return Response.json({ status: 'terkirim' })
  }),
}
