import { Timestamp } from 'firebase-admin/firestore';

/** `hearts/{userId}_{pantryId}`: one timestamp per heart sent. */
export interface HeartDocument {
  userId: string;
  pantryId: string;
  heartedAts: Timestamp[];
}

/** `heartQuotas/{userId}`: hearts sent on `day` (YYYY-MM-DD, HEART_DAY_TIMEZONE). */
export interface HeartQuotaDocument {
  day: string;
  count: number;
}
