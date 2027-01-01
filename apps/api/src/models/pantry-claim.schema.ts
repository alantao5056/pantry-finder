import { Timestamp } from 'firebase-admin/firestore';
import type { ClaimRelationship, ClaimStatus } from '@pantry-finder/shared';

export interface PantryClaimDocument {
  pantryId: string;
  // Denormalized for the list views.
  pantryName: string;
  pantryLocation: string;
  userEmail: string;
  firstName: string;
  lastName: string;
  relationship: ClaimRelationship;
  jobTitle: string;
  phone: string;
  explanation: string;
  status: ClaimStatus;
  createdAt: Timestamp;
  resolvedAt?: Timestamp;
  resolvedBy?: string;
  reason?: string;
  // The only update that can be pending.
  latestUpdateId?: string;
  decisionEmail?: { status: 'sent' | 'failed'; at: Timestamp; error?: string };
}
