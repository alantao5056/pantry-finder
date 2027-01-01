import { FieldValue, Timestamp, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import {
  emailMatchesWebsite,
  type ClaimListFilter,
  type ClaimReviewDetail,
  type ClaimStatus,
  type ClaimSummary,
  type ListClaimsResponse,
  type MyClaim,
  type PantryClaimant,
  type SubmitClaimRequest,
} from '@pantry-finder/shared';
import { COLLECTIONS } from '@pantry-finder/shared/firestore';
import { userProfileCache } from '../cache/userCache';
import { db } from '../config/firebase';
import { PantryClaimDocument } from '../models/pantry-claim.schema';
import { PantryUpdateDocument } from '../models/pantry-update.schema';
import { PantryDocument } from '../models/pantry.schema';
import { UserDocument } from '../models/user.schema';
import { sendDecisionEmail } from './decision-email';
import { sendAdminClaimEmail, sendClaimEmail } from './email.service';
import { ReviewError, oneLineAddress, toIso } from './review.service';
import { USERS_COLLECTION } from './user.service';

const PAGE_SIZE = 20;
const MAX_MY_CLAIMS = 100;

const FILTER_STATUSES: Record<ClaimListFilter, ClaimStatus[]> = {
  pending: ['pending'],
  approved: ['approved'],
  rejected: ['rejected'],
  ended: ['withdrawn', 'released', 'revoked'],
};

type DecisionStatus = 'approved' | 'rejected' | 'revoked';

function isDecision(status: ClaimStatus): status is DecisionStatus {
  return status === 'approved' || status === 'rejected' || status === 'revoked';
}

function fullName(c: PantryClaimDocument): string {
  return `${c.firstName} ${c.lastName}`.trim();
}

function toSummary(id: string, c: PantryClaimDocument): ClaimSummary {
  return {
    id,
    status: c.status,
    title: c.pantryName,
    subtitle: `${c.pantryLocation} · ${c.userEmail}`,
    createdAt: toIso(c.createdAt)!,
    resolvedAt: toIso(c.resolvedAt),
    resolvedBy: c.resolvedBy,
  };
}

export class PantryClaimService {
  private readonly claimsCol = db.collection(COLLECTIONS.pantryClaims);
  private readonly updatesCol = db.collection(COLLECTIONS.pantryUpdates);
  private readonly pantriesCol = db.collection(COLLECTIONS.pantries);
  private readonly usersCol = db.collection(USERS_COLLECTION);

  public async submit(userEmail: string, req: SubmitClaimRequest): Promise<string> {
    const ref = this.claimsCol.doc();
    const userRef = this.usersCol.doc(userEmail);
    const { claim, firstClaim } = await db.runTransaction(async (tx) => {
      const userSnap = await tx.get(userRef);
      const pantrySnap = await tx.get(this.pantriesCol.doc(req.pantryId));
      if (!userSnap.exists || !pantrySnap.exists) throw new ReviewError('not_found');
      const user = userSnap.data() as UserDocument;
      const pantry = pantrySnap.data() as PantryDocument;

      const own = await tx.get(
        this.claimsCol.where('userEmail', '==', userEmail).where('pantryId', '==', req.pantryId),
      );
      if (own.docs.some((d) => ['pending', 'approved'].includes((d.data() as PantryClaimDocument).status))) {
        throw new ReviewError('already_claimed');
      }

      const claim: PantryClaimDocument = {
        ...req,
        pantryName: pantry.name,
        pantryLocation: [pantry.city, pantry.state].filter(Boolean).join(', '),
        userEmail,
        firstName: user.firstName ?? '',
        lastName: user.lastName ?? '',
        status: 'pending',
        createdAt: Timestamp.now(),
      };
      tx.create(ref, claim);
      if (!user.hasClaims) tx.update(userRef, { hasClaims: true });
      return { claim, firstClaim: !user.hasClaims };
    });
    if (firstClaim) await userProfileCache().delete(userEmail);

    const sends = await Promise.allSettled([
      sendClaimEmail(userEmail, claim.firstName, 'submitted', claim.pantryName),
      sendAdminClaimEmail(ref.id, claim.pantryName, `${fullName(claim)} (${userEmail})`),
    ]);
    for (const s of sends) {
      if (s.status === 'rejected') console.error(`Email for new claim ${ref.id} failed:`, s.reason);
    }
    return ref.id;
  }

  public async listMine(userEmail: string): Promise<MyClaim[]> {
    const snapshot = await this.claimsCol
      .where('userEmail', '==', userEmail)
      .orderBy('createdAt', 'desc')
      .limit(MAX_MY_CLAIMS)
      .get();
    return snapshot.docs.map((d) => {
      const c = d.data() as PantryClaimDocument;
      return {
        id: d.id,
        pantryId: c.pantryId,
        pantryName: c.pantryName,
        pantryLocation: c.pantryLocation,
        status: c.status,
        reason: c.reason,
        createdAt: toIso(c.createdAt)!,
        resolvedAt: toIso(c.resolvedAt),
      };
    });
  }

  public async endOwn(id: string, userEmail: string): Promise<void> {
    await db.runTransaction(async (tx) => {
      const { ref, claim } = await this.readClaim(tx, id);
      if (claim.userEmail !== userEmail) throw new ReviewError('not_found');
      if (claim.status === 'approved') await this.endApproved(tx, id, claim);
      else if (claim.status !== 'pending') throw new ReviewError('claim_ended');
      this.resolve(tx, ref, claim.status === 'approved' ? 'released' : 'withdrawn', userEmail);
    });
  }

  public async list(filter: ClaimListFilter, cursor?: string): Promise<ListClaimsResponse> {
    let query = this.claimsCol.where('status', 'in', FILTER_STATUSES[filter]).orderBy('createdAt', 'desc');
    if (cursor) {
      const cursorSnap = await this.claimsCol.doc(cursor).get();
      if (cursorSnap.exists) query = query.startAfter(cursorSnap);
    }
    const snapshot = await query.limit(PAGE_SIZE + 1).get();
    const docs = snapshot.docs.slice(0, PAGE_SIZE);
    return {
      claims: docs.map((d) => toSummary(d.id, d.data() as PantryClaimDocument)),
      nextCursor: snapshot.docs.length > PAGE_SIZE ? docs[docs.length - 1].id : undefined,
    };
  }

  public async getDetail(id: string): Promise<ClaimReviewDetail> {
    const claim = await this.read(id);
    const [pantrySnap, claimants] = await Promise.all([
      this.pantriesCol.doc(claim.pantryId).get(),
      this.listClaimants(claim.pantryId),
    ]);
    const pantry = pantrySnap.data() as PantryDocument | undefined;
    return {
      summary: toSummary(id, claim),
      pantryId: claim.pantryId,
      pantry: pantry
        ? {
            name: pantry.name,
            address: oneLineAddress(pantry),
            phone: pantry.phone || undefined,
            email: pantry.email,
            website: pantry.website,
          }
        : null,
      claimant: {
        name: fullName(claim),
        email: claim.userEmail,
        relationship: claim.relationship,
        jobTitle: claim.jobTitle,
        phone: claim.phone,
        explanation: claim.explanation,
      },
      emailMatchesWebsite: emailMatchesWebsite(claim.userEmail, pantry?.website),
      otherClaimants: claimants.filter((c) => c.claimId !== id).map((c) => c.email),
      reason: claim.reason,
      decisionEmail: claim.decisionEmail && {
        status: claim.decisionEmail.status,
        at: toIso(claim.decisionEmail.at)!,
        error: claim.decisionEmail.error,
      },
    };
  }

  public async listClaimants(pantryId: string): Promise<PantryClaimant[]> {
    const snapshot = await this.approvedClaims(pantryId).get();
    return snapshot.docs.map((d) => {
      const c = d.data() as PantryClaimDocument;
      return { claimId: d.id, name: fullName(c), email: c.userEmail, approvedAt: toIso(c.resolvedAt) };
    });
  }

  public async approve(id: string, adminEmail: string): Promise<boolean> {
    await db.runTransaction(async (tx) => {
      const { ref, claim } = await this.readClaim(tx, id);
      if (claim.status !== 'pending') throw new ReviewError('not_pending');
      const pantryRef = this.pantriesCol.doc(claim.pantryId);
      if (!(await tx.get(pantryRef)).exists) throw new ReviewError('not_found');
      tx.update(pantryRef, { claimed: true, lastCrawledAt: FieldValue.delete() });
      this.resolve(tx, ref, 'approved', adminEmail);
    });
    return this.emailDecision(id);
  }

  public async reject(id: string, reason: string, adminEmail: string): Promise<boolean> {
    await db.runTransaction(async (tx) => {
      const { ref, claim } = await this.readClaim(tx, id);
      if (claim.status !== 'pending') throw new ReviewError('not_pending');
      this.resolve(tx, ref, 'rejected', adminEmail, reason);
    });
    return this.emailDecision(id);
  }

  public async revoke(id: string, reason: string, adminEmail: string): Promise<boolean> {
    await db.runTransaction(async (tx) => {
      const { ref, claim } = await this.readClaim(tx, id);
      if (claim.status !== 'approved') throw new ReviewError('not_approved');
      await this.endApproved(tx, id, claim);
      this.resolve(tx, ref, 'revoked', adminEmail, reason);
    });
    return this.emailDecision(id);
  }

  public async resendEmail(id: string): Promise<boolean> {
    const claim = await this.read(id);
    if (!isDecision(claim.status)) throw new ReviewError('invalid');
    if (claim.decisionEmail?.status === 'sent') throw new ReviewError('already_sent');
    return this.emailDecision(id);
  }

  private approvedClaims(pantryId: string): FirebaseFirestore.Query {
    return this.claimsCol.where('pantryId', '==', pantryId).where('status', '==', 'approved');
  }

  /** When the last claim ends, the pantry goes back to the crawler. */
  private async endApproved(tx: Transaction, claimId: string, claim: PantryClaimDocument): Promise<void> {
    const pantryRef = this.pantriesCol.doc(claim.pantryId);
    const approved = await tx.get(this.approvedClaims(claim.pantryId));
    const pantrySnap = await tx.get(pantryRef);
    const updateSnap = claim.latestUpdateId ? await tx.get(this.updatesCol.doc(claim.latestUpdateId)) : undefined;

    if (updateSnap?.exists && (updateSnap.data() as PantryUpdateDocument).status === 'pending') {
      tx.update(updateSnap.ref, { status: 'void', resolvedAt: Timestamp.now() });
    }
    if (!pantrySnap.exists || approved.docs.some((d) => d.id !== claimId)) return;
    tx.update(pantryRef, {
      claimed: FieldValue.delete(),
      ...((pantrySnap.data() as PantryDocument).website ? { lastCrawledAt: null } : {}),
    });
  }

  private resolve(tx: Transaction, ref: DocumentReference, status: ClaimStatus, by: string, reason?: string): void {
    tx.update(ref, {
      status,
      resolvedAt: Timestamp.now(),
      resolvedBy: by,
      reason: reason ?? FieldValue.delete(),
      decisionEmail: FieldValue.delete(),
    });
  }

  private async read(id: string): Promise<PantryClaimDocument> {
    const snap = await this.claimsCol.doc(id).get();
    if (!snap.exists) throw new ReviewError('not_found');
    return snap.data() as PantryClaimDocument;
  }

  private async readClaim(
    tx: Transaction,
    id: string,
  ): Promise<{ ref: DocumentReference; claim: PantryClaimDocument }> {
    const ref = this.claimsCol.doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ReviewError('not_found');
    return { ref, claim: snap.data() as PantryClaimDocument };
  }

  private emailDecision(id: string): Promise<boolean> {
    return sendDecisionEmail(this.claimsCol.doc(id), async () => {
      const claim = await this.read(id);
      if (!isDecision(claim.status)) throw new Error(`Claim is ${claim.status}`);
      await sendClaimEmail(claim.userEmail, claim.firstName, claim.status, claim.pantryName, claim.reason);
    });
  }
}
