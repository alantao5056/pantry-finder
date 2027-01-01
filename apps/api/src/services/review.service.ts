import { Timestamp } from 'firebase-admin/firestore';
import type {
  ListReviewItemsResponse,
  PantryDraft,
  ReviewItemStatus,
  ReviewItemSummary,
} from '@pantry-finder/shared';
import { db } from '../config/firebase';
import { ReviewItemDocument } from '../models/review-item.schema';
import { COLLECTIONS, mappingId, type FieldMappingDocument } from '@pantry-finder/shared/firestore';

const PAGE_SIZE = 20;

export type ReviewErrorCode =
  | 'not_found'
  | 'wrong_type'
  | 'not_pending'
  | 'geocode_failed'
  | 'invalid'
  | 'not_approved'
  | 'already_sent'
  | 'already_claimed'
  | 'claim_ended'
  | 'changed'
  | 'no_changes';

export class ReviewError extends Error {
  constructor(public readonly code: ReviewErrorCode) {
    super(code);
  }
}

export function toIso(ts?: Timestamp): string | undefined {
  return ts ? ts.toDate().toISOString() : undefined;
}

export function toSummary(id: string, doc: ReviewItemDocument): ReviewItemSummary {
  return {
    id,
    type: doc.type,
    status: doc.status,
    title: doc.title,
    subtitle: doc.subtitle,
    createdAt: toIso(doc.createdAt)!,
    resolvedAt: toIso(doc.resolvedAt),
    resolvedBy: doc.resolvedBy,
    addressCheck: doc.newMapping?.addressCheck?.status,
    phoneCheck: doc.newMapping?.phoneCheck?.status,
  };
}

export function oneLineAddress(d: Pick<PantryDraft, 'address1' | 'city' | 'state' | 'zipCode'>): string {
  return `${d.address1}, ${d.city}, ${d.state} ${d.zipCode}`;
}

export class ReviewService {
  private readonly reviewItemsCol = db.collection('review_items');
  private readonly mappingsCol = db.collection(COLLECTIONS.fieldMappings);

  /** Newest first. `cursor` is the last id of the previous page. */
  public async listItems(status: ReviewItemStatus, cursor?: string): Promise<ListReviewItemsResponse> {
    let query = this.reviewItemsCol.where('status', '==', status).orderBy('createdAt', 'desc');
    if (cursor) {
      const cursorSnap = await this.reviewItemsCol.doc(cursor).get();
      if (cursorSnap.exists) query = query.startAfter(cursorSnap);
    }
    const snapshot = await query.limit(PAGE_SIZE + 1).get();
    const docs = snapshot.docs.slice(0, PAGE_SIZE);
    return {
      items: docs.map((d) => toSummary(d.id, d.data() as ReviewItemDocument)),
      nextCursor: snapshot.docs.length > PAGE_SIZE ? docs[docs.length - 1].id : undefined,
    };
  }

  public async getItem(id: string): Promise<ReviewItemSummary> {
    const snap = await this.reviewItemsCol.doc(id).get();
    if (!snap.exists) throw new ReviewError('not_found');
    return toSummary(snap.id, snap.data() as ReviewItemDocument);
  }

  public async rejectItem(id: string, reason: string, adminEmail: string): Promise<void> {
    const itemRef = this.reviewItemsCol.doc(id);
    await db.runTransaction(async (tx) => {
      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists) throw new ReviewError('not_found');
      const item = itemSnap.data() as ReviewItemDocument;
      if (item.status !== 'pending') throw new ReviewError('not_pending');

      // A rejected mapping proposal frees its targets; the crawler proposes
      // again only once the site's content changes.
      const proposedRefs =
        item.type === 'new_mapping' && item.pantryId && item.newMapping
          ? item.newMapping.proposals.map((p) => this.mappingsCol.doc(mappingId(item.pantryId!, p.target)))
          : [];
      const proposedSnaps = proposedRefs.length ? await tx.getAll(...proposedRefs) : [];

      const now = Timestamp.now();
      for (const snap of proposedSnaps) {
        if (snap.exists && (snap.data() as FieldMappingDocument).status === 'proposed') tx.delete(snap.ref);
      }
      tx.update(itemRef, {
        status: 'rejected',
        resolvedAt: now,
        resolvedBy: adminEmail,
        rejectionReason: reason,
      });
    });
  }
}
