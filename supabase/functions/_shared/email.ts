const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Sends one mail through Resend and counts it (FR-7.6). */
export async function sendCode(admin, to: string, title: string, code: string) {
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key && Deno.env.get('SUPABASE_URL')?.startsWith('http://')) {
    // Plain http means the local stack. Production is always https, so codes never reach its logs (NF-7).
    console.log(`[local mail] ${to} ${code}`)
  } else {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('EMAIL_PENGIRIM'),
        to,
        subject: title,
        text: `${title}: ${code}\nBerlaku 5 menit. Jangan berikan kepada siapa pun.`,
        html: `<div style="font-family:Poppins,Arial,sans-serif;max-width:420px;margin:auto;padding:32px;border-radius:12px;background:#134E4A;color:#fff;text-align:center">
<p style="margin:0 0 16px">${escape(title)}</p>
<p style="margin:0 0 16px;padding:16px;border-radius:12px;background:#fff;color:#0F766E;font-size:32px;font-weight:700;letter-spacing:8px">${escape(code)}</p>
<p style="margin:0;font-size:14px">Berlaku 5 menit. Jangan berikan kepada siapa pun.</p></div>`,
      }),
    })
    if (!res.ok) throw new Error(`Resend ${res.status}`)
  }
  await admin.from('email_terkirim').insert({ tujuan: to, jenis: 'otp' })
}
