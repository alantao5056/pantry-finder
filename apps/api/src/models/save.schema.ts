import { Timestamp } from 'firebase-admin/firestore';

/** `saves/{userId}_{pantryId}` */
export interface SaveDocument {
  userId: string;
  pantryId: string;
  savedAt: Timestamp;
}
