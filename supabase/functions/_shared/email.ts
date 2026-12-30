const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Plain http means the local stack. Production is always https, so its logs never hold mail (NF-7). */
const localOnly = () => !Deno.env.get('RESEND_API_KEY') && Deno.env.get('SUPABASE_URL')?.startsWith('http://')

async function resend(path: string, body: unknown, headers = {}) {
  const res = await fetch(`https://api.resend.com/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`Resend ${res.status}`)
}

const frame = (content: string) =>
  `<div style="font-family:Poppins,Arial,sans-serif;max-width:420px;margin:auto;padding:32px;border-radius:12px;background:#134E4A;color:#fff;text-align:center">${content}</div>`

/** Sends one code through Resend and counts it (FR-7.6). */
export async function sendCode(admin, to: string, title: string, code: string) {
  if (localOnly()) console.log(`[local mail] ${to} ${code}`)
  else {
    await resend('emails', {
      from: Deno.env.get('EMAIL_PENGIRIM'),
      to,
      subject: title,
      text: `${title}: ${code}\nBerlaku 5 menit. Jangan berikan kepada siapa pun.`,
      html: frame(`<p style="margin:0 0 16px">${escape(title)}</p>
<p style="margin:0 0 16px;padding:16px;border-radius:12px;background:#fff;color:#0F766E;font-size:32px;font-weight:700;letter-spacing:8px">${escape(code)}</p>
<p style="margin:0;font-size:14px">Berlaku 5 menit. Jangan berikan kepada siapa pun.</p>`),
    })
  }
  await admin.from('email_terkirim').insert({ tujuan: to, jenis: 'otp' })
}

/** One request for all mails, at most 80 (FR-7.6). A bad address does not stop the others. */
export async function sendNotices(admin, mails: { email: string; judul: string; isi: string; tautan: string }[]) {
  if (localOnly()) console.log(`[local notice] ${mails.length}`)
  else {
    await resend(
      'emails/batch',
      mails.map((m) => {
        const url = Deno.env.get('APP_URL') + m.tautan
        return {
          from: Deno.env.get('EMAIL_PENGIRIM'),
          to: m.email,
          subject: m.judul,
          text: `${m.judul}\n${m.isi}\n${url}`,
          html: frame(`<p style="margin:0 0 8px;font-size:20px;font-weight:600">${escape(m.judul)}</p>
<p style="margin:0 0 24px">${escape(m.isi)}</p>
<a href="${escape(url)}" style="display:inline-block;padding:14px 28px;border-radius:6px;background:#C2410C;color:#fff;font-weight:600;text-decoration:none">Buka</a>`),
        }
      }),
      { 'x-batch-validation': 'permissive' },
    )
  }
  await admin.from('email_terkirim').insert(mails.map((m) => ({ tujuan: m.email, jenis: 'notifikasi' })))
}
