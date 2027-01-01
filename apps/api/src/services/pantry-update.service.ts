import { FieldValue, GeoPoint, Timestamp, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import {
  UPDATE_TARGET_LABELS,
  pruneUndefined,
  type AddressFields,
  type ApprovePantryUpdateRequest,
  type EditValue,
  type ListPantryUpdatesResponse,
  type MyPantryUpdate,
  type PantryUpdateForm,
  type PantryUpdateReviewDetail,
  type PantryUpdateStatus,
  type PantryUpdateSummary,
  type SubmitPantryUpdateRequest,
  type UpdateChangeView,
  type UpdateListFilter,
} from '@pantry-finder/shared';
import {
  COLLECTIONS,
  locationOf,
  planFieldUpdates,
  sameLocation,
  writeAddressUpdate,
  writeFieldUpdates,
  type FieldMappingDocument,
  type FieldUpdate,
  type PantryLocation,
  type StoredLocation,
} from '@pantry-finder/shared/firestore';
import { db } from '../config/firebase';
import { invalidatePantryCaches } from '../cache/pantryCaches';
import { PantryClaimDocument } from '../models/pantry-claim.schema';
import { PantryUpdateDocument, StoredUpdateChange } from '../models/pantry-update.schema';
import { PantryDocument, ServiceSchema } from '../models/pantry.schema';
import { addressFieldsOf, geoHashOf } from '../utils/location.util';
import { toServiceDraft } from '../utils/pantry-draft.util';
import {
  diffServices,
  hasConflict,
  overlayUpdate,
  planPantryUpdate,
  toUpdateDraft,
} from '../utils/pantry-update.util';
import { sendDecisionEmail } from './decision-email';
import { sendAdminUpdateEmail, sendUpdateEmail } from './email.service';
import { GeoService } from './geo.service';
import { ReviewError, oneLineAddress, toIso } from './review.service';

type StoredPantry = Omit<PantryDocument, 'id'>;

const PAGE_SIZE = 20;
const MAX_MY_UPDATES = 100;

const FILTER_STATUSES: Record<UpdateListFilter, PantryUpdateStatus[]> = {
  pending: ['pending'],
  approved: ['approved'],
  rejected: ['rejected'],
  ended: ['withdrawn', 'void'],
};

export class InvalidUpdateError extends Error {
  constructor(public readonly fields: string[]) {
    super('invalid_update');
  }
}

const labelsOf = (u: PantryUpdateDocument): string[] => u.changes.map((c) => UPDATE_TARGET_LABELS[c.target]);
const fullName = (u: PantryUpdateDocument): string => `${u.firstName} ${u.lastName}`.trim();
const addressChangeOf = (u: PantryUpdateDocument): AddressFields | undefined =>
  u.changes.find((c) => c.target === 'address')?.proposed as AddressFields | undefined;

function toSummary(id: string, u: PantryUpdateDocument): PantryUpdateSummary {
  return {
    id,
    status: u.status,
    title: u.pantryName,
    subtitle: `${labelsOf(u).join(', ')} · ${u.userEmail}`,
    createdAt: toIso(u.createdAt)!,
    resolvedAt: toIso(u.resolvedAt),
    resolvedBy: u.resolvedBy,
  };
}

function viewValue(target: StoredUpdateChange['target'], value: unknown): EditValue {
  if (target === 'address') {
    const a = value as AddressFields;
    return [a.address1, a.address2, a.city, `${a.state} ${a.zipCode}`].filter(Boolean).join(', ');
  }
  if (target === 'services') return ((value ?? []) as ServiceSchema[]).map(toServiceDraft);
  return (value ?? '') as EditValue;
}

function toChangeView(u: PantryUpdateDocument, c: StoredUpdateChange, live: StoredPantry | undefined): UpdateChangeView {
  const conflict = u.status === 'pending' && live !== undefined && hasConflict(live, c);
  return {
    target: c.target,
    oldValue: viewValue(c.target, c.base),
    newValue: viewValue(c.target, c.proposed),
    services:
      c.target === 'services'
        ? diffServices(
            (c.base ?? []) as unknown as ServiceSchema[],
            c.proposed as unknown as ServiceSchema[],
            u.serviceSources ?? [],
          )
        : undefined,
    liveValue: conflict ? viewValue(c.target, c.target === 'address' ? live : live[c.target]) : undefined,
  };
}

export class PantryUpdateService {
  private readonly updatesCol = db.collection(COLLECTIONS.pantryUpdates);
  private readonly claimsCol = db.collection(COLLECTIONS.pantryClaims);
  private readonly pantriesCol = db.collection(COLLECTIONS.pantries);
  private readonly mappingsCol = db.collection(COLLECTIONS.fieldMappings);
  private readonly geoService = new GeoService();


  public async getForm(claimId: string, userEmail: string): Promise<PantryUpdateForm> {
    const claim = this.checkClaim((await this.claimsCol.doc(claimId).get()).data(), userEmail);
    const [pantrySnap, updateSnap] = await Promise.all([
      this.pantriesCol.doc(claim.pantryId).get(),
      claim.latestUpdateId ? this.updatesCol.doc(claim.latestUpdateId).get() : undefined,
    ]);
    if (!pantrySnap.exists) throw new ReviewError('not_found');
    const pantry = pantrySnap.data() as StoredPantry;
    const update = updateSnap?.data() as PantryUpdateDocument | undefined;
    const open = update && (update.status === 'pending' || update.status === 'rejected') ? update : undefined;
    return {
      pantryId: claim.pantryId,
      pantryName: pantry.name,
      baseUpdatedAt: toIso(pantry.updatedAt),
      current: toUpdateDraft(pantry),
      draft: open ? overlayUpdate(pantry, open) : toUpdateDraft(pantry),
      update: open && { status: open.status as 'pending' | 'rejected', message: open.message },
    };
  }

  public async submit(claimId: string, userEmail: string, req: SubmitPantryUpdateRequest): Promise<void> {
    const claimRef = this.claimsCol.doc(claimId);
    const created = await db.runTransaction(async (tx) => {
      const claim = this.checkClaim((await tx.get(claimRef)).data(), userEmail);
      const pantrySnap = await tx.get(this.pantriesCol.doc(claim.pantryId));
      if (!pantrySnap.exists) throw new ReviewError('not_found');
      const pantry = pantrySnap.data() as StoredPantry;
      if (toIso(pantry.updatedAt) !== req.baseUpdatedAt) throw new ReviewError('changed');
      const pending = await this.pendingUpdate(tx, claim);

      const { changes, serviceSources, invalid } = planPantryUpdate(pantry, req.draft);
      if (invalid.length) throw new InvalidUpdateError(invalid);
      if (!changes.length) throw new ReviewError('no_changes');

      if (pending) {
        tx.update(pending.ref, {
          changes: pruneUndefined(changes),
          serviceSources: serviceSources ?? FieldValue.delete(),
          pantryName: pantry.name,
          revision: pending.update.revision + 1,
        });
        return null;
      }
      const ref = this.updatesCol.doc();
      const update: PantryUpdateDocument = {
        pantryId: claim.pantryId,
        claimId,
        pantryName: pantry.name,
        pantryLocation: [pantry.city, pantry.state].filter(Boolean).join(', '),
        userEmail,
        firstName: claim.firstName,
        lastName: claim.lastName,
        changes,
        serviceSources,
        revision: 1,
        status: 'pending',
        createdAt: Timestamp.now(),
      };
      tx.create(ref, pruneUndefined(update));
      tx.update(claimRef, { latestUpdateId: ref.id });
      return { id: ref.id, update };
    });
    if (!created) return;

    const { id, update } = created;
    const sends = await Promise.allSettled([
      sendUpdateEmail(userEmail, update.firstName, 'submitted', { ...update, changed: labelsOf(update) }),
      sendAdminUpdateEmail(id, update.pantryName, `${fullName(update)} (${userEmail})`, labelsOf(update)),
    ]);
    for (const s of sends) {
      if (s.status === 'rejected') console.error(`Email for new pantry update ${id} failed:`, s.reason);
    }
  }

  public async withdraw(claimId: string, userEmail: string): Promise<void> {
    await db.runTransaction(async (tx) => {
      const claim = this.checkClaim((await tx.get(this.claimsCol.doc(claimId))).data(), userEmail);
      const pending = await this.pendingUpdate(tx, claim);
      if (!pending) throw new ReviewError('not_pending');
      this.resolve(tx, pending.ref, 'withdrawn', userEmail);
    });
  }

  public async listMine(userEmail: string): Promise<MyPantryUpdate[]> {
    const snapshot = await this.updatesCol
      .where('userEmail', '==', userEmail)
      .orderBy('createdAt', 'desc')
      .limit(MAX_MY_UPDATES)
      .get();
    return snapshot.docs.map((d) => {
      const u = d.data() as PantryUpdateDocument;
      return {
        id: d.id,
        claimId: u.claimId,
        status: u.status,
        targets: u.changes.map((c) => c.target),
        message: u.message,
        createdAt: toIso(u.createdAt)!,
        resolvedAt: toIso(u.resolvedAt),
      };
    });
  }


  public async list(filter: UpdateListFilter, cursor?: string): Promise<ListPantryUpdatesResponse> {
    let query = this.updatesCol.where('status', 'in', FILTER_STATUSES[filter]).orderBy('createdAt', 'desc');
    if (cursor) {
      const cursorSnap = await this.updatesCol.doc(cursor).get();
      if (cursorSnap.exists) query = query.startAfter(cursorSnap);
    }
    const snapshot = await query.limit(PAGE_SIZE + 1).get();
    const docs = snapshot.docs.slice(0, PAGE_SIZE);
    return {
      updates: docs.map((d) => toSummary(d.id, d.data() as PantryUpdateDocument)),
      nextCursor: snapshot.docs.length > PAGE_SIZE ? docs[docs.length - 1].id : undefined,
    };
  }

  public async getDetail(id: string): Promise<PantryUpdateReviewDetail> {
    const update = await this.read(id);
    const pantry = (await this.pantriesCol.doc(update.pantryId).get()).data() as StoredPantry | undefined;
    const address = update.status === 'pending' ? addressChangeOf(update) : undefined;
    // A geocoder outage must not make the update unreadable.
    const addressNotFound =
      address !== undefined &&
      (await this.geoService.geocodeAddress(oneLineAddress(address)).catch((err) => {
        console.error('Geocoding a pantry update failed:', err);
        return undefined;
      })) === null;
    return {
      summary: toSummary(id, update),
      pantryId: update.pantryId,
      pantryExists: pantry !== undefined,
      claimId: update.claimId,
      submitter: { name: fullName(update), email: update.userEmail },
      revision: update.revision,
      pantryUpdatedAt: toIso(pantry?.updatedAt),
      changes: update.changes.map((c) => toChangeView(update, c, pantry)),
      addressNotFound,
      message: update.message,
      decisionEmail: update.decisionEmail && {
        status: update.decisionEmail.status,
        at: toIso(update.decisionEmail.at)!,
        error: update.decisionEmail.error,
      },
    };
  }

  public async approve(id: string, req: ApprovePantryUpdateRequest, adminEmail: string): Promise<boolean> {
    // Geocode outside the transaction, which can be retried.
    const address = addressChangeOf(await this.read(id));
    let coordinates: GeoPoint | undefined;
    if (address) {
      const point = await this.geoService.geocodeAddress(oneLineAddress(address));
      if (!point) throw new ReviewError('geocode_failed');
      coordinates = new GeoPoint(point.latitude, point.longitude);
    }

    const ref = this.updatesCol.doc(id);
    const location = await db.runTransaction(async (tx) => {
      const update = await this.readPending(tx, ref);
      const pantryRef = this.pantriesCol.doc(update.pantryId);
      const pantrySnap = await tx.get(pantryRef);
      if (!pantrySnap.exists) throw new ReviewError('not_found');
      const pantry = pantrySnap.data() as StoredPantry;
      if (update.revision !== req.revision || toIso(pantry.updatedAt) !== req.pantryUpdatedAt) {
        throw new ReviewError('changed');
      }
      const services = update.changes.find((c) => c.target === 'services');
      // Field mappings point at services by index.
      const inPlace =
        !services ||
        (!hasConflict(pantry, services) &&
          update.serviceSources?.length === (pantry.services ?? []).length &&
          update.serviceSources.every((source, i) => source === i));
      const mappings = inPlace ? [] : (await tx.get(this.mappingsCol.where('pantryId', '==', update.pantryId))).docs;

      const ctx = { source: 'claimant' as const, actor: adminEmail, now: Timestamp.now(), updateId: id };
      const fields = update.changes.flatMap((c): FieldUpdate[] =>
        c.target === 'address' ? [] : [{ target: c.target, value: c.proposed as EditValue }],
      );
      writeFieldUpdates(tx, db, pantryRef, pantry, planFieldUpdates(pantry, fields), ctx);

      let location: PantryLocation = { id: pantryRef.id, state: pantry.state, city: pantry.city };
      const proposed = addressChangeOf(update);
      if (proposed && coordinates) {
        const previous = locationOf(pantry, pantry.g ?? geoHashOf(pantry.coordinates));
        const next: StoredLocation = { ...addressFieldsOf(proposed), coordinates, g: geoHashOf(coordinates) };
        if (!sameLocation(previous, next)) {
          writeAddressUpdate(tx, db, pantryRef, previous, next, ctx);
          location = { ...location, state: next.state, city: next.city, movedFrom: { state: pantry.state, city: pantry.city } };
        }
      }
      for (const m of mappings) {
        if ((m.data() as FieldMappingDocument).target.startsWith('services.')) tx.delete(m.ref);
      }
      const name = update.changes.find((c) => c.target === 'name')?.proposed;
      if (name) tx.update(this.claimsCol.doc(update.claimId), { pantryName: name });
      this.resolve(tx, ref, 'approved', adminEmail);
      return location;
    });
    await invalidatePantryCaches(location);
    return this.emailDecision(id);
  }

  public async reject(id: string, message: string, adminEmail: string): Promise<boolean> {
    const ref = this.updatesCol.doc(id);
    await db.runTransaction(async (tx) => {
      await this.readPending(tx, ref);
      this.resolve(tx, ref, 'rejected', adminEmail, message);
    });
    return this.emailDecision(id);
  }

  public async resendEmail(id: string): Promise<boolean> {
    const update = await this.read(id);
    if (update.status !== 'approved' && update.status !== 'rejected') throw new ReviewError('invalid');
    if (update.decisionEmail?.status === 'sent') throw new ReviewError('already_sent');
    return this.emailDecision(id);
  }


  private checkClaim(data: unknown, userEmail: string): PantryClaimDocument {
    const claim = data as PantryClaimDocument | undefined;
    if (!claim || claim.userEmail !== userEmail) throw new ReviewError('not_found');
    if (claim.status !== 'approved') throw new ReviewError('claim_ended');
    return claim;
  }

  private async pendingUpdate(
    tx: Transaction,
    claim: PantryClaimDocument,
  ): Promise<{ ref: DocumentReference; update: PantryUpdateDocument } | null> {
    if (!claim.latestUpdateId) return null;
    const ref = this.updatesCol.doc(claim.latestUpdateId);
    const update = (await tx.get(ref)).data() as PantryUpdateDocument | undefined;
    return update?.status === 'pending' ? { ref, update } : null;
  }

  private async read(id: string): Promise<PantryUpdateDocument> {
    const snap = await this.updatesCol.doc(id).get();
    if (!snap.exists) throw new ReviewError('not_found');
    return snap.data() as PantryUpdateDocument;
  }

  private async readPending(tx: Transaction, ref: DocumentReference): Promise<PantryUpdateDocument> {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ReviewError('not_found');
    const update = snap.data() as PantryUpdateDocument;
    if (update.status !== 'pending') throw new ReviewError('not_pending');
    return update;
  }

  private resolve(tx: Transaction, ref: DocumentReference, status: PantryUpdateStatus, by: string, message?: string): void {
    tx.update(ref, pruneUndefined({ status, resolvedAt: Timestamp.now(), resolvedBy: by, message }));
  }

  private emailDecision(id: string): Promise<boolean> {
    return sendDecisionEmail(this.updatesCol.doc(id), async () => {
      const u = await this.read(id);
      if (u.status !== 'approved' && u.status !== 'rejected') throw new Error(`Update is ${u.status}`);
      await sendUpdateEmail(u.userEmail, u.firstName, u.status, { ...u, changed: labelsOf(u) });
    });
  }
}
