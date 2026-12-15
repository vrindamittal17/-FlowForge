import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { env } from '../config/env';

interface MailArgs {
  to: string;
  subject: string;
  html: string;
}

const emailFrom =
  env.emailFrom ||
  (env.emailProvider === 'gmail' && env.gmailUser
    ? `FlowForge <${env.gmailUser}>`
    : 'FlowForge <onboarding@resend.dev>');

const resend = env.emailProvider === 'resend' && env.resendApiKey ? new Resend(env.resendApiKey) : null;
const gmailTransport =
  env.emailProvider === 'gmail' && env.gmailUser && env.gmailAppPassword
    ? nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: env.gmailUser,
          pass: env.gmailAppPassword,
        },
      })
    : null;

if (env.emailProvider === 'gmail' && !gmailTransport) {
  console.warn('[email] Gmail SMTP selected, but GMAIL_USER or GMAIL_APP_PASSWORD is missing.');
} else if (env.emailProvider === 'resend' && !resend) {
  console.warn(
    env.isProd
      ? '[email] RESEND_API_KEY is not set — verification emails will NOT be sent.'
      : '[email] RESEND_API_KEY is not set — verification codes will be printed in this console (look for [email:dev]).'
  );
} else if (!['gmail', 'resend', 'console'].includes(env.emailProvider)) {
  console.warn(`[email] Unsupported EMAIL_PROVIDER="${env.emailProvider}". Use gmail, resend, or console.`);
}

function devConsoleFallback({ to, subject, html }: MailArgs, reason: string): false {
  if (env.isProd) {
    console.error(`[email] ${reason} No email was sent because NODE_ENV=production.`);
    return false;
  }
  console.warn(`[email] ${reason} No email was sent; development fallback follows.`);
  console.log(`[email:dev] to=${to} subject="${subject}"\n${html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}`);
  return false;
}

/**
 * Sends mail using the selected provider. Gmail uses a Google App Password,
 * which must only be stored in the backend environment and never in the frontend.
 * Returns true only when the provider accepted the message.
 */
export async function sendMail({ to, subject, html }: MailArgs): Promise<boolean> {
  if (env.emailProvider === 'gmail') {
    if (!gmailTransport) {
      return devConsoleFallback(
        { to, subject, html },
        'Gmail SMTP credentials are missing. Set GMAIL_USER and GMAIL_APP_PASSWORD in backend/.env.'
      );
    }
    try {
      const info = await gmailTransport.sendMail({ from: emailFrom, to, subject, html });
      console.log(`[email] sent via Gmail SMTP: messageId=${info.messageId} to=${to} subject="${subject}"`);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[email] Gmail SMTP rejected the message (to=${to}, from=${emailFrom}): ${message}`);
      return false;
    }
  }

  if (env.emailProvider === 'resend') {
    if (!resend) {
      return devConsoleFallback(
        { to, subject, html },
        'RESEND_API_KEY is missing. Configure the key or set EMAIL_PROVIDER=gmail.'
      );
    }
    try {
      // The Resend SDK resolves with { data, error } for API errors; check error explicitly.
      const { data, error } = await resend.emails.send({ from: emailFrom, to, subject, html });
      if (error) {
        console.error(
          `[email] Resend rejected the email (to=${to}, from=${emailFrom}): ${error.name ?? 'error'} — ${error.message}`
        );
        if (String(error.message).toLowerCase().includes('testing')) {
          console.error(
            '[email] HINT: onboarding@resend.dev can only deliver to the email address of your Resend account. ' +
              'Verify a domain in Resend and use a sender address on that domain.'
          );
        }
        return false;
      }
      console.log(`[email] sent via Resend: id=${data?.id} to=${to} subject="${subject}"`);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[email] Resend delivery failed:', message);
      return false;
    }
  }

  if (env.emailProvider === 'console') {
    return devConsoleFallback({ to, subject, html }, 'EMAIL_PROVIDER=console is enabled.');
  }

  return devConsoleFallback(
    { to, subject, html },
    `Unsupported EMAIL_PROVIDER="${env.emailProvider}". Set EMAIL_PROVIDER=gmail, resend, or console.`
  );
}

const layout = (title: string, body: string) => `
  <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0f172a">
    <h2 style="margin:0 0 16px;color:#4f46e5">FlowForge</h2>
    <h3 style="margin:0 0 8px">${title}</h3>
    ${body}
    <p style="color:#64748b;font-size:12px;margin-top:24px">If you did not request this, you can safely ignore this email.</p>
  </div>`;

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

export function sendTeamInviteEmail(to: string, name: string, workspaceName: string, inviterName: string): Promise<boolean> {
  const resetUrl = `${env.clientUrl.replace(/\/$/, '')}/forgot-password`;
  return sendMail({
    to,
    subject: `You're invited to ${workspaceName} on FlowForge`,
    html: layout(
      `You're invited to ${escapeHtml(workspaceName)}`,
      `<p>Hi ${escapeHtml(name)},</p>
       <p>${escapeHtml(inviterName)} added you to the <strong>${escapeHtml(workspaceName)}</strong> company workspace on FlowForge.</p>
       <p>Open FlowForge and choose <strong>Forgot password</strong> with this email address to set your password and verify access.</p>
       <p><a href="${resetUrl}" style="color:#4f46e5;font-weight:600">Open FlowForge</a></p>`
    ),
  });
}

export function sendVerificationEmail(to: string, name: string, code: string): Promise<boolean> {
  return sendMail({
    to,
    subject: `Your FlowForge verification code: ${code}`,
    html: layout(
      `Hi ${name}, verify your email`,
      `<p>Enter this code to verify your FlowForge account:</p>
       <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:16px 0">${code}</p>
       <p>The code expires in 15 minutes.</p>`
    ),
  });
}

export function sendPasswordResetEmail(to: string, name: string, code: string): Promise<boolean> {
  return sendMail({
    to,
    subject: `Your FlowForge password reset code: ${code}`,
    html: layout(
      `Hi ${name}, reset your password`,
      `<p>Use this code to reset your FlowForge password:</p>
       <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:16px 0">${code}</p>
       <p>The code expires in 15 minutes.</p>`
    ),
  });
}
