import type { PantryUpdateDraft, ScheduleDraft } from '@pantry-finder/shared'

export interface ScheduleRow {
  weekDay: string
  start: string
  end: string
  notes: string
  everyOtherWeek: boolean
  /** The row as loaded, if it came without a day or times; it may stay that way. */
  incompleteAsLoaded?: string
}

export interface ServiceRow {
  name: string
  category: string
  program: string
  foods: string[]
  notes: string
  schedules: ScheduleRow[]
  sourceIndex?: number
}

export interface PantryDetailsForm {
  name: string
  street: string
  address2: string
  city: string
  state: string
  zipCode: string
  about: string
  notes: string
  phone: string
  website: string
  contactName: string
  publicEmail?: string
}

const rowKey = (r: ScheduleRow) => JSON.stringify([r.weekDay, r.start, r.end, r.notes, r.everyOtherWeek])

export const isScheduleRowValid = (r: ScheduleRow) =>
  !!(r.weekDay && r.start && r.end) || (r.incompleteAsLoaded !== undefined && r.incompleteAsLoaded === rowKey(r))

const toScheduleRow = (s: ScheduleDraft): ScheduleRow => {
  const row: ScheduleRow = {
    weekDay: s.weekDay ?? '',
    start: s.startTime ?? '',
    end: s.endTime ?? '',
    notes: s.notes ?? '',
    everyOtherWeek: s.everyOtherWeekIndicator === true,
  }
  return row.weekDay && row.start && row.end ? row : { ...row, incompleteAsLoaded: rowKey(row) }
}

const toScheduleDraft = (r: ScheduleRow): ScheduleDraft => ({
  weekDay: r.weekDay,
  startTime: r.start,
  endTime: r.end,
  notes: r.notes,
  everyOtherWeekIndicator: r.everyOtherWeek,
})

export interface PantryForm {
  details: PantryDetailsForm
  schedules: ScheduleRow[]
  services: ServiceRow[]
}

export const draftToForm = (d: PantryUpdateDraft): PantryForm => ({
  details: {
    name: d.name ?? '',
    street: d.address1 ?? '',
    address2: d.address2 ?? '',
    city: d.city ?? '',
    state: d.state ?? '',
    zipCode: d.zipCode ?? '',
    about: d.aboutUs ?? '',
    notes: d.notes ?? '',
    phone: d.phone ?? '',
    website: d.website ?? '',
    contactName: d.contactName ?? '',
    publicEmail: d.email ?? '',
  },
  schedules: d.schedules.map(toScheduleRow),
  services: d.services.map((s) => ({
    name: s.name ?? '',
    category: s.categoryDescription ?? '',
    program: s.foodProgramTypeDescription ?? '',
    foods: [...s.foodOfferings],
    notes: s.notes ?? '',
    schedules: s.schedules.map(toScheduleRow),
    sourceIndex: s.sourceIndex,
  })),
})

export const formToDraft = ({ details: d, schedules, services }: PantryForm): PantryUpdateDraft => ({
  name: d.name,
  address1: d.street,
  address2: d.address2,
  city: d.city,
  state: d.state,
  zipCode: d.zipCode,
  phone: d.phone,
  email: d.publicEmail,
  website: d.website,
  aboutUs: d.about,
  contactName: d.contactName,
  notes: d.notes,
  schedules: schedules.map(toScheduleDraft),
  services: services.map((s) => ({
    name: s.name,
    categoryDescription: s.category,
    foodProgramTypeDescription: s.program,
    foodOfferings: s.foods,
    notes: s.notes,
    schedules: s.schedules.map(toScheduleDraft),
    sourceIndex: s.sourceIndex,
  })),
})
