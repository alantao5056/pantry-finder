// ---- Updates claimants submit to their pantries (docs/pantry-claims-design.md) ----

import type { PantryDraft, PublishedEmailInfo, ServiceDraft } from './admin.js';
import type { TextTarget } from './crawl.js';
import type { EditValue, ServiceTextField } from './edit-targets.js';

/** `void`: pending when its claim ended. */
export type PantryUpdateStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'void';

export type UpdateTarget = 'name' | 'address' | TextTarget | 'schedules' | 'services';

export const UPDATE_TARGET_LABELS: Record<UpdateTarget, string> = {
  name: 'Name',
  address: 'Address',
  phone: 'Phone',
  email: 'Email',
  website: 'Website',
  contactName: 'Contact person',
  aboutUs: 'About',
  notes: 'Notes',
  schedules: 'Operating hours',
  services: 'Services',
};

export interface ServiceUpdateDraft extends ServiceDraft {
  /** Index of the live service this one edits; absent for a new service. */
  sourceIndex?: number;
}

export interface PantryUpdateDraft extends Omit<PantryDraft, 'services'> {
  services: ServiceUpdateDraft[];
}

export interface SubmitPantryUpdateRequest {
  draft: PantryUpdateDraft;
  /** The loaded form's `baseUpdatedAt`; a stale one is refused. */
  baseUpdatedAt?: string;
}

export interface PantryUpdateForm {
  pantryId: string;
  pantryName: string;
  baseUpdatedAt?: string;
  current: PantryUpdateDraft;
  /** `current` with the changes of `update` on top. */
  draft: PantryUpdateDraft;
  update?: { status: 'pending' | 'rejected'; message?: string };
}

export interface MyPantryUpdate {
  id: string;
  claimId: string;
  status: PantryUpdateStatus;
  targets: UpdateTarget[];
  message?: string;
  createdAt: string;
  resolvedAt?: string;
}

export const UPDATE_LIST_FILTERS = ['pending', 'approved', 'rejected', 'ended'] as const;
/** `ended`: withdrawn or void. */
export type UpdateListFilter = (typeof UPDATE_LIST_FILTERS)[number];

export interface PantryUpdateSummary {
  id: string;
  status: PantryUpdateStatus;
  title: string;
  subtitle?: string;
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface ListPantryUpdatesResponse {
  updates: PantryUpdateSummary[];
  nextCursor?: string;
}

export type ServiceField = ServiceTextField | 'foodOfferings' | 'notes' | 'schedules';

export interface ServiceChange {
  kind: 'added' | 'removed' | 'changed';
  name: string;
  fields: { field: ServiceField; oldValue: EditValue; newValue: EditValue }[];
}

export interface UpdateChangeView {
  target: UpdateTarget;
  oldValue: EditValue;
  newValue: EditValue;
  services?: ServiceChange[];
  /** Pending only: the live value, when it changed after the update was submitted. */
  liveValue?: EditValue;
}

export interface PantryUpdateReviewDetail {
  summary: PantryUpdateSummary;
  pantryId: string;
  pantryExists: boolean;
  claimId: string;
  submitter: { name: string; email: string };
  /** Sent back on approval, with `pantryUpdatedAt`; a stale one is refused. */
  revision: number;
  pantryUpdatedAt?: string;
  changes: UpdateChangeView[];
  addressNotFound: boolean;
  message?: string;
  decisionEmail?: PublishedEmailInfo;
}

export interface ApprovePantryUpdateRequest {
  revision: number;
  pantryUpdatedAt?: string;
}
