# Pantry Finder

Pantry Finder is a community-driven platform designed to bridge the gap between food pantries and people in need. It provides a seamless way to search for local food resources and access up-to-date information about food availability and schedules.

## Project Overview

This project is managed as an npm workspaces **monorepo**:

- **Website**: The public site, built with **Nuxt 4**, **Tailwind CSS**, and **Nuxt UI**.
- **Admin**: An internal site for reviewing submissions, managing pantry data, and running the crawler.
- **REST API**: An **Express 5** + **TypeScript** backend on **Firebase Firestore**.
- **Tools**: Scripts for crawling pantry websites, managing Firestore data, and generating the sitemap.

## Key Features

- **Nearby Search**: Find free food pantries near an address, ZIP code, or city, in a list or on a map.
- **Filters**: Narrow results by criteria such as food type.
- **Browse by City**: Explore pantries by state and city.
- **Detailed Pantry Profiles**: Access critical data including:
  - Weekly operating schedules and distribution time slots.
  - Available services and food types.
  - Contact information.
- **Saved Pantries**: Signed-in users can save pantries for later.
- **Community Interaction**: Users can send thanks to pantries and submit new ones for review.
- **Responsive Design**: Optimized for both mobile and desktop users.

## Tech Stack

### Frontend
- **Framework**: [Nuxt 4](https://nuxt.com/)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/)
- **UI Components**: [Nuxt UI](https://ui.nuxt.com/)
- **Maps**: [Leaflet](https://leafletjs.com/)

### Backend
- **Runtime**: [Node.js](https://nodejs.org/)
- **Framework**: [Express 5](https://expressjs.com/)
- **Database**: [Firebase Firestore](https://firebase.google.com/docs/firestore)
- **Cache**: [Redis](https://redis.io/), with an in-memory fallback for development
- **Authentication**: JWT session cookies, with email/password, Google, and Microsoft sign-in
- **Email**: [Resend](https://resend.com/)

## Getting Started

Requires Node.js 22+ and npm 11+.

1. Install dependencies and build the shared package:

   ```bash
   npm install
   npm run build:shared
   ```

2. Create `apps/api/.env`:

   ```bash
   JWT_SECRET=<any-secret>
   FIREBASE_SERVICE_ACCOUNT_PATH=<path-to-service-account.json>
   GOOGLE_CLIENT_ID=<google-client-id>
   MICROSOFT_CLIENT_ID=<microsoft-client-id>
   GEOCODIO_API_KEY=<geocodio-api-key>
   ```

   `FIREBASE_SERVICE_ACCOUNT_JSON` (base64-encoded) can be used instead of the path. The API starts without `GEOCODIO_API_KEY`, but pantry search needs it.

3. Start all apps:

   ```bash
   npm run dev
   ```

| App | URL | Run on its own |
| --- | --- | --- |
| Website | http://localhost:3000 | `npm run dev:web` |
| Admin | http://localhost:3002 | `npm run dev:admin` |
| API | http://localhost:8080 | `npm run dev:api` |

Run `npm run build` to build all workspaces.

## Repository Structure

```text
/apps
  ├── web/          # Public website (Nuxt)
  ├── admin/        # Admin site (Nuxt SPA)
  └── api/          # REST API (Express)
/packages
  └── shared/       # Shared TypeScript types and utilities
/tools
  ├── crawler/      # Pantry website crawler
  ├── firestore/    # Firestore import, backup, and maintenance scripts
  └── sitemap/      # Sitemap and city browse index generator
/infra              # Firestore indexes and Redis configuration
/docs               # Design documents
```

See the README in each `tools/` folder and in `infra/redis/` for usage.

## Deployment

Pushing to `main` builds and deploys the apps through GitHub Actions (`.github/workflows/deploy.yml`).
