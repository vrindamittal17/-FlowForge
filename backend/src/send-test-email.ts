/**
 * Diagnostic: sends a test email through the configured email provider.
 *
 * Usage from the repository root:
 *   npm run email:test --workspace backend -- you@gmail.com
 *
 * Reads backend/.env. It never prints the Gmail App Password or Resend API key.
 */
import { env } from './config/env';
import { sendMail } from './services/email.service';

async function main(): Promise<void> {
  const to = process.argv[2];
  if (!to) {
    console.error('Usage: npm run email:test --workspace backend -- recipient@gmail.com');
    process.exit(2);
  }

  console.log('--- FlowForge email diagnostic ---');
  console.log('EMAIL_PROVIDER      :', env.emailProvider);
  console.log('EMAIL_FROM          :', env.emailFrom || '(provider default)');
  console.log('GMAIL_USER          :', env.gmailUser || 'NOT SET');
  console.log('GMAIL_APP_PASSWORD  :', env.gmailAppPassword ? 'SET (value hidden)' : 'NOT SET');
  console.log('RESEND_API_KEY      :', env.resendApiKey ? 'SET (value hidden)' : 'NOT SET');
  console.log('To                  :', to);
  console.log('----------------------------------');

  if (env.emailProvider === 'gmail' && (!env.gmailUser || !env.gmailAppPassword)) {
    console.error('Gmail credentials are missing in backend/.env. Set GMAIL_USER and GMAIL_APP_PASSWORD.');
    console.error('Use a Google App Password, not your normal Gmail password.');
    process.exit(1);
  }
  if (env.emailProvider === 'resend' && !env.resendApiKey) {
    console.error('RESEND_API_KEY is empty in backend/.env.');
    process.exit(1);
  }
  if (!['gmail', 'resend'].includes(env.emailProvider)) {
    console.error('For a real email test, set EMAIL_PROVIDER=gmail or EMAIL_PROVIDER=resend.');
    process.exit(1);
  }

  const ok = await sendMail({
    to,
    subject: 'FlowForge email test',
    html: '<div style="font-family:sans-serif"><h2 style="color:#4f46e5">FlowForge</h2><p>If you can read this, email delivery works. This is a test message.</p></div>',
  });

  console.log('');
  if (ok) {
    console.log(`✓ Provider accepted the test message for ${to}. Check Inbox and Spam.`);
  } else {
    console.error('✗ Email was not accepted. Read the [email] error above; check sender and provider credentials.');
    if (env.emailProvider === 'gmail') {
      console.error('For Gmail: enable 2-Step Verification, create an App Password, and use the same address for EMAIL_FROM.');
    } else {
      console.error('For Resend: verify a sending domain before sending to recipients other than your Resend account email.');
    }
  }
  process.exit(ok ? 0 : 1);
}

void main();
