export const APP_URLS = {
  production: {
    web: 'https://pantryfinder.org',
    admin: 'https://admin.pantryfinder.org',
    api: 'https://api.pantryfinder.org',
  },
  development: {
    web: 'http://localhost:3000',
    admin: 'http://localhost:3002',
    api: 'http://localhost:8080',
  },
} as const;
