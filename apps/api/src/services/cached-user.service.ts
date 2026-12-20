import { createCache } from "../cache/createCache";
import { cacheTtl } from "./app-config.service";
import { UserService, UserProfile, GoogleProfile, MicrosoftProfile } from "./user.service";

export class CachedUserService {
  private readonly inner: UserService;
  private readonly profileCache = createCache<UserProfile>("pf:user:profile:", {
    ttlMs: cacheTtl.user,
    max: 1000,
  });

  constructor(inner: UserService) {
    this.inner = inner;
  }

  public async getUserProfile(email: string): Promise<UserProfile | null> {
    const cached = await this.profileCache.get(email);
    if (cached != null) {
      return cached;
    }

    const result = await this.inner.getUserProfile(email);
    if (result !== null) {
      await this.profileCache.set(email, result);
    }
    return result;
  }

  public verifyUser(email: string, password: string) {
    return this.inner.verifyUser(email, password);
  }

  public async createUser(email: string, firstName: string, lastName: string, password: string) {
    const result = await this.inner.createUser(email, firstName, lastName, password);
    // Re-registration may change the name.
    if (result.success) await this.profileCache.delete(email);
    return result;
  }

  public sendVerificationCode(email: string) {
    return this.inner.sendVerificationCode(email);
  }

  public async verifyEmailCode(email: string, code: string) {
    const result = await this.inner.verifyEmailCode(email, code);
    if (result === 'ok') await this.profileCache.delete(email);
    return result;
  }

  public async updateName(email: string, firstName: string, lastName: string) {
    const profile = await this.inner.updateName(email, firstName, lastName);
    await this.profileCache.delete(email);
    return profile;
  }

  public changePassword(email: string, currentPassword: string, newPassword: string) {
    return this.inner.changePassword(email, currentPassword, newPassword);
  }

  public sendPasswordResetLink(email: string) {
    return this.inner.sendPasswordResetLink(email);
  }

  public async resetPassword(token: string, newPassword: string) {
    const email = await this.inner.resetPassword(token, newPassword);
    if (email) await this.profileCache.delete(email);
    return email;
  }

  public async findOrCreateGoogleUser(profile: GoogleProfile) {
    const user = await this.inner.findOrCreateGoogleUser(profile);
    // The cached profile may now be stale (name/link backfill); drop it.
    await this.profileCache.delete(profile.email);
    return user;
  }

  public async findOrCreateMicrosoftUser(profile: MicrosoftProfile) {
    const user = await this.inner.findOrCreateMicrosoftUser(profile);
    // The account's email may differ from the token's.
    if (user) await this.profileCache.delete(user.email);
    return user;
  }
}
