import { Request, Response } from 'express';
import jwt, { JwtHeader, SigningKeyCallback } from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { JwksClient } from 'jwks-rsa';
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, normalizeEmail } from '@pantry-finder/shared';
import {
  COOKIE_NAME,
  GOOGLE_CLIENT_ID,
  MICROSOFT_CLIENT_ID,
  MICROSOFT_ISSUER,
  MICROSOFT_TENANT,
  JWT_EXPIRES_IN,
  JWT_SECRET,
  cookieOptions,
} from '../config/auth';
import { UserService } from '../services/user.service';
import { CachedUserService } from '../services/cached-user.service';
import { AuthedRequest } from '../middleware/auth.middleware';
import { str } from '../utils/validation.util';

interface LoginBody {
  email?: unknown;
  password?: unknown;
}

interface RegisterBody {
  email?: unknown;
  firstName?: unknown;
  lastName?: unknown;
  password?: unknown;
}

interface VerifyEmailBody {
  email?: unknown;
  code?: unknown;
}

interface ResendVerificationBody {
  email?: unknown;
}

interface ForgotPasswordBody {
  email?: unknown;
}

interface ResetPasswordBody {
  token?: unknown;
  newPassword?: unknown;
}

const NOT_VERIFIED_MESSAGE = 'Please verify your email. We sent a 6-digit code to your inbox.';

// Sent as 400: the web treats 401 as signed out.
const CHANGE_PASSWORD_ERRORS = {
  wrong_password: 'Your current password is incorrect.',
  no_password: "This account doesn't have a password.",
} as const;

const VERIFY_ERRORS = {
  invalid: 'That code is incorrect.',
  expired: 'That code has expired. Request a new one.',
  too_many_attempts: 'Too many incorrect attempts. Request a new code.',
} as const;

const PASSWORD_LENGTH_MESSAGE = `Password must be ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`;

function isValidNewPassword(password: string): boolean {
  return password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX;
}

/** Normalized email, or null if missing. User doc IDs are normalized emails. */
function parseEmail(value: unknown): string | null {
  return typeof value === 'string' ? normalizeEmail(value) || null : null;
}

function setSession(res: Response, email: string): void {
  const token = jwt.sign({ sub: email }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  res.cookie(COOKIE_NAME, token, cookieOptions());
}

interface GoogleLoginBody {
  idToken?: unknown;
}

interface MicrosoftLoginBody {
  idToken?: unknown;
}

const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

// Microsoft signs ID tokens with rotating RSA keys published as a JWKS.
// jwks-rsa caches and rate-limits key fetches.
const microsoftJwks = new JwksClient({
  jwksUri: `https://login.microsoftonline.com/${MICROSOFT_TENANT}/discovery/v2.0/keys`,
  cache: true,
  rateLimit: true,
});

function microsoftSigningKey(header: JwtHeader, callback: SigningKeyCallback): void {
  microsoftJwks
    .getSigningKey(header.kid)
    .then((key) => callback(null, key.getPublicKey()))
    .catch((err) => callback(err as Error));
}

interface MicrosoftIdTokenClaims {
  tid?: string;
  oid?: string;
  email?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
}

/** Verify a personal-account Microsoft ID token issued to our app. */
function verifyMicrosoftIdToken(idToken: string): Promise<MicrosoftIdTokenClaims> {
  return new Promise((resolve, reject) => {
    jwt.verify(
      idToken,
      microsoftSigningKey,
      { audience: MICROSOFT_CLIENT_ID, issuer: MICROSOFT_ISSUER, algorithms: ['RS256'] },
      (err, decoded) => {
        if (err || !decoded || typeof decoded === 'string') {
          reject(err ?? new Error('Invalid token'));
          return;
        }
        resolve(decoded as MicrosoftIdTokenClaims);
      },
    );
  });
}

export class AuthController {
  private readonly userService = new CachedUserService(new UserService());

  public async register(req: Request<{}, {}, RegisterBody>, res: Response): Promise<void> {
    const { firstName, lastName, password } = req.body ?? {};
    const email = parseEmail(req.body?.email);

    if (
      !email ||
      typeof firstName !== 'string' ||
      typeof lastName !== 'string' ||
      typeof password !== 'string'
    ) {
      res.status(400).json({ error: 'email, firstName, lastName, and password are required.' });
      return;
    }

    if (!isValidNewPassword(password)) {
      res.status(400).json({ error: PASSWORD_LENGTH_MESSAGE });
      return;
    }

    const result = await this.userService.createUser(email, firstName, lastName, password);

    if (!result.success) {
      if (result.error === 'EMAIL_TAKEN') {
        res.status(409).json({ error: 'Email is already taken.' });
      } else {
        res.status(500).json({ error: 'Internal error.' });
      }
      return;
    }

    await this.userService.sendVerificationCode(email);
    res.status(201).json({ ok: true, verificationRequired: true });
  }


  public async login(req: Request<{}, {}, LoginBody>, res: Response): Promise<void> {
    const { password } = req.body ?? {};
    const email = parseEmail(req.body?.email);

    if (!email || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const result = await this.userService.verifyUser(email, password);

    if (!result.success) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    if (result.user.emailVerified !== true) {
      // On cooldown the last code still works.
      await this.userService.sendVerificationCode(email);
      res.status(403).json({ error: NOT_VERIFIED_MESSAGE, reason: 'EMAIL_NOT_VERIFIED' });
      return;
    }

    setSession(res, email);
    res.status(200).json({ ok: true });
  }

  public async verifyEmail(req: Request<{}, {}, VerifyEmailBody>, res: Response): Promise<void> {
    const { code } = req.body ?? {};
    const email = parseEmail(req.body?.email);

    if (!email || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter the 6-digit code from your email.' });
      return;
    }

    const result = await this.userService.verifyEmailCode(email, code);
    if (result !== 'ok') {
      res.status(400).json({ error: VERIFY_ERRORS[result], reason: result });
      return;
    }

    setSession(res, email);
    res.status(200).json({ ok: true });
  }

  public async resendVerification(req: Request<{}, {}, ResendVerificationBody>, res: Response): Promise<void> {
    const email = parseEmail(req.body?.email);

    if (!email) {
      res.status(400).json({ error: 'email is required.' });
      return;
    }

    // Always 200: don't reveal which emails exist.
    await this.userService.sendVerificationCode(email);
    res.status(200).json({ ok: true });
  }

  public async forgotPassword(req: Request<{}, {}, ForgotPasswordBody>, res: Response): Promise<void> {
    const email = parseEmail(req.body?.email);

    if (!email) {
      res.status(400).json({ error: 'email is required.' });
      return;
    }

    // Always 200: don't reveal which emails exist.
    await this.userService.sendPasswordResetLink(email);
    res.status(200).json({ ok: true });
  }

  public async resetPassword(req: Request<{}, {}, ResetPasswordBody>, res: Response): Promise<void> {
    const { token, newPassword } = req.body ?? {};

    if (typeof token !== 'string' || !token || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'token and newPassword are required.' });
      return;
    }
    if (!isValidNewPassword(newPassword)) {
      res.status(400).json({ error: PASSWORD_LENGTH_MESSAGE });
      return;
    }

    const email = await this.userService.resetPassword(token, newPassword);
    if (!email) {
      res.status(400).json({ error: 'This link is invalid or has expired.', reason: 'INVALID_TOKEN' });
      return;
    }

    setSession(res, email);
    res.status(200).json({ ok: true });
  }

  public async googleLogin(req: Request<{}, {}, GoogleLoginBody>, res: Response): Promise<void> {
    const { idToken } = req.body ?? {};

    if (typeof idToken !== 'string') {
      res.status(400).json({ error: 'idToken is required.' });
      return;
    }

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID });
      payload = ticket.getPayload();
    } catch {
      res.status(401).json({ error: 'Invalid Google token' });
      return;
    }

    if (!payload || !payload.email || payload.email_verified !== true) {
      res.status(401).json({ error: 'Invalid Google token' });
      return;
    }

    const user = await this.userService.findOrCreateGoogleUser({
      email: normalizeEmail(payload.email),
      firstName: payload.given_name ?? '',
      lastName: payload.family_name ?? '',
      googleId: payload.sub,
      picture: payload.picture,
    });

    setSession(res, user.email);
    res.status(200).json({ ok: true });
  }

  public async microsoftLogin(req: Request<{}, {}, MicrosoftLoginBody>, res: Response): Promise<void> {
    const { idToken } = req.body ?? {};

    if (typeof idToken !== 'string') {
      res.status(400).json({ error: 'idToken is required.' });
      return;
    }

    let claims: MicrosoftIdTokenClaims;
    try {
      claims = await verifyMicrosoftIdToken(idToken);
    } catch {
      res.status(401).json({ error: 'Invalid Microsoft token' });
      return;
    }

    const { tid, oid: microsoftId } = claims;
    const email = parseEmail(claims.email);
    if (tid !== MICROSOFT_TENANT || !email || !microsoftId) {
      res.status(401).json({ error: 'Invalid Microsoft token' });
      return;
    }

    // given_name/family_name are absent for some accounts; fall back to `name`.
    const nameParts = claims.name?.trim().split(/\s+/) ?? [];
    const firstName = claims.given_name ?? nameParts[0] ?? '';
    const lastName = claims.family_name ?? nameParts.slice(1).join(' ');

    const user = await this.userService.findOrCreateMicrosoftUser({
      email,
      firstName,
      lastName,
      microsoftId,
    });
    if (!user) {
      res.status(409).json({ error: 'This email is linked to a different Microsoft account.' });
      return;
    }

    setSession(res, user.email);
    res.status(200).json({ ok: true });
  }

  public async logout(_req: Request, res: Response): Promise<void> {
    res.clearCookie(COOKIE_NAME, cookieOptions());
    res.status(200).json({ ok: true });
  }

  public async me(req: AuthedRequest, res: Response): Promise<void> {
    const email = req.user?.sub;
    if (!email) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const profile = await this.userService.getUserProfile(email);
    if (!profile) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.status(200).json(profile);
  }

  public async updateMe(req: AuthedRequest, res: Response): Promise<void> {
    const firstName = str(req.body?.firstName, NAME_MAX);
    const lastName = str(req.body?.lastName, NAME_MAX);
    if (!firstName || !lastName) {
      res.status(400).json({ error: 'First and last name are required.' });
      return;
    }

    const profile = await this.userService.updateName(req.user!.sub, firstName, lastName);
    if (!profile) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.status(200).json(profile);
  }

  public async changePassword(req: AuthedRequest, res: Response): Promise<void> {
    const { currentPassword, newPassword } = (req.body ?? {}) as Record<string, unknown>;

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'Current and new passwords are required.' });
      return;
    }
    if (!isValidNewPassword(newPassword)) {
      res.status(400).json({ error: PASSWORD_LENGTH_MESSAGE });
      return;
    }

    const result = await this.userService.changePassword(req.user!.sub, currentPassword, newPassword);
    if (result !== 'ok') {
      res.status(400).json({ error: CHANGE_PASSWORD_ERRORS[result], reason: result });
      return;
    }

    res.status(200).json({ ok: true });
  }
}
