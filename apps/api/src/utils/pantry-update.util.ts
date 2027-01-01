import {
  TEXT_TARGETS,
  WEEKDAYS,
  emptyEditValue,
  isValidStateSlug,
  normalizeEditValue,
  normalizeSchedules,
  pruneUndefined,
  sameEditValue,
  stableStringify,
  type AddressFields,
  type EditTarget,
  type EditValue,
  type PantryUpdateDraft,
  type ScheduleDraft,
  type ServiceChange,
  type ServiceField,
  type ServiceUpdateDraft,
  type TextTarget,
} from '@pantry-finder/shared';
import { PantryDocument, ServiceSchema } from '../models/pantry.schema';
import { PantryUpdateDocument, StoredUpdateChange } from '../models/pantry-update.schema';
import { addressFieldsOf } from './location.util';
import { toPantryDraft, toServiceDraft } from './pantry-draft.util';
import { MAX_ABOUT, MAX_ARRAY, MAX_STR } from './validation.util';

type StoredPantry = Omit<PantryDocument, 'id'>;

const ADDRESS_FIELDS = ['address1', 'address2', 'city', 'state', 'zipCode'] as const;
const SERVICE_FIELDS: ServiceField[] = [
  'name', 'categoryDescription', 'foodProgramTypeDescription', 'foodOfferings', 'notes', 'schedules',
];
const MAX_TEXT: Record<'name' | TextTarget, number> = {
  name: MAX_STR, phone: 40, email: 200, website: 300, aboutUs: MAX_ABOUT, contactName: 200, notes: MAX_ABOUT,
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_RE = /^(1[0-2]|[1-9]):[0-5]\d (AM|PM)$/;

// Limits apply only to changed values, so long imported ones survive.

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const optional = (v: unknown): string | undefined => text(v) || undefined;
const record = (v: unknown): Record<string, unknown> =>
  (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function parseSchedules(raw: unknown): ScheduleDraft[] {
  return list(raw).map((v) => {
    const r = record(v);
    return {
      weekDay: text(r.weekDay),
      startTime: text(r.startTime),
      endTime: text(r.endTime),
      notes: optional(r.notes),
      everyOtherWeekIndicator: r.everyOtherWeekIndicator === true,
    };
  });
}

export function parseUpdateDraft(raw: unknown): PantryUpdateDraft {
  const r = record(raw);
  return {
    name: text(r.name),
    address1: text(r.address1),
    address2: text(r.address2),
    city: text(r.city),
    state: text(r.state).toUpperCase(),
    zipCode: text(r.zipCode),
    phone: optional(r.phone),
    email: optional(r.email),
    website: optional(r.website),
    aboutUs: optional(r.aboutUs),
    contactName: optional(r.contactName),
    notes: optional(r.notes),
    schedules: parseSchedules(r.schedules),
    services: list(r.services).map((v) => {
      const s = record(v);
      return {
        name: text(s.name),
        categoryDescription: text(s.categoryDescription),
        foodProgramTypeDescription: optional(s.foodProgramTypeDescription),
        foodOfferings: list(s.foodOfferings).map(text).filter(Boolean),
        notes: optional(s.notes),
        schedules: parseSchedules(s.schedules),
        sourceIndex: Number.isInteger(s.sourceIndex) ? (s.sourceIndex as number) : undefined,
      };
    }),
  };
}


const serviceTarget = (field: ServiceField) => `services.0.${field}` as EditTarget;

export function sameAddress(a: AddressFields, b: AddressFields): boolean {
  return ADDRESS_FIELDS.every((f) => (a[f] ?? '').trim() === (b[f] ?? '').trim());
}

function isWebUrl(value: string): boolean {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.');
  } catch {
    return false;
  }
}

function validText(target: 'name' | TextTarget, value: string): boolean {
  if (value.length > MAX_TEXT[target]) return false;
  if (target === 'name') return value !== '';
  if (value === '') return true;
  if (target === 'email') return EMAIL_RE.test(value);
  return target !== 'website' || isWebUrl(value);
}

/** Rows already on the pantry pass as they are: imports hold some without a day or times. */
function validSchedules(live: ScheduleDraft[], next: ScheduleDraft[]): boolean {
  const known = new Set(normalizeSchedules(live).map(stableStringify));
  return (
    next.length <= Math.max(MAX_ARRAY, live.length) &&
    normalizeSchedules(next).every(
      (s) =>
        known.has(stableStringify(s)) ||
        ((WEEKDAYS as readonly string[]).includes(s.weekDay) &&
          TIME_RE.test(s.startTime) &&
          TIME_RE.test(s.endTime) &&
          (s.notes ?? '').length <= 200),
    )
  );
}

function validServiceField(field: ServiceField, value: EditValue, live: ServiceSchema | undefined): boolean {
  if (field === 'schedules') return validSchedules(live?.schedules ?? [], value as ScheduleDraft[]);
  if (field === 'foodOfferings') {
    return (value as string[]).length <= MAX_ARRAY && (value as string[]).every((f) => f.length <= 100);
  }
  if (field === 'notes') return (value as string).length <= MAX_STR;
  return (value as string).length <= 100 && (field !== 'name' || value !== '');
}

/** Keeps stored service data the form doesn't show. */
function mergeServices(
  live: ServiceSchema[],
  drafts: ServiceUpdateDraft[],
): { services: ServiceSchema[]; sources: (number | null)[]; valid: boolean } {
  const used = new Set<number>();
  const sources: (number | null)[] = [];
  let valid = drafts.length <= Math.max(MAX_ARRAY, live.length);
  const services = drafts.map((draft) => {
    const index = draft.sourceIndex;
    const source = index !== undefined && !used.has(index) ? live[index] : undefined;
    if (source) used.add(index!);
    sources.push(source ? index! : null);

    const merged: Record<string, unknown> = source
      ? { ...source }
      : { name: '', categoryDescription: '', foodProgramTypeDescription: '', foodOfferings: [], schedules: [] };
    for (const field of SERVICE_FIELDS) {
      const target = serviceTarget(field);
      const value = draft[field] ?? emptyEditValue(target);
      if (source && sameEditValue(target, source[field], value)) continue;
      const normalized = normalizeEditValue(target, value);
      if (!validServiceField(field, normalized, source)) valid = false;
      if (field === 'notes' && normalized === '') delete merged.notes;
      else merged[field] = normalized;
    }
    return merged as unknown as ServiceSchema;
  });
  return { services: pruneUndefined(services), sources, valid };
}

export function planPantryUpdate(
  live: StoredPantry,
  draft: PantryUpdateDraft,
): { changes: StoredUpdateChange[]; serviceSources?: (number | null)[]; invalid: string[] } {
  const changes: StoredUpdateChange[] = [];
  const invalid: string[] = [];

  for (const target of ['name', ...TEXT_TARGETS] as const) {
    const value = draft[target] ?? '';
    if (sameEditValue(target, live[target], value)) continue;
    const proposed = normalizeEditValue(target, value) as string;
    if (!validText(target, proposed)) invalid.push(target);
    changes.push({ target, base: live[target] ?? null, proposed });
  }

  if (!sameAddress(live, draft)) {
    const proposed = addressFieldsOf(draft);
    for (const f of ADDRESS_FIELDS) {
      const value = proposed[f] ?? '';
      const ok = f === 'address2' || (f === 'state' ? isValidStateSlug(value.toLowerCase()) : value !== '');
      if (!ok || value.length > (f === 'zipCode' ? 20 : MAX_STR)) invalid.push(f);
    }
    changes.push({ target: 'address', base: addressFieldsOf(live), proposed });
  }

  if (!sameEditValue('schedules', live.schedules, draft.schedules)) {
    if (!validSchedules(live.schedules ?? [], draft.schedules)) invalid.push('schedules');
    changes.push({
      target: 'schedules',
      base: live.schedules ?? [],
      proposed: normalizeSchedules(draft.schedules),
    });
  }

  const merged = mergeServices(live.services ?? [], draft.services);
  const baseServices = (live.services ?? []) as EditValue;
  const servicesChanged = !sameEditValue('services', baseServices, merged.services as EditValue);
  if (servicesChanged) {
    if (!merged.valid) invalid.push('services');
    changes.push({ target: 'services', base: baseServices, proposed: merged.services as EditValue });
  }
  return { changes, serviceSources: servicesChanged ? merged.sources : undefined, invalid };
}

export function hasConflict(live: StoredPantry, change: StoredUpdateChange): boolean {
  if (change.target === 'address') return !sameAddress(live, change.base as AddressFields);
  const current = live[change.target] as EditValue | undefined;
  return !sameEditValue(change.target, current, (change.base ?? undefined) as EditValue | undefined);
}

export function toUpdateDraft(live: StoredPantry): PantryUpdateDraft {
  const draft = toPantryDraft(live);
  return { ...draft, services: draft.services.map((s, sourceIndex) => ({ ...s, sourceIndex })) };
}

export function overlayUpdate(
  live: StoredPantry,
  update: Pick<PantryUpdateDocument, 'changes' | 'serviceSources'>,
): PantryUpdateDraft {
  const draft = toUpdateDraft(live);
  for (const { target, base, proposed } of update.changes) {
    if (target === 'address') {
      Object.assign(draft, proposed);
    } else if (target === 'services') {
      const baseServices = (base ?? []) as unknown as ServiceSchema[];
      draft.services = (proposed as unknown as ServiceSchema[]).map((s, i) => {
        // Only valid while the live service is still the one it was made from.
        const source = update.serviceSources?.[i] ?? undefined;
        const unchanged =
          source !== undefined && stableStringify(live.services?.[source]) === stableStringify(baseServices[source]);
        return { ...toServiceDraft(s), sourceIndex: unchanged ? source : undefined };
      });
    } else {
      Object.assign(draft, { [target]: proposed });
    }
  }
  return draft;
}

export function diffServices(
  base: ServiceSchema[],
  proposed: ServiceSchema[],
  sources: (number | null)[],
): ServiceChange[] {
  const fieldsOf = (a: ServiceSchema | undefined, b: ServiceSchema | undefined): ServiceChange['fields'] =>
    SERVICE_FIELDS.flatMap((field) => {
      const target = serviceTarget(field);
      const oldValue = (a?.[field] ?? emptyEditValue(target)) as EditValue;
      const newValue = (b?.[field] ?? emptyEditValue(target)) as EditValue;
      return sameEditValue(target, oldValue, newValue) ? [] : [{ field, oldValue, newValue }];
    });

  const result: ServiceChange[] = [];
  proposed.forEach((service, i) => {
    const source = sources[i] ?? null;
    const old = source === null ? undefined : base[source];
    const fields = fieldsOf(old, service);
    if (!old) result.push({ kind: 'added', name: service.name, fields });
    else if (fields.length) result.push({ kind: 'changed', name: old.name, fields });
  });
  base.forEach((service, i) => {
    if (!sources.includes(i)) result.push({ kind: 'removed', name: service.name, fields: fieldsOf(service, undefined) });
  });
  return result;
}
