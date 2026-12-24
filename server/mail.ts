// Sends email with Resend.

export interface Mail { to: string[]; subject: string; text: string }

export function resend(env: Record<string, string | undefined>) {
  const { RESEND_API_KEY: key, EMAIL_FROM: from } = env
  if (!key || !from) return null
  return {
    async send(mail: Mail) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, ...mail }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) throw new Error(`Resend answered ${response.status}`)
    },
  }
}
