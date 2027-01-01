import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db } from '../config/firebase';
import { JWT_SECRET } from '../config/auth';
import { UserDocument } from '../models/user.schema';
import { sendPasswordResetEmail, sendVerificationEmail } from './email.service';
import {
  RESET_RESEND_COOLDOWN_MS,
  RESET_TOKEN_TTL_MS,
  VERIFY_CODE_TTL_MS,
  VERIFY_MAX_ATTEMPTS,
  VERIFY_RESEND_COOLDOWN_MS,
} from '../config/constants';

const scryptAsync = promisify<string, string, number, Buffer>(scrypt);

export const USERS_COLLECTION = 'users';
const SCRYPT_KEYLEN = 64;

type CreateUserResult =
  | { success: true; user: UserDocument }
  | { success: false; error: 'EMAIL_TAKEN' };

export type SendCodeResult = 'sent' | 'cooldown' | 'not_needed';

export type ChangePasswordResult = 'ok' | 'wrong_password' | 'no_password';

export type VerifyCodeResult = 'ok' | 'invalid' | 'expired' | 'too_many_attempts';

const CLEAR_CODE_FIELDS = {
  verificationCodeHash: FieldValue.delete(),
  verificationCodeExpiresAt: FieldValue.delete(),
  verificationCodeSentAt: FieldValue.delete(),
  verificationAttempts: FieldValue.delete(),
};

const CLEAR_RESET_FIELDS = {
  resetTokenHash: FieldValue.delete(),
  resetTokenExpiresAt: FieldValue.delete(),
  resetTokenSentAt: FieldValue.delete(),
};

function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function hashCode(email: string, code: string): string {
  return createHmac('sha256', JWT_SECRET).update(`${email}:${code}`).digest('hex');
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const hash = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `${salt}:${hash.toString('hex')}`;
}

async function passwordMatches(password: string, passwordHash: string): Promise<boolean> {
  const [salt, storedHex] = passwordHash.split(':');
  const stored = Buffer.from(storedHex, 'hex');
  const hash = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return stored.length === hash.length && timingSafeEqual(stored, hash);
}

function hasUsablePassword(user: UserDocument): boolean {
  return !!user.passwordHash && user.emailVerified === true;
}

function toProfile(user: UserDocument): UserProfile {
  return {
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    picture: user.picture,
    hasPassword: hasUsablePassword(user),
    hasClaims: user.hasClaims === true,
  };
}

/** Whether re-registration may overwrite this account. */
function isReplaceable(user: UserDocument): boolean {
  return user.emailVerified !== true && !!user.passwordHash && !user.googleId && !user.microsoftId;
}

/** Personal Microsoft account IDs share this prefix; work/school IDs don't. */
function isPersonalMicrosoftId(id: string): boolean {
  return id.startsWith('00000000-0000-0000-');
}

type VerifyUserResult =
  | { success: true; user: UserDocument }
  | { success: false };

export interface UserProfile {
  email: string;
  firstName: string;
  lastName: string;
  picture?: string;
  hasPassword: boolean;
  hasClaims: boolean;
}

export interface GoogleProfile {
  email: string;
  firstName: string;
  lastName: string;
  googleId: string;
  picture?: string;
}

export interface MicrosoftProfile {
  email: string;
  firstName: string;
  lastName: string;
  microsoftId: string;
}

export class UserService {
  private async getUserByEmail(email: string): Promise<UserDocument | null> {
    const doc = await db.collection(USERS_COLLECTION).doc(email).get();
    if (!doc.exists) return null;
    return doc.data() as UserDocument;
  }

  public async getUserProfile(email: string): Promise<UserProfile | null> {
    const user = await this.getUserByEmail(email);
    return user ? toProfile(user) : null;
  }

  public async updateName(email: string, firstName: string, lastName: string): Promise<UserProfile | null> {
    const user = await this.getUserByEmail(email);
    if (!user) return null;
    const updates = { firstName, lastName, updatedAt: Timestamp.now() };
    await db.collection(USERS_COLLECTION).doc(email).update(updates);
    return toProfile({ ...user, ...updates });
  }

  public async changePassword(
    email: string,
    currentPassword: string,
    newPassword: string
  ): Promise<ChangePasswordResult> {
    const user = await this.getUserByEmail(email);
    if (!user?.passwordHash || !hasUsablePassword(user)) return 'no_password';
    if (!(await passwordMatches(currentPassword, user.passwordHash))) return 'wrong_password';

    await db.collection(USERS_COLLECTION).doc(email).update({
      passwordHash: await hashPassword(newPassword),
      updatedAt: Timestamp.now(),
      ...CLEAR_RESET_FIELDS,
    });
    return 'ok';
  }

  /** Always reads Firestore (never cached) so revoking admin takes effect immediately. */
  public async isAdmin(email: string): Promise<boolean> {
    const user = await this.getUserByEmail(email);
    return user?.role === 'admin';
  }

  public async verifyUser(email: string, password: string): Promise<VerifyUserResult> {
    const user = await this.getUserByEmail(email);
    if (!user || !user.passwordHash) {
      return { success: false };
    }

    if (!(await passwordMatches(password, user.passwordHash))) {
      return { success: false };
    }

    return { success: true, user };
  }

  public async createUser(email: string, firstName: string, lastName: string, password: string): Promise<CreateUserResult> {
    const passwordHash = await hashPassword(password);
    const now = Timestamp.now();
    const docRef = db.collection(USERS_COLLECTION).doc(email);

    const user: UserDocument = {
      email,
      firstName,
      lastName,
      passwordHash,
      createdAt: now,
      updatedAt: now,
    };

    const created = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (snap.exists && !isReplaceable(snap.data() as UserDocument)) return false;
      tx.set(docRef, user);
      return true;
    });

    if (!created) {
      return { success: false, error: 'EMAIL_TAKEN' };
    }
    return { success: true, user };
  }

  public async sendVerificationCode(email: string): Promise<SendCodeResult> {
    const docRef = db.collection(USERS_COLLECTION).doc(email);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');

    const issued = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) return null;
      const user = snap.data() as UserDocument;
      if (user.emailVerified === true || !user.passwordHash) return null;

      const sentAt = user.verificationCodeSentAt?.toMillis() ?? 0;
      if (Date.now() - sentAt < VERIFY_RESEND_COOLDOWN_MS) return 'cooldown' as const;

      tx.update(docRef, {
        verificationCodeHash: hashCode(email, code),
        verificationCodeExpiresAt: Timestamp.fromMillis(Date.now() + VERIFY_CODE_TTL_MS),
        verificationCodeSentAt: Timestamp.now(),
        verificationAttempts: 0,
      });
      return user;
    });

    if (issued === null) return 'not_needed';
    if (issued === 'cooldown') return 'cooldown';

    try {
      await sendVerificationEmail(email, issued.firstName, code);
    } catch (err) {
      // Allow an immediate retry.
      await docRef.update({ verificationCodeSentAt: FieldValue.delete() });
      throw err;
    }
    return 'sent';
  }

  public async verifyEmailCode(email: string, code: string): Promise<VerifyCodeResult> {
    const docRef = db.collection(USERS_COLLECTION).doc(email);

    return db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) return 'invalid';
      const user = snap.data() as UserDocument;
      if (user.emailVerified === true || !user.verificationCodeHash) return 'invalid';

      const attempts = user.verificationAttempts ?? 0;
      if (attempts >= VERIFY_MAX_ATTEMPTS) return 'too_many_attempts';
      if ((user.verificationCodeExpiresAt?.toMillis() ?? 0) < Date.now()) return 'expired';

      const expected = Buffer.from(user.verificationCodeHash, 'hex');
      const actual = Buffer.from(hashCode(email, code), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        tx.update(docRef, { verificationAttempts: attempts + 1 });
        return attempts + 1 >= VERIFY_MAX_ATTEMPTS ? 'too_many_attempts' : 'invalid';
      }

      tx.update(docRef, { emailVerified: true, updatedAt: Timestamp.now(), ...CLEAR_CODE_FIELDS });
      return 'ok';
    });
  }

  /** No-op for unknown emails or during the cooldown. */
  public async sendPasswordResetLink(email: string): Promise<void> {
    const docRef = db.collection(USERS_COLLECTION).doc(email);
    const token = randomBytes(32).toString('base64url');

    const user = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) return null;
      const existing = snap.data() as UserDocument;

      const sentAt = existing.resetTokenSentAt?.toMillis() ?? 0;
      if (Date.now() - sentAt < RESET_RESEND_COOLDOWN_MS) return null;

      tx.update(docRef, {
        resetTokenHash: hashResetToken(token),
        resetTokenExpiresAt: Timestamp.fromMillis(Date.now() + RESET_TOKEN_TTL_MS),
        resetTokenSentAt: Timestamp.now(),
      });
      return existing;
    });
    if (!user) return;

    try {
      await sendPasswordResetEmail(email, user.firstName, token);
    } catch (err) {
      // Allow an immediate retry.
      await docRef.update({ resetTokenSentAt: FieldValue.delete() });
      throw err;
    }
  }

  /** Returns the account's email, or null if the token is invalid. */
  public async resetPassword(token: string, newPassword: string): Promise<string | null> {
    const passwordHash = await hashPassword(newPassword);
    const query = db
      .collection(USERS_COLLECTION)
      .where('resetTokenHash', '==', hashResetToken(token))
      .limit(1);

    return db.runTransaction(async (tx) => {
      const doc = (await tx.get(query)).docs[0];
      if (!doc) return null;
      const user = doc.data() as UserDocument;
      if ((user.resetTokenExpiresAt?.toMillis() ?? 0) < Date.now()) return null;

      // The link proves email ownership.
      tx.update(doc.ref, {
        passwordHash,
        emailVerified: true,
        updatedAt: Timestamp.now(),
        ...CLEAR_CODE_FIELDS,
        ...CLEAR_RESET_FIELDS,
      });
      return doc.id;
    });
  }

  public async findOrCreateGoogleUser(profile: GoogleProfile): Promise<UserDocument> {
    const { email, firstName, lastName, googleId, picture } = profile;
    const docRef = db.collection(USERS_COLLECTION).doc(email);

    const existing = await this.getUserByEmail(email);
    if (existing) {
      // Link the Google identity to the existing account if not already stored,
      // and keep the cached profile photo fresh on each sign-in.
      const updates: Partial<UserDocument> = {};
      if (existing.googleId !== googleId) updates.googleId = googleId;
      if (picture && existing.picture !== picture) updates.picture = picture;

      if (Object.keys(updates).length === 0) return existing;

      const now = Timestamp.now();
      updates.updatedAt = now;
      await docRef.update(updates);
      return { ...existing, ...updates };
    }

    const now = Timestamp.now();
    const user: UserDocument = {
      email,
      firstName,
      lastName,
      googleId,
      provider: 'google',
      createdAt: now,
      updatedAt: now,
    };
    // Firestore rejects undefined fields, so only set picture when present.
    if (picture) user.picture = picture;

    await docRef.set(user);
    return user;
  }

  /** Returns null if the email is linked to a different personal Microsoft account. */
  public async findOrCreateMicrosoftUser(profile: MicrosoftProfile): Promise<UserDocument | null> {
    const { email, firstName, lastName, microsoftId } = profile;

    const linked = await db.collection(USERS_COLLECTION).where('microsoftId', '==', microsoftId).get();
    if (!linked.empty) {
      const match = linked.docs.find((doc) => doc.id === email) ?? linked.docs[0];
      return match.data() as UserDocument;
    }

    const docRef = db.collection(USERS_COLLECTION).doc(email);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      const now = Timestamp.now();

      if (snap.exists) {
        const existing = snap.data() as UserDocument;
        const linkedId = existing.microsoftId;
        // Old work/school links can be replaced.
        if (linkedId && linkedId !== microsoftId && isPersonalMicrosoftId(linkedId)) return null;

        const updates = { microsoftId, updatedAt: now };
        tx.update(docRef, updates);
        return { ...existing, ...updates };
      }

      const user: UserDocument = {
        email,
        firstName,
        lastName,
        microsoftId,
        provider: 'microsoft',
        createdAt: now,
        updatedAt: now,
      };
      tx.set(docRef, user);
      return user;
    });
  }
}
