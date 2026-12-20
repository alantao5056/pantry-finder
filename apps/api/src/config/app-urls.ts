import { APP_URLS } from '@pantry-finder/shared';

export const { web: WEB_URL, admin: ADMIN_URL } =
  process.env.NODE_ENV === 'production' ? APP_URLS.production : APP_URLS.development;
