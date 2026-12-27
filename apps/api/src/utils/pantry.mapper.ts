import { Pantry, Schedule, Service } from '@pantry-finder/shared';
import { PantryDocument, ScheduleSchema, ServiceSchema } from '../models/pantry.schema';
import { kilometersToMiles } from '../utils/distance.util';
import { pantryTimeZone } from './timezone.util';

export function mapPantryDocumentToDto(
  doc: PantryDocument,
  id: string,
  distanceKm?: number
): Pantry {
  const addressParts = [
    doc.address1,
    doc.address2,
    doc.city,
    doc.state,
    doc.zipCode,
  ].filter(Boolean);

  const address = addressParts.join(', ');

  return {
    id: id,
    name: doc.name || '',
    address: address,
    city: doc.city || undefined,
    state: doc.state || undefined,
    latitude: doc.coordinates.latitude,
    longitude: doc.coordinates.longitude,
    timeZone: pantryTimeZone(doc.state, doc.coordinates.latitude, doc.coordinates.longitude),
    distance: distanceKm !== undefined ? Math.round(kilometersToMiles(distanceKm) * 100) / 100 : undefined,
    phone: doc.phone || undefined,
    email: doc.email || undefined,
    contactName: doc.contactName || undefined,
    website: doc.website || undefined,
    about: doc.aboutUs || undefined,
    notes: doc.notes || undefined,
    heartCount: doc.heartCount || 0,
    communitySubmitted: doc.source === 'user_submission' || undefined,
    schedules: (doc.schedules || []).map(mapScheduleToDto),
    services: (doc.services || []).map(mapServiceToDto),
  };
}

function mapScheduleToDto(schedule: ScheduleSchema): Schedule {
  return {
    weekDay: schedule.weekDay || '',
    start: schedule.startTime || '',
    end: schedule.endTime || '',
    isEveryOtherWeek: schedule.everyOtherWeekIndicator ? 'true' : 'false',
    notes: schedule.notes || undefined,
    message: schedule.contactForHoursMessage || undefined,
  };
}

function mapServiceToDto(service: ServiceSchema): Service {
  return {
    name: service.name || '',
    category: service.categoryDescription || '',
    program: service.foodProgramTypeDescription || undefined,
    notes: service.notes || undefined,
    food: service.foodOfferings || [],
    schedules: (service.schedules || []).map(mapScheduleToDto),
  };
}
