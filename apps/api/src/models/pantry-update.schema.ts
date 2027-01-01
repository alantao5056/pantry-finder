import { Timestamp } from 'firebase-admin/firestore';
import type { AddressFields, EditValue, PantryUpdateStatus, UpdateTarget } from '@pantry-finder/shared';

export interface StoredUpdateChange {
  target: UpdateTarget;
  // The live value when it was submitted; null = absent.
  base: EditValue | AddressFields | null;
  proposed: EditValue | AddressFields;
}

export interface PantryUpdateDocument {
  pantryId: string;
  claimId: string;
  // Denormalized for the list views.
  pantryName: string;
  pantryLocation: string;
  userEmail: string;
  firstName: string;
  lastName: string;
  changes: StoredUpdateChange[];
  // Per proposed service: its index in the base list (null = new).
  serviceSources?: (number | null)[];
  // Bumped each time the user edits it while pending.
  revision: number;
  status: PantryUpdateStatus;
  createdAt: Timestamp;
  resolvedAt?: Timestamp;
  resolvedBy?: string;
  message?: string;
  decisionEmail?: { status: 'sent' | 'failed'; at: Timestamp; error?: string };
}
