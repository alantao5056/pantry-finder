import { CookieOptions } from 'express';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export const JWT_SECRET = required('JWT_SECRET');
export const JWT_EXPIRES_IN = '1h';
export const COOKIE_NAME = 'session';
export const GOOGLE_CLIENT_ID = required('GOOGLE_CLIENT_ID');
export const MICROSOFT_CLIENT_ID = required('MICROSOFT_CLIENT_ID');
// Fixed tenant of personal Microsoft accounts. Work/school tenants can set any email.
export const MICROSOFT_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';
export const MICROSOFT_ISSUER = `https://login.microsoftonline.com/${MICROSOFT_TENANT}/v2.0`;

export const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  domain: process.env.COOKIE_DOMAIN || undefined,
});
