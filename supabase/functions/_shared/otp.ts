const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')
const bytes = (text: string) => new TextEncoder().encode(text)

export const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', bytes(text)))

/** Six digits are easy to brute force, so the hash is keyed with a server secret. */
export async function hashCode(userId: string, code: string) {
  const secret = Deno.env.get('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret) throw new Error('Missing server secret')
  const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, bytes(`${userId}:${code}`)))
}

export function randomCode() {
  const limit = 4_294_000_000 // largest multiple of 1,000,000 below 2^32, avoids modulo bias
  let n: number
  do n = crypto.getRandomValues(new Uint32Array(1))[0]
  while (n >= limit)
  return String(n % 1_000_000).padStart(6, '0')
}

/** 'lolos' when no OTP is needed, 'nonaktif' for disabled accounts, otherwise 'perlu_otp'. */
export async function otpState(ctx, userId: string) {
  if ((await ctx.supabase.rpc('sesi_sah')).data) return 'lolos'
  const { data } = await ctx.supabaseAdmin.from('pengguna').select('aktif, email').eq('id', userId).maybeSingle()
  return data?.aktif ? 'perlu_otp' : 'nonaktif'
}
