import { env } from '../../config/env.config.js';
import type { MailRequest, RenderedMail } from './email.types.js';
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
export function renderMail(input: MailRequest): RenderedMail {
  const subject = {
    verification: 'Verify your email',
    reset: 'Reset your password',
    welcome: 'Welcome to Gaffora',
    passwordChanged: 'Your password was changed',
    security: 'Account security notification',
  }[input.template];
  const action = input.template === 'verification' ? 'verify-email' : 'reset-password';
  const link = `${env.APP_URL.replace(/\/$/, '')}/${action}?token=${encodeURIComponent(input.variables.token ?? '')}`;
  const content =
    input.template === 'verification' || input.template === 'reset'
      ? `Use the following link to ${input.template === 'verification' ? 'verify your email address' : 'reset your password'}: ${link}. If you did not request this, ignore this email.`
      : input.template === 'welcome'
        ? 'Your email is verified. Your Gaffora account is ready.'
        : 'A security change was made to your account. If this was not you, reset your password immediately.';
  const greeting = `Hello ${input.variables.name || 'there'},`;
  return {
    subject,
    text: `${greeting}\n\n${content}\n\nThe Gaffora team`,
    html: `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#17202a"><main style="max-width:560px;margin:auto;padding:32px"><h1>${escapeHtml(subject)}</h1><p>${escapeHtml(greeting)}</p><p>${escapeHtml(content)}</p><p>The Gaffora team</p></main></body></html>`,
  };
}
