# Pantry Finder Website

The public Pantry Finder site, built with Nuxt 4 (SSR), Tailwind CSS, and Nuxt UI.

## Development

Complete the setup in the [root README](../../README.md#getting-started) first, then run from the repo root:

```bash
npm run dev:api   # API on http://localhost:8080
npm run dev:web   # website on http://localhost:3000
```

## Environment Variables

Set these in `apps/web/.env`. The site runs without them, but autocomplete, social sign-in, and analytics need their values.

| Variable | Purpose |
| --- | --- |
| `NUXT_PUBLIC_PHOTON_BASE` | Address autocomplete, e.g. `https://photon.komoot.io` |
| `NUXT_PUBLIC_GEONAMES_USER` | GeoNames username for nearby place suggestions (falls back to Overpass) |
| `NUXT_PUBLIC_GOOGLE_CLIENT_ID` | Google sign-in |
| `NUXT_PUBLIC_MICROSOFT_CLIENT_ID` | Microsoft sign-in |
| `NUXT_PUBLIC_GA_MEASUREMENT_ID` | Google Analytics |
| `NUXT_PUBLIC_API_BASE` | Overrides the default API URL |
| `NUXT_API_BASE_INTERNAL` | API URL used only by the server during SSR |
| `NUXT_PUBLIC_SITE_URL` | Overrides the site URL used in structured data |

## Structure

```text
app/
  ├── pages/        # Routes
  ├── components/   # UI components
  ├── composables/  # Auth, API access, saves, hearts, autocomplete
  ├── assets/css/   # Shared styles and color variables (main.css)
  ├── plugins/      # Loads the signed-in user
  ├── layouts/      # Page layout
  ├── data/         # Generated site stats
  └── utils/        # Helper functions
server/plugins/     # Request logging
public/             # Static files
```

## Build

Run from the repo root:

```bash
npm run build:shared
npm run build:web
npm run preview -w apps/web
```
