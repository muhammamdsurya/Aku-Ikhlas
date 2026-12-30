import { withSupabase } from 'npm:@supabase/server@1'

const fail = (pesan: string, status = 400) => Response.json({ pesan }, { status })

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    const [session, admin] = await Promise.all([
      ctx.supabase.rpc('sesi_sah'),
      ctx.supabase.rpc('punya_peran', { roles: ['admin'] }),
    ])
    if (session.data !== true || admin.data !== true) return fail('Anda tidak berwenang melakukan tindakan ini.', 403)

    const body = await req.json()
    const nama = String(body.nama ?? '').trim()
    const email = String(body.email ?? '').trim().toLowerCase()
    const no_hp = String(body.no_hp ?? '').trim() || null
    if (!nama || !/^\S+@\S+\.\S+$/.test(email)) return fail('Isi nama dan email dengan benar.')

    // No password here. The user sets it through /lupa-sandi (FR-1.3).
    const { data, error } = await ctx.supabaseAdmin.auth.admin.createUser({ email, email_confirm: true })
    if (error) {
      return error.code === 'email_exists' ? fail('Email ini sudah terdaftar.') : fail('Pengguna gagal dibuat. Coba lagi.', 500)
    }
    const saved = await ctx.supabaseAdmin.from('pengguna').insert({ id: data.user.id, nama, email, no_hp, dibuat_oleh: ctx.jwtClaims.sub })
    if (saved.error) {
      await ctx.supabaseAdmin.auth.admin.deleteUser(data.user.id)
      return fail('Pengguna gagal dibuat. Coba lagi.', 500)
    }
    return Response.json({ id: data.user.id })
  }),
}
