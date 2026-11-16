import 'server-only';
import { isProduction } from './env';

interface Mail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends transactional email via Resend's REST API (free tier) when
 * RESEND_API_KEY is configured. In development without a key, the message is
 * printed to the server console only — it is never returned to the browser.
 */
export async function sendMail(mail: Mail): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM ?? 'Travora <onboarding@resend.dev>';

  if (!apiKey) {
    if (isProduction()) {
      console.error('[mailer] RESEND_API_KEY is not set; email to a user was not sent.');
      return;
    }
    console.info(`\n[mailer:dev] To: ${mail.to}\nSubject: ${mail.subject}\n${mail.text}\n`);
    return;
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: mail.to, subject: mail.subject, text: mail.text }),
  });
  if (!res.ok) console.error('[mailer] send failed:', res.status, await res.text());
}
