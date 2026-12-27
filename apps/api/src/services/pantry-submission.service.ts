import { GeoPoint, Timestamp } from 'firebase-admin/firestore';
import { GeoTransaction } from 'geofirestore';
import type {
  ApproveSubmissionResponse,
  ListSubmissionsResponse,
  NearbyPantry,
  PantryDraft,
  PantrySubmissionInfo,
  PantrySystemFields,
  ReviewItemStatus,
  ReviewSummary,
  SubmissionReviewDetail,
} from '@pantry-finder/shared';
import { isEmpty, stableStringify } from '@pantry-finder/shared';
import { COLLECTIONS } from '@pantry-finder/shared/firestore';
import { db, geoFirestore } from '../config/firebase';
import { invalidatePantryCaches } from '../cache/pantryCaches';
import { PantryChangeDocument } from '../models/pantry-change.schema';
import { PantrySubmissionDocument } from '../models/pantry-submission.schema';
import {
  FieldProvenance,
  FieldSource,
  PantryDocument,
  TrackedPantryField,
} from '../models/pantry.schema';
import { pruneUndefined } from '../utils/firestore.util';
import { sendPantryPublishedEmail } from './email.service';
import { GeoService } from './geo.service';
import { ReviewError, oneLineAddress, toIso } from './review.service';

// Closer pantries are flagged as possible duplicates.
const NEARBY_RADIUS_KM = 0.1;
const PAGE_SIZE = 20;

const TRACKED_FIELDS: TrackedPantryField[] = [
  'name', 'address1', 'address2', 'city', 'state', 'zipCode', 'phone', 'email',
  'website', 'aboutUs', 'contactName', 'notes', 'schedules', 'services',
];

function toSummary(id: string, s: PantrySubmissionDocument): ReviewSummary {
  return {
    id,
    status: s.status,
    title: s.name,
    subtitle: [s.city, s.state].filter(Boolean).join(', '),
    createdAt: toIso(s.createdAt)!,
    resolvedAt: toIso(s.reviewedAt),
    resolvedBy: s.reviewedBy,
  };
}

function submissionToDraft(s: PantrySubmissionDocument): PantryDraft {
  return {
    name: s.name,
    address1: s.address1,
    address2: s.address2,
    city: s.city,
    state: s.state ?? '',
    zipCode: s.zipCode ?? '',
    phone: s.phone,
    website: s.website,
    aboutUs: s.aboutUs,
    contactName: s.contactName,
    notes: s.notes,
    schedules: s.schedules ?? [],
    services: s.services ?? [],
  };
}

function toSystemFields(p: PantryDocument): PantrySystemFields {
  const fieldSources: PantrySystemFields['fieldSources'] = {};
  for (const [field, s] of Object.entries(p.fieldSources ?? {})) {
    fieldSources[field] = { source: s.source, at: toIso(s.at)! };
  }
  return {
    coordinates: { latitude: p.coordinates.latitude, longitude: p.coordinates.longitude },
    geohash: p.g?.geohash,
    source: p.source,
    heartCount: p.heartCount ?? 0,
    fieldSources,
    createdAt: toIso(p.createdAt),
    updatedAt: toIso(p.updatedAt),
    lastCrawledAt: p.lastCrawledAt === null ? null : toIso(p.lastCrawledAt),
  };
}

export class PantrySubmissionService {
  private readonly submissionsCol = db.collection(COLLECTIONS.pantrySubmissions);
  private readonly pantriesCol = db.collection(COLLECTIONS.pantries);
  private readonly changesCol = db.collection(COLLECTIONS.pantryChanges);
  private readonly geoService = new GeoService();

  public async createSubmission(submission: PantrySubmissionDocument): Promise<string> {
    const ref = await this.submissionsCol.add(pruneUndefined(submission));
    return ref.id;
  }

  /** Newest first. `cursor` is the last id of the previous page. */
  public async list(status: ReviewItemStatus, cursor?: string): Promise<ListSubmissionsResponse> {
    let query = this.submissionsCol.where('status', '==', status).orderBy('createdAt', 'desc');
    if (cursor) {
      const cursorSnap = await this.submissionsCol.doc(cursor).get();
      if (cursorSnap.exists) query = query.startAfter(cursorSnap);
    }
    const snapshot = await query.limit(PAGE_SIZE + 1).get();
    const docs = snapshot.docs.slice(0, PAGE_SIZE);
    return {
      submissions: docs.map((d) => toSummary(d.id, d.data() as PantrySubmissionDocument)),
      nextCursor: snapshot.docs.length > PAGE_SIZE ? docs[docs.length - 1].id : undefined,
    };
  }

  public async getDetail(id: string): Promise<SubmissionReviewDetail> {
    const submission = await this.read(id);
    const { pantryId, publishedEmail } = submission;
    const draft = submissionToDraft(submission);

    // A geocoder outage must not make the submission unreadable.
    const location = await this.geoService.geocodeAddress(oneLineAddress(draft)).catch((err) => {
      console.error('Geocoding a submission failed:', err);
      return null;
    });
    const nearby = location ? await this.findNearby(location.latitude, location.longitude) : [];
    const pantrySnap = pantryId ? await this.pantriesCol.doc(pantryId).get() : undefined;

    return {
      summary: toSummary(id, submission),
      submitter: {
        firstName: submission.submitterFirstName,
        lastName: submission.submitterLastName,
        email: submission.submitterEmail,
        relationship: submission.submitterRelationship,
        accountEmail: submission.submitterAccountEmail,
      },
      draft,
      location,
      // The approved pantry sits at the submitted address itself.
      nearby: nearby.filter((p) => p.id !== pantryId),
      pantryId,
      system: pantrySnap?.exists ? toSystemFields(pantrySnap.data() as PantryDocument) : undefined,
      publishedEmail: publishedEmail && {
        status: publishedEmail.status,
        at: toIso(publishedEmail.at)!,
        error: publishedEmail.error,
      },
      rejectionReason: submission.rejectionReason,
    };
  }

  public async getInfo(id: string): Promise<PantrySubmissionInfo> {
    const submission = (await this.submissionsCol.doc(id).get()).data() as PantrySubmissionDocument | undefined;
    return {
      id,
      submittedAt: toIso(submission?.createdAt),
      approvedAt: toIso(submission?.reviewedAt),
      approvedBy: submission?.reviewedBy,
    };
  }

  /** A failed email doesn't undo the approval. */
  public async approve(id: string, draft: PantryDraft, adminEmail: string): Promise<ApproveSubmissionResponse> {
    // Geocode outside the transaction, which can be retried.
    const location = await this.geoService.geocodeAddress(oneLineAddress(draft));
    if (!location) throw new ReviewError('geocode_failed');

    const subRef = this.submissionsCol.doc(id);
    const { pantryId, submission } = await db.runTransaction(async (tx) => {
      const submission = await this.readPending(tx, subRef);
      const submitted = submissionToDraft(submission);

      const now = Timestamp.now();
      const fieldSources: Partial<Record<TrackedPantryField, FieldProvenance>> = {};
      for (const field of TRACKED_FIELDS) {
        if (isEmpty(draft[field])) continue;
        const source: FieldSource =
          stableStringify(pruneUndefined(draft[field])) === stableStringify(pruneUndefined(submitted[field]))
            ? 'user_submission'
            : 'admin';
        fieldSources[field] = { source, at: now };
      }

      const pantry: Omit<PantryDocument, 'id'> = {
        name: draft.name,
        address1: draft.address1,
        address2: draft.address2 ?? '',
        city: draft.city,
        state: draft.state,
        zipCode: draft.zipCode,
        phone: draft.phone ?? '',
        email: draft.email,
        coordinates: new GeoPoint(location.latitude, location.longitude),
        website: draft.website,
        aboutUs: draft.aboutUs,
        contactName: draft.contactName,
        notes: draft.notes,
        schedules: draft.schedules,
        services: draft.services.map((s) => ({
          ...s,
          foodProgramTypeDescription: s.foodProgramTypeDescription ?? '',
        })),
        source: 'user_submission',
        submissionId: id,
        fieldSources,
        // Joins the crawl queue (tools/crawler/select.ts), first in line.
        ...(draft.website ? { lastCrawledAt: null } : {}),
        createdAt: now,
        updatedAt: now,
      };
      const pantryData = pruneUndefined(pantry);

      const pantryRef = this.pantriesCol.doc();
      // GeoTransaction adds the `g` geohash field that radius search relies on.
      new GeoTransaction(tx).set(pantryRef, pantryData);

      const change: PantryChangeDocument = {
        pantryId: pantryRef.id,
        kind: 'create',
        newValue: pantryData,
        source: 'user_submission',
        actor: adminEmail,
        submissionId: id,
        createdAt: now,
      };
      tx.create(this.changesCol.doc(), change);

      tx.update(subRef, {
        status: 'approved',
        reviewedAt: now,
        reviewedBy: adminEmail,
        pantryId: pantryRef.id,
      });

      return { pantryId: pantryRef.id, submission };
    });
    await invalidatePantryCaches({ id: pantryId, state: draft.state, city: draft.city });
    const emailSent = await this.emailSubmitter(id, submission, draft.name, pantryId);
    return { pantryId, emailSent };
  }

  public async reject(id: string, reason: string, adminEmail: string): Promise<void> {
    const subRef = this.submissionsCol.doc(id);
    await db.runTransaction(async (tx) => {
      await this.readPending(tx, subRef);
      tx.update(subRef, {
        status: 'rejected',
        reviewedAt: Timestamp.now(),
        reviewedBy: adminEmail,
        rejectionReason: reason,
      });
    });
  }

  public async sendPublishedEmail(id: string): Promise<boolean> {
    const submission = await this.read(id);
    if (submission.status !== 'approved' || !submission.pantryId) throw new ReviewError('not_approved');
    if (submission.publishedEmail?.status === 'sent') throw new ReviewError('already_sent');
    const pantrySnap = await this.pantriesCol.doc(submission.pantryId).get();
    if (!pantrySnap.exists) throw new ReviewError('not_found');
    return this.emailSubmitter(id, submission, (pantrySnap.data() as PantryDocument).name, pantrySnap.id);
  }

  private async read(id: string): Promise<PantrySubmissionDocument> {
    const snap = await this.submissionsCol.doc(id).get();
    if (!snap.exists) throw new ReviewError('not_found');
    return snap.data() as PantrySubmissionDocument;
  }

  private async readPending(
    tx: FirebaseFirestore.Transaction,
    ref: FirebaseFirestore.DocumentReference,
  ): Promise<PantrySubmissionDocument> {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ReviewError('not_found');
    const submission = snap.data() as PantrySubmissionDocument;
    if (submission.status !== 'pending') throw new ReviewError('not_pending');
    return submission;
  }

  /** Never throws. */
  private async emailSubmitter(
    submissionId: string,
    submission: PantrySubmissionDocument,
    pantryName: string,
    pantryId: string,
  ): Promise<boolean> {
    let error: string | undefined;
    try {
      await sendPantryPublishedEmail(
        submission.submitterEmail,
        submission.submitterFirstName,
        pantryName,
        pantryId,
      );
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      console.error(`Published email for submission ${submissionId} failed:`, err);
    }
    const publishedEmail: PantrySubmissionDocument['publishedEmail'] = {
      status: error === undefined ? 'sent' : 'failed',
      at: Timestamp.now(),
      error,
    };
    try {
      await this.submissionsCol.doc(submissionId).update({ publishedEmail: pruneUndefined(publishedEmail) });
    } catch (err) {
      console.error(`Recording the published email for submission ${submissionId} failed:`, err);
    }
    return error === undefined;
  }

  private async findNearby(latitude: number, longitude: number): Promise<NearbyPantry[]> {
    const snapshot = await geoFirestore
      .collection('pantries')
      .near({ center: new GeoPoint(latitude, longitude), radius: NEARBY_RADIUS_KM })
      .get();

    return snapshot.docs
      .map((doc) => {
        const data = doc.data() as unknown as PantryDocument;
        // GeoFirestore attaches `distance` (km) to each snapshot.
        const distanceKm = (doc as any).distance as number | undefined;
        return {
          id: doc.id,
          name: data.name,
          address: [data.address1, data.city, data.state, data.zipCode].filter(Boolean).join(', '),
          distanceMeters: Math.round((distanceKm ?? 0) * 1000),
        };
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters);
  }
}
