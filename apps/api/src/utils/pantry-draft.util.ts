import type { PantryDraft } from '@pantry-finder/shared';
import { PantryDocument, ServiceSchema } from '../models/pantry.schema';

export function toServiceDraft(s: ServiceSchema): PantryDraft['services'][number] {
  return {
    name: s.name,
    categoryDescription: s.categoryDescription,
    foodProgramTypeDescription: s.foodProgramTypeDescription,
    foodOfferings: s.foodOfferings ?? [],
    notes: s.notes,
    schedules: s.schedules ?? [],
  };
}

export function toPantryDraft(p: Omit<PantryDocument, 'id'>): PantryDraft {
  return {
    name: p.name,
    address1: p.address1,
    address2: p.address2,
    city: p.city,
    state: p.state,
    zipCode: p.zipCode,
    phone: p.phone,
    email: p.email,
    website: p.website,
    aboutUs: p.aboutUs,
    contactName: p.contactName,
    notes: p.notes,
    schedules: p.schedules ?? [],
    services: (p.services ?? []).map(toServiceDraft),
  };
}
