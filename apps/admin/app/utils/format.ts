import type { ClaimStatus, EditTarget, LlmCompareStatus, PantryUpdateStatus, ReviewItemStatus, ReviewItemType, ServiceTextField, SiteCheckStatus, SuspiciousReason, TextTarget } from '@pantry-finder/shared'
import { parseEditTarget } from '@pantry-finder/shared'

export const formatDateTime = (iso?: string): string =>
  iso ? new Date(iso).toLocaleString() : '—'

export const formatDate = (iso?: string): string =>
  iso ? new Date(iso).toLocaleDateString() : '—'

export const formatTime = (iso?: string): string =>
  iso ? new Date(iso).toLocaleTimeString() : '—'

/** "512 B", "3.4 KB", "101.2 MB". */
export const formatBytes = (bytes: number): string => {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`
}

/** Two largest units: "3d 4h", "2h 5m", "45s". */
export const formatDuration = (totalSeconds: number): string => {
  const s = Math.floor(totalSeconds)
  const parts = [
    [Math.floor(s / 86400), 'd'],
    [Math.floor((s % 86400) / 3600), 'h'],
    [Math.floor((s % 3600) / 60), 'm'],
    [s % 60, 's'],
  ] as const
  const first = parts.findIndex(([n]) => n > 0)
  if (first === -1) return '0s'
  return parts
    .slice(first, first + 2)
    .filter(([n]) => n > 0)
    .map(([n, unit]) => `${n}${unit}`)
    .join(' ')
}

export const REVIEW_TYPE_LABELS: Record<ReviewItemType, string> = {
  new_mapping: 'New mapping',
  broken_mapping: 'Broken mapping',
  new_pantry: 'New pantry',
  match_candidate: 'Match candidate',
  missing_pantry: 'Missing pantry',
  suspicious_value: 'Suspicious value',
}

export const REVIEW_STATUS_COLORS: Record<ReviewItemStatus, 'warning' | 'success' | 'neutral'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'neutral',
}

export const CLAIM_STATUS_COLORS: Record<ClaimStatus, 'warning' | 'success' | 'neutral'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'neutral',
  withdrawn: 'neutral',
  released: 'neutral',
  revoked: 'neutral',
}

export const UPDATE_STATUS_COLORS: Record<PantryUpdateStatus, 'warning' | 'success' | 'neutral'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'neutral',
  withdrawn: 'neutral',
  void: 'neutral',
}

export const ADDRESS_CHECK_LABELS: Record<SiteCheckStatus, string> = {
  match: 'Address match',
  mismatch: 'Address mismatch',
  not_found: 'No address on site',
}

export const PHONE_CHECK_LABELS: Record<SiteCheckStatus, string> = {
  match: 'Phone match',
  mismatch: 'Phone mismatch',
  not_found: 'No phone on site',
}

export const SITE_CHECK_COLORS: Record<SiteCheckStatus, 'success' | 'warning'> = {
  match: 'success',
  mismatch: 'warning',
  not_found: 'warning',
}

const TEXT_TARGET_LABELS: Record<TextTarget, string> = {
  phone: 'Phone',
  email: 'Email',
  aboutUs: 'About',
  notes: 'Notes',
  contactName: 'Contact name',
  website: 'Website',
}

const SERVICE_TEXT_LABELS: Record<ServiceTextField, string> = {
  name: 'Service name',
  categoryDescription: 'Category',
  foodProgramTypeDescription: 'Program type',
}

/** "Phone", "Hours (pantry)", "Hours — Food Bank" / "Notes — Food Bank" for `services.<i>.*`. */
export const targetLabel = (target: EditTarget, serviceNames: string[] = []): string => {
  const parsed = parseEditTarget(target)
  if (!parsed) return target
  if (parsed.kind === 'text') return TEXT_TARGET_LABELS[parsed.field]
  if (parsed.kind === 'name') return 'Name'
  if (parsed.kind === 'services') return 'Services'
  if (parsed.kind === 'schedules' && parsed.serviceIndex === null) return 'Hours (pantry)'
  const index = parsed.serviceIndex!
  const service = serviceNames[index] ?? `service #${index + 1}`
  const label =
    parsed.kind === 'schedules' ? 'Hours'
    : parsed.kind === 'serviceNotes' ? 'Notes'
    : parsed.kind === 'serviceOfferings' ? 'Food offerings'
    : SERVICE_TEXT_LABELS[parsed.field]
  return `${label} — ${service}`
}

/** The single-line text fields of a pantry form, in display order. */
export type PantryTextField = 'name' | 'address1' | 'address2' | 'city' | 'state' | 'zipCode' | 'phone' | 'email' | 'website' | 'contactName'
export const PANTRY_TEXT_FIELDS: { key: PantryTextField; label: string; required?: boolean }[] = [
  { key: 'name', label: 'Name', required: true },
  { key: 'address1', label: 'Street address', required: true },
  { key: 'address2', label: 'Address line 2' },
  { key: 'city', label: 'City', required: true },
  { key: 'state', label: 'State (2-letter)', required: true },
  { key: 'zipCode', label: 'ZIP code', required: true },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'website', label: 'Website' },
  { key: 'contactName', label: 'Contact name' },
]

export const SUSPICIOUS_REASON_LABELS: Record<SuspiciousReason, string> = {
  emptied_schedules: 'Hours would be emptied',
  closure_words: 'Closure wording on the page',
  uncertain: 'LLM unsure of its parse',
  needs_recheck: 'Mapping was reverted before',
  redirect: 'Website redirects elsewhere',
}

export type SubmittedFieldStatus = 'provided' | 'missing' | 'edited' | 'not_on_form'

export const deepClone = <T>(value: T): T => JSON.parse(JSON.stringify(value))

// USD per 1M tokens, used only for the LLM eval cost estimates. DeepSeek:
// off-peak, cache-miss input (api-docs.deepseek.com, 2026-09). Gemini: paid
// tier, output includes thinking tokens (ai.google.dev/gemini-api/docs/pricing,
// 2026-10; the 3.6–3.8 Flash prices double on 2027-01-01).
export const MODEL_PRICES: Record<string, { input: number; output: number }> = {
  'deepseek-flash': { input: 0.15, output: 0.6 },
  'deepseek-v4-pro': { input: 0.66, output: 1.98 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gemini-3.5-flash': { input: 1.5, output: 9 },
  'gemini-3.6-flash': { input: 0.75, output: 3.75 },
  'gemini-3.7-flash': { input: 0.75, output: 3.75 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3.1-pro-preview': { input: 2, output: 12 },
}

export const LLM_COMPARE_STATUS_COLORS: Record<LlmCompareStatus, 'warning' | 'info' | 'success' | 'error'> = {
  queued: 'warning',
  running: 'info',
  completed: 'success',
  failed: 'error',
}

/** Estimated USD cost, or null for a model without a known price. */
export const estimateCost = (model: string, inputTokens: number, outputTokens: number): number | null => {
  const price = MODEL_PRICES[model]
  return price ? (inputTokens * price.input + outputTokens * price.output) / 1_000_000 : null
}
