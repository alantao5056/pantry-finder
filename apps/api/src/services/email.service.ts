import { readFileSync } from 'fs';
import path from 'path';
import { Resend } from 'resend';

const API_KEY = process.env.RESEND_API_KEY;
const FROM = process.env.EMAIL_FROM || 'PantryFinder <noreply@pantryfinder.org>';
const IS_PROD = process.env.NODE_ENV === 'production';

if (IS_PROD && !API_KEY) {
  throw new Error('Missing required env var: RESEND_API_KEY');
}

const resend = API_KEY ? new Resend(API_KEY) : null;

// apps/api/templates, from src/ or dist/.
const TEMPLATES_DIR = path.join(__dirname, '../../templates');

function loadTemplate(file: string): string {
  return readFileSync(path.join(TEMPLATES_DIR, file), 'utf8');
}

const verificationHtml = loadTemplate('verification.html');

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Fills {{name}} placeholders. */
function render(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (m, name: string) => vars[name] ?? m);
}

/** Dev without RESEND_API_KEY: logs the code instead. */
export async function sendVerificationEmail(to: string, firstName: string, code: string): Promise<void> {
  if (!resend) {
    console.log(`[email] verification code for ${to}: ${code}`);
    return;
  }
  const greeting = firstName ? `Hi ${escapeHtml(firstName)},` : 'Hi,';
  const { error } = await resend.emails.send({
    from: FROM,
    to,
    subject: `${code} is your PantryFinder verification code`,
    // Resend generates the plain-text part from html.
    html: render(verificationHtml, { greeting, code }),
  });
  if (error) {
    throw new Error(`Resend send failed: ${error.message}`);
  }
}
