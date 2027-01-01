// ---- Pantry claims (docs/pantry-claims-design.md) ----

import type { PublishedEmailInfo } from './admin.js';
import type { MyPantryUpdate } from './pantry-updates.js';

export const CLAIM_RELATIONSHIPS = ['owner', 'staff', 'volunteer', 'board', 'other'] as const;
export type ClaimRelationship = (typeof CLAIM_RELATIONSHIPS)[number];

export const CLAIM_RELATIONSHIP_LABELS: Record<ClaimRelationship, string> = {
  owner: 'Owner or director',
  staff: 'Staff member',
  volunteer: 'Volunteer',
  board: 'Board member',
  other: 'Other',
};

export function isClaimRelationship(value: unknown): value is ClaimRelationship {
  return typeof value === 'string' && (CLAIM_RELATIONSHIPS as readonly string[]).includes(value);
}

export const CLAIM_JOB_TITLE_MAX = 100;
export const CLAIM_PHONE_MAX = 40;
export const CLAIM_EXPLANATION_MAX = 2000;

/** `withdrawn`: pending, taken back by the user. `released`: approved, given up by the user. */
export type ClaimStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'released' | 'revoked';

export const CLAIM_LIST_FILTERS = ['pending', 'approved', 'rejected', 'ended'] as const;
/** `ended`: withdrawn, released or revoked. */
export type ClaimListFilter = (typeof CLAIM_LIST_FILTERS)[number];

export interface SubmitClaimRequest {
  pantryId: string;
  relationship: ClaimRelationship;
  jobTitle: string;
  phone: string;
  explanation: string;
}

export interface MyClaim {
  id: string;
  pantryId: string;
  pantryName: string;
  pantryLocation: string;
  status: ClaimStatus;
  reason?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface ListMyClaimsResponse {
  claims: MyClaim[];
  updates: MyPantryUpdate[];
}

export interface ClaimSummary {
  id: string;
  status: ClaimStatus;
  title: string;
  subtitle?: string;
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface ListClaimsResponse {
  claims: ClaimSummary[];
  nextCursor?: string;
}

export interface ClaimReviewDetail {
  summary: ClaimSummary;
  pantryId: string;
  /** Null when the pantry no longer exists. */
  pantry: { name: string; address: string; phone?: string; email?: string; website?: string } | null;
  claimant: {
    name: string;
    email: string;
    relationship: ClaimRelationship;
    jobTitle: string;
    phone: string;
    explanation: string;
  };
  emailMatchesWebsite: boolean;
  otherClaimants: string[];
  reason?: string;
  decisionEmail?: PublishedEmailInfo;
}

export interface PantryClaimant {
  claimId: string;
  name: string;
  email: string;
  approvedAt?: string;
}

const siteHost = (url: string): string => {
  try {
    const { hostname } = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`);
    return hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};

export function emailMatchesWebsite(email: string, website: string | undefined): boolean {
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  const host = siteHost((website ?? '').trim());
  if (!domain.includes('.') || !host.includes('.')) return false;
  return host === domain || host.endsWith(`.${domain}`) || domain.endsWith(`.${host}`);
}
