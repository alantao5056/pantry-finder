export const DEFAULT_RADIUS = 5;
export const MAX_RADIUS = 50; // miles

export const CITY_PAGE_SIZE = 24;
export const MAX_CITIES_LIMIT = 50;

export const ANON_SEARCH_LIMIT = 24;
export const ANON_SEARCH_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours
export const USER_SEARCH_LIMIT = 24;
export const USER_SEARCH_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// Browse endpoints (/states/*, /pantries/:id). Generous for people and search
// engines; the point is to slow a single client walking every city page. A
// city page costs 2 requests (pantries + "more cities"), a detail page 1.
export const BROWSE_BURST_LIMIT = 60;
export const BROWSE_BURST_WINDOW_MS = 60 * 1000; // 1 minute
export const BROWSE_HOURLY_LIMIT = 600;
export const BROWSE_HOURLY_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// How long the API caches the Firestore appConfig docs (runtime switches).
export const APP_CONFIG_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const APP_CONFIG_READ_TIMEOUT_MS = 3000; // 3 seconds

// Pantry submissions ("Add a Pantry"). Public + unauthenticated, so throttle
// per IP (or per user when logged in) to curb spam into the moderation queue.
export const SUBMISSION_LIMIT = 10;
export const SUBMISSION_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

// Contact Us messages, per signed-in user.
export const CONTACT_LIMIT = 5;
export const CONTACT_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

// Pantry claims, per signed-in user.
export const CLAIM_LIMIT = 10;
export const CLAIM_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

// Updates to claimed pantries (edits of a pending one included), per signed-in user.
export const PANTRY_UPDATE_LIMIT = 30;
export const PANTRY_UPDATE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

// Email verification.
export const VERIFY_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const VERIFY_RESEND_COOLDOWN_MS = 60 * 1000; // 1 minute
export const VERIFY_MAX_ATTEMPTS = 5;
// Per-IP limits.
export const VERIFY_SEND_LIMIT = 10;
export const VERIFY_SEND_WINDOW_MS = 60 * 60 * 1000; // 1 hour
export const VERIFY_CHECK_LIMIT = 30;
export const VERIFY_CHECK_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// Password reset links.
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
export const RESET_RESEND_COOLDOWN_MS = 60 * 1000; // 1 minute

// Password changes, per user.
export const PASSWORD_CHANGE_LIMIT = 10;
export const PASSWORD_CHANGE_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// Day boundary for DAILY_HEART_LIMIT (@pantry-finder/shared).
export const HEART_DAY_TIMEZONE = 'America/New_York';

export const MAX_SAVED_PANTRIES = 200;
