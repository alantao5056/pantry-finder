import { db } from '../config/firebase';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HeartQuotaDocument } from '../models/heart.schema';
import { PantryDocument } from '../models/pantry.schema';
import { pantryByIdCache } from '../cache/pantryCaches';
import { DAILY_HEART_LIMIT } from '@pantry-finder/shared';
import { HEART_DAY_TIMEZONE } from '../config/constants';

export type SendHeartResult =
  | { status: 'sent'; heartCount: number }
  | { status: 'quota_exceeded' }
  | { status: 'not_found' };

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: HEART_DAY_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export class HeartsService {
  private heartsCol = db.collection('hearts');
  private quotasCol = db.collection('heartQuotas');
  private pantriesCol = db.collection('pantries');

  async sendHeart(userId: string, pantryId: string): Promise<SendHeartResult> {
    const heartRef = this.heartsCol.doc(`${userId}_${pantryId}`);
    const quotaRef = this.quotasCol.doc(userId);
    const pantryRef = this.pantriesCol.doc(pantryId);
    const today = dayFormat.format(new Date());

    const result = await db.runTransaction<SendHeartResult>(async (tx) => {
      const [pantrySnap, quotaSnap] = await Promise.all([tx.get(pantryRef), tx.get(quotaRef)]);
      if (!pantrySnap.exists) return { status: 'not_found' };

      const quota = quotaSnap.data() as HeartQuotaDocument | undefined;
      const sentToday = quota?.day === today ? quota.count : 0;
      if (sentToday >= DAILY_HEART_LIMIT) return { status: 'quota_exceeded' };

      const heartCount = ((pantrySnap.data() as PantryDocument).heartCount ?? 0) + 1;
      tx.set(quotaRef, { day: today, count: sentToday + 1 } satisfies HeartQuotaDocument);
      tx.set(
        heartRef,
        { userId, pantryId, heartedAts: FieldValue.arrayUnion(Timestamp.now()) },
        { merge: true }
      );
      tx.update(pantryRef, { heartCount: FieldValue.increment(1) });
      return { status: 'sent', heartCount };
    });

    if (result.status === 'sent') {
      const cached = await pantryByIdCache().get(pantryId);
      if (cached) await pantryByIdCache().set(pantryId, { ...cached, heartCount: result.heartCount });
    }
    return result;
  }
}
