import { readFileSync } from 'fs';
import path from 'path';
import { Resend } from 'resend';
import { ADMIN_URL, WEB_URL } from '../config/app-urls';

const API_KEY = process.env.RESEND_API_KEY;
const NOREPLY_EMAIL = 'PantryFinder <noreply@pantryfinder.org>';
const SUPPORT_EMAIL = 'PantryFinder <support@pantryfinder.org>';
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
const notificationHtml = loadTemplate('notification.html');
const contactReplyHtml = loadTemplate('contact-reply.html');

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

async function send(
  client: Resend,
  to: string,
  subject: string,
  html: string,
  options: { replyTo?: string; idempotencyKey?: string } = {},
): Promise<void> {
  // Resend generates the plain-text part from html.
  const { error } = await client.emails.send(
    { from: NOREPLY_EMAIL, to, subject, html, replyTo: options.replyTo },
    { idempotencyKey: options.idempotencyKey },
  );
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

/** `replyId` keeps a retry from sending the same reply twice. */
export async function sendContactReplyEmail(
  to: string,
  name: string,
  replyId: string,
  content: { subject: string; reply: string; original: string },
): Promise<void> {
  const subject = `Re: ${content.subject.replace(/\s+/g, ' ')}`;
  if (!resend) {
    console.log(`[email] "${subject}" for ${to}:\n${content.reply}`);
    return;
  }
  const html = render(contactReplyHtml, {
    greeting: greetingFor(name),
    reply: escapeHtml(content.reply),
    original: escapeHtml(content.original),
  });
  await send(resend, to, subject, html, {
    replyTo: SUPPORT_EMAIL,
    idempotencyKey: `contact-reply/${replyId}`,
  });
}

interface Notification {
  subject: string;
  heading: string;
  greeting: string;
  /** Shown in bold wherever a paragraph has {{pantry}}. */
  pantryName: string;
  /** Plain text; escaped here. */
  paragraphs: string[];
  link: string;
  linkLabel: string;
}

const PARAGRAPH_STYLE = 'margin:0 0 16px;font-size:15px;line-height:1.5;white-space:pre-line;';

async function sendNotification(to: string, n: Notification): Promise<void> {
  if (!resend) {
    console.log(`[email] "${n.subject}" for ${to}:\n${render(n.paragraphs.join('\n'), { pantry: n.pantryName })}\n${n.link}`);
    return;
  }
  const pantry = `<strong>${escapeHtml(n.pantryName)}</strong>`;
  const html = render(notificationHtml, {
    heading: escapeHtml(n.heading),
    greeting: n.greeting,
    body: n.paragraphs.map((p) => `<p style="${PARAGRAPH_STYLE}">${render(escapeHtml(p), { pantry })}</p>`).join('\n    '),
    link: n.link,
    linkLabel: escapeHtml(n.linkLabel),
  });
  await send(resend, to, n.subject, html);
}

export type ClaimEmailKind = 'submitted' | 'approved' | 'rejected' | 'revoked';

function claimEmail(kind: ClaimEmailKind, pantryName: string, reason = ''): Omit<Notification, 'greeting' | 'pantryName' | 'link' | 'linkLabel'> {
  switch (kind) {
    case 'submitted':
      return {
        subject: `We received your claim for ${pantryName}`,
        heading: 'We received your claim',
        paragraphs: [
          `Thank you for claiming {{pantry}} on PantryFinder.`,
          'We will review your claim and email you once a decision is made.',
        ],
      };
    case 'approved':
      return {
        subject: `Your claim for ${pantryName} was approved`,
        heading: 'Your claim was approved',
        paragraphs: [
          `You are now a verified representative of {{pantry}} on PantryFinder.`,
          'You can update its information from My Pantries. We review each update before it goes live.',
        ],
      };
    case 'rejected':
      return {
        subject: `Your claim for ${pantryName} was not approved`,
        heading: 'Your claim was not approved',
        paragraphs: [
          `We reviewed your claim for {{pantry}} and could not approve it.`,
          `Reason: ${reason}`,
          'You are welcome to submit a new claim with more information.',
        ],
      };
    case 'revoked':
      return {
        subject: `Your claim for ${pantryName} has ended`,
        heading: 'Your claim has ended',
        paragraphs: [`We removed your access to {{pantry}} on PantryFinder.`, `Reason: ${reason}`],
      };
  }
}

export async function sendClaimEmail(
  to: string,
  firstName: string,
  kind: ClaimEmailKind,
  pantryName: string,
  reason?: string,
): Promise<void> {
  await sendNotification(to, {
    ...claimEmail(kind, pantryName, reason),
    pantryName,
    greeting: greetingFor(firstName),
    link: `${WEB_URL}/my-pantries`,
    linkLabel: 'Go to My Pantries',
  });
}

async function sendAdminNotification(n: Omit<Notification, 'greeting'>): Promise<void> {
  const to = process.env.ADMIN_NOTIFY_EMAIL;
  if (!to) {
    console.warn('[email] ADMIN_NOTIFY_EMAIL is not set; admin notice skipped.');
    return;
  }
  await sendNotification(to, { ...n, greeting: 'Hi,' });
}

export async function sendAdminClaimEmail(claimId: string, pantryName: string, claimant: string): Promise<void> {
  await sendAdminNotification({
    subject: `New pantry claim: ${pantryName}`,
    heading: 'New pantry claim',
    pantryName,
    paragraphs: [`${claimant} claimed {{pantry}}.`],
    link: `${ADMIN_URL}/claims/${claimId}`,
    linkLabel: 'Review the claim',
  });
}

export type UpdateEmailKind = 'submitted' | 'approved' | 'rejected';

export async function sendUpdateEmail(
  to: string,
  firstName: string,
  kind: UpdateEmailKind,
  update: { pantryId: string; claimId: string; pantryName: string; changed: string[]; message?: string },
): Promise<void> {
  const { pantryName } = update;
  const changed = `Changed: ${update.changed.join(', ')}`;
  const content: Record<UpdateEmailKind, Omit<Notification, 'greeting' | 'pantryName'>> = {
    submitted: {
      subject: `We received your update for ${pantryName}`,
      heading: 'We received your update',
      paragraphs: [
        `Thank you for updating {{pantry}} on PantryFinder.`,
        changed,
        'We will review it and email you once a decision is made. Until then, you can edit or withdraw it.',
      ],
      link: `${WEB_URL}/my-pantries`,
      linkLabel: 'Go to My Pantries',
    },
    approved: {
      subject: `Your update for ${pantryName} is live`,
      heading: 'Your update is live',
      paragraphs: [`We approved your update for {{pantry}}, and it is now on PantryFinder.`, changed],
      link: `${WEB_URL}/pantries/${update.pantryId}`,
      linkLabel: 'View the pantry page',
    },
    rejected: {
      subject: `Your update for ${pantryName} needs changes`,
      heading: 'Your update needs changes',
      paragraphs: [
        `We reviewed your update for {{pantry}} and could not publish it as it is.`,
        `From our reviewer:\n${update.message ?? ''}`,
        'Your changes are saved. You can edit them and submit again.',
      ],
      link: `${WEB_URL}/my-pantries/${update.claimId}/edit`,
      linkLabel: 'Edit and resubmit',
    },
  };
  await sendNotification(to, { ...content[kind], pantryName, greeting: greetingFor(firstName) });
}

export async function sendAdminUpdateEmail(
  updateId: string,
  pantryName: string,
  claimant: string,
  changed: string[],
): Promise<void> {
  await sendAdminNotification({
    subject: `New pantry update: ${pantryName}`,
    heading: 'New pantry update',
    pantryName,
    paragraphs: [`${claimant} submitted an update for {{pantry}}.`, `Changed: ${changed.join(', ')}`],
    link: `${ADMIN_URL}/pantry-updates/${updateId}`,
    linkLabel: 'Review the update',
  });
}
