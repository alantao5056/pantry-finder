import { APP_URLS } from '../../packages/shared/src/app-urls'

const urls = process.env.NODE_ENV === 'production' ? APP_URLS.production : APP_URLS.development

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: true,
  modules: ['@nuxt/ui'],
  css: ['~/assets/css/main.css', 'leaflet/dist/leaflet.css'],
  devtools: { enabled: true },
  runtimeConfig: {
    // Server-only: where SSR reaches the API directly on the same host
    // (e.g. http://127.0.0.1:8080). Empty = use public.apiBase.
    apiBaseInternal: process.env.NUXT_API_BASE_INTERNAL || '',
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE || urls.api,
      photonBase: process.env.NUXT_PUBLIC_PHOTON_BASE || '',
      geonamesUser: process.env.NUXT_PUBLIC_GEONAMES_USER || '',
      googleClientId: process.env.NUXT_PUBLIC_GOOGLE_CLIENT_ID || '',
      microsoftClientId: process.env.NUXT_PUBLIC_MICROSOFT_CLIENT_ID || '',
      gaMeasurementId: process.env.NUXT_PUBLIC_GA_MEASUREMENT_ID || '',
      // Canonical origin for structured data: always the public domain, even in dev.
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || APP_URLS.production.web,
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      link: [
        { rel: 'icon', type: 'image/png', href: '/favicon.png' },
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,400..700;1,14..32,400..700&display=swap',
        },
      ],
      script: [
        { src: 'https://accounts.google.com/gsi/client', async: true, defer: true },
      ],
    },
  },
})
