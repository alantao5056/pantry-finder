import { readFileSync } from 'fs';
import path from 'path';
import { Resend } from 'resend';
import { WEB_URL } from '../config/app-urls';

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
const passwordResetHtml = loadTemplate('password-reset.html');
const pantryPublishedHtml = loadTemplate('pantry-published.html');

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Fills {{name}} placeholders. */
function render(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (m, name: string) => vars[name] ?? m);
}

function greetingFor(firstName: string): string {
  return firstName ? `Hi ${escapeHtml(firstName)},` : 'Hi,';
}

async function send(client: Resend, to: string, subject: string, html: string): Promise<void> {
  // Resend generates the plain-text part from html.
  const { error } = await client.emails.send({ from: FROM, to, subject, html });
  if (error) {
    throw new Error(`Resend send failed: ${error.message}`);
  }
}

/** Dev without RESEND_API_KEY: logs the code instead. */
export async function sendVerificationEmail(to: string, firstName: string, code: string): Promise<void> {
  if (!resend) {
    console.log(`[email] verification code for ${to}: ${code}`);
    return;
  }
  const html = render(verificationHtml, { greeting: greetingFor(firstName), code });
  await send(resend, to, `${code} is your PantryFinder verification code`, html);
}

export async function sendPasswordResetEmail(to: string, firstName: string, token: string): Promise<void> {
  // Fragments stay out of server logs.
  const link = `${WEB_URL}/reset-password#token=${token}`;
  if (!resend) {
    console.log(`[email] password reset link for ${to}: ${link}`);
    return;
  }
  const html = render(passwordResetHtml, { greeting: greetingFor(firstName), link });
  await send(resend, to, 'Reset your PantryFinder password', html);
}

export async function sendPantryPublishedEmail(
  to: string,
  firstName: string,
  pantryName: string,
  pantryId: string,
): Promise<void> {
  const link = `${WEB_URL}/pantries/${pantryId}`;
  if (!resend) {
    console.log(`[email] pantry published notice for ${to}: ${link}`);
    return;
  }
  const html = render(pantryPublishedHtml, {
    greeting: greetingFor(firstName),
    pantryName: escapeHtml(pantryName),
    link,
    contactLink: `${WEB_URL}/contact`,
  });
  await send(resend, to, 'Your pantry is now live on PantryFinder', html);
}
