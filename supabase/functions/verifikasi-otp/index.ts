import { withSupabase } from 'npm:@supabase/server@1'
import { hashCode, otpState, sha256 } from '../_shared/otp.ts'

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    const { sub: akun, session_id: sesi } = ctx.jwtClaims
    const state = await otpState(ctx, akun)
    if (state !== 'perlu_otp') return Response.json({ status: state })

    const { kode, token_perangkat } = await req.json()
    if (typeof kode === 'string' && /^\d{6}$/.test(kode)) {
      const token = crypto.randomUUID() + crypto.randomUUID()
      const { data: status, error } = await ctx.supabaseAdmin.rpc('cek_otp', {
        akun, sesi, hash: await hashCode(akun, kode), hash_perangkat: await sha256(token),
      })
      if (error) throw error
      return Response.json(status === 'lolos' ? { status, token_perangkat: token } : { status })
    }
    if (typeof token_perangkat === 'string') {
      const { data: trusted, error } = await ctx.supabaseAdmin.rpc('cek_perangkat', { akun, sesi, hash: await sha256(token_perangkat) })
      if (error) throw error
      if (trusted) return Response.json({ status: 'lolos' })
    }
    return Response.json({ status: 'perlu_otp' })
  }),
}
