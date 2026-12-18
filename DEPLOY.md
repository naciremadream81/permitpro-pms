# Deployment Guide: PermitPro PMS

Permit processing and document management for permit coordination companies. This is a **single Next.js 16 application** (not a monorepo) with Prisma ORM, NextAuth v5, and TailwindCSS.

**Database:** PostgreSQL everywhere (local, Docker, Supabase in production).
**Uploads:** Google Cloud Storage when a bucket is configured (always on Firebase App Hosting), local disk otherwise.
**Florida county checklists:** all 67 counties are loaded automatically on every deploy by an additive, idempotent seed (`npm run db:seed:counties`). It only adds what is missing and never changes or removes existing jurisdictions or requirements.

---

## 1. Quick Local Development

### Prerequisites

- Node.js 24 LTS (matches CI/Docker)
- PostgreSQL 16, e.g. `docker run -d --name permitpro-pg -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=permitpro postgres:16`

### Setup

```bash
npm install                       # also runs `prisma generate`
cp .env.example .env
# Edit .env: DATABASE_URL="postgresql://postgres:postgres@localhost:5432/permitpro"
#            AUTH_SECRET=$(openssl rand -base64 32)

npx prisma migrate deploy         # create the schema
npm run db:seed                   # demo data + the 67 county checklists (wipes demo tables)
npm run dev
```

The app runs at **http://localhost:3000** and redirects to `/login` when unauthenticated.

**Demo credentials** (after `npm run db:seed`, local only):

| Role     | Email                 | Password    |
|----------|-----------------------|-------------|
| Admin    | admin@permitco.com    | admin123    |
| User     | user@permitco.com     | user123     |
| Reviewer | reviewer@permitco.com | reviewer123 |

> Never run `npm run db:seed` against production: it deletes users, customers, contractors and packages. Use `npm run db:seed:counties` and `npm run db:create-admin` there.

---

## 2. Firebase App Hosting (production)

Firebase App Hosting runs the app on Cloud Run. Its disk is wiped on every restart, so the database is **Supabase Postgres** and uploads go to **Cloud Storage**. `apphosting.yaml` holds the configuration.

### 2.1 Supabase

PermitPro uses the Supabase project `qhzptrwbsyrqxfhabeit` (us-east-1). Its tables live in their own **`permitpro`** schema, not `public`. Supabase's Data API exposes `public` to anyone holding the project's anon key, and `permitpro` is not exposed: the `anon`, `authenticated` and `service_role` roles have no access to it. The schema and its Prisma migration record are already in place, so the first deploy has no migrations to run.

1. Supabase dashboard → the project → **Connect**. Copy two connection strings, with the database password filled in (URL-encode special characters; reset the password under **Database settings** if you don't have it):
   - **Transaction pooler**, port `6543` → used by the app at runtime.
   - **Session pooler**, port `5432` → used for migrations.
2. Append **`?schema=permitpro`** to both (or `&schema=permitpro` if the URL already has a `?`). Without it the app would look for its tables in `public`.

Example shape (the host is shown in the Connect dialog):

```
postgresql://postgres.qhzptrwbsyrqxfhabeit:<password>@<pooler-host>:6543/postgres?schema=permitpro
```

To use a different Supabase project, create it, then run `npx prisma migrate deploy` once with `DIRECT_URL` set to its session pooler URL plus `?schema=permitpro`; the first build would also do this.

### 2.2 Firebase project

1. The project must be on the **Blaze** plan (App Hosting needs it).
2. **Build → Storage → Get started** to create the default bucket (`<project-id>.firebasestorage.app`). The app finds it from `FIREBASE_CONFIG` automatically; set `GCS_BUCKET` in `apphosting.yaml` only to use a different bucket.
3. Create the backend and connect this GitHub repository (root directory `/`, live branch `main`):

```bash
firebase apphosting:backends:create --project <project-id>
```

### 2.3 Secrets

Each command prompts for the value and grants the backend access:

```bash
firebase apphosting:secrets:set permitpro-database-url   # transaction pooler URL (6543) + ?schema=permitpro
```

```bash
firebase apphosting:secrets:set permitpro-direct-url     # session pooler URL (5432) + ?schema=permitpro
```

```bash
firebase apphosting:secrets:set permitpro-auth-secret    # output of: openssl rand -base64 32
```

```bash
firebase apphosting:secrets:set permitpro-cron-secret    # output of: openssl rand -base64 32
```

### 2.4 Storage access

Let the App Hosting service account read and write uploads:

```bash
gcloud storage buckets add-iam-policy-binding gs://<project-id>.firebasestorage.app \
  --member=serviceAccount:firebase-app-hosting-compute@<project-id>.iam.gserviceaccount.com \
  --role=roles/storage.objectAdmin
```

### 2.5 Deploy

Do not set `scripts.buildCommand` in `apphosting.yaml`: App Hosting then skips its Next.js adapter and its `npm ci` ignores `package.json` `overrides` ("Missing: … from lock file").

Push to `main` (or start a rollout in the console). App Hosting runs `npm run build`, whose `prebuild` hook (`scripts/apphosting-prebuild.mjs`) does steps 1–2 only when `FIREBASE_APP_HOSTING` is set:

1. `prisma migrate deploy`: applies pending migrations. A failure stops the rollout and the old version keeps serving.
2. `scripts/seed-counties.ts`: loads the 67 Florida county checklists (additive, idempotent).
3. `next build`.

### 2.6 First admin user

Production starts with no users. Create the first admin from your machine with the session pooler URL:

```bash
ADMIN_EMAIL='you@yourcompany.com' ADMIN_NAME='Your Name' ADMIN_PASSWORD='a-long-password' DATABASE_URL='<session pooler URL>?schema=permitpro' npm run db:create-admin
```

Sign in, then add the rest of the team under **Settings → Users**.

### 2.7 Checks and scheduled jobs

- `GET /api/health` returns `200 {"data":{"status":"ok",...}}` when the database is reachable, `503` otherwise.
- Schedule `POST /api/cron/snapshot` with Cloud Scheduler, sending `Authorization: Bearer <CRON_SECRET>`.

---

## 3. Docker Deployment (self-hosted)

The repo includes a multi-stage `Dockerfile` and `docker-compose.yml` with a Postgres service, Traefik reverse proxy and optional Cloudflare Tunnel.

### Quick start

```bash
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD, AUTH_SECRET (or NEXTAUTH_SECRET) and the
# DATABASE_URL password to match POSTGRES_PASSWORD.
docker compose up -d --build
```

On every container start, `docker-entrypoint.sh` applies migrations, then loads the county checklists. Then create the first admin:

```bash
docker compose exec -e ADMIN_EMAIL='you@yourcompany.com' -e ADMIN_NAME='Your Name' -e ADMIN_PASSWORD='a-long-password' permitpro-pms node node_modules/tsx/dist/cli.mjs scripts/create-admin.ts
```

### Volumes

| Host path         | Container path             | Purpose                         |
|-------------------|----------------------------|---------------------------------|
| `./data/postgres` | `/var/lib/postgresql/data` | Postgres data                   |
| `./storage`       | `/app/storage`             | Uploaded documents (no `GCS_BUCKET`) |
| `./prisma`        | `/app/prisma`              | Schema (read-only)              |

### Optional services (docker-compose profiles)

```bash
# Guacamole remote desktop stack
docker compose --profile guacamole up -d

# n8n workflow automation and cloudflared tunnel are included by default
```

See **[DOCKER.md](./DOCKER.md)** for Traefik labels, health checks, and troubleshooting.

---

## 4. Cloudflare Tunnel

For exposing a self-hosted instance without opening firewall ports, see **[cloudflare-tunnel-setup.md](./cloudflare-tunnel-setup.md)**.

---

## 5. Environment variables

| Variable          | Description |
|-------------------|-------------|
| `DATABASE_URL`    | PostgreSQL URL used at runtime (Supabase: transaction pooler, port 6543). `?schema=<name>` selects the schema (Supabase: `permitpro`; default `public`) |
| `DIRECT_URL`      | PostgreSQL URL for migrations (Supabase: session pooler, port 5432). Defaults to `DATABASE_URL` |
| `AUTH_SECRET`     | Session signing secret (`openssl rand -base64 32`). `NEXTAUTH_SECRET` also works |
| `GCS_BUCKET`      | Cloud Storage bucket for uploads. On App Hosting it defaults to the project's Firebase bucket |
| `STORAGE_ROOT`    | Local upload directory when no bucket is set (default `./storage`) |
| `CRON_SECRET`     | Bearer token for `/api/cron/*` |
| `APP_VERSION`     | Reported by `/api/health` |

---

## 6. Standard Scripts

| Script              | Description                        |
|---------------------|------------------------------------|
| `npm run dev`       | Development server                 |
| `npm run build`     | Production build                   |
| `npm start`         | Start production server            |
| `npm run lint`      | ESLint                             |
| `npm run typecheck` | TypeScript check                   |
| `npm test`          | Run invariant/unit tests           |
| `npm run db:seed`   | Demo data + county checklists (local only; wipes demo tables) |
| `npm run db:seed:counties` | Load the 67 Florida county checklists (additive, production-safe) |
| `npm run db:create-admin` | Create the first admin user (production) |
| `npm run db:migrate`| Run Prisma migrations (dev)        |
| `npm run db:generate` | Regenerate Prisma client         |
| `npm run db:studio` | Open Prisma Studio                 |

---

## 7. REST API Endpoints

All endpoints below require authentication unless noted.

### Authentication

- `POST /api/auth/signin` — Sign in
- `POST /api/auth/signout` — Sign out
- `GET /api/auth/session` — Current session

### Permits

- `GET /api/permits` — List permits (search, filter, pagination)
- `POST /api/permits` — Create permit
- `GET /api/permits/[id]` — Get permit details
- `PATCH /api/permits/[id]` — Update permit
- `DELETE /api/permits/[id]` — Delete permit
- `POST /api/permits/[id]/submit` — Submit to county
- `PATCH /api/permits/[id]/status` — Update permit status
- `GET /api/permits/[id]/readiness` — Readiness checklist status
- `GET /api/permits/[id]/checklist` — Permit checklist items
- `PATCH /api/permits/[id]/checklist/[itemId]` — Update checklist item
- `POST /api/permits/[id]/documents` — Upload document
- `GET /api/permits/[id]/documents/download-all` — Download all documents as ZIP
- `POST /api/permits/bulk` — Bulk permit operations

### Documents

- `GET /api/documents/[id]` — Get document metadata
- `GET /api/documents/[id]/download` — Download document
- `GET /api/documents/[id]/preview` — Preview document
- `PATCH /api/documents/[id]/verify` — Verify document
- `DELETE /api/documents/[id]` — Delete document

### Customers & Contractors

- `GET|POST /api/customers` — List / create customers
- `GET|PATCH|DELETE /api/customers/[id]` — Customer CRUD
- `GET|POST /api/contractors` — List / create contractors
- `GET|PATCH|DELETE /api/contractors/[id]` — Contractor CRUD
- `GET|POST /api/contractors/[id]/documents` — Contractor documents

### Tasks

- `GET|PATCH|DELETE /api/tasks/[id]` — Task CRUD
- `GET|POST /api/permits/[id]/tasks` — Permit tasks

### Jurisdictions & Requirements

- `GET|POST /api/jurisdictions` — List / create jurisdictions
- `GET|PATCH|DELETE /api/jurisdictions/[id]` — Jurisdiction CRUD
- `GET|POST /api/jurisdictions/[id]/requirements` — Jurisdiction requirements
- `GET|PATCH|DELETE /api/requirements/[id]` — Requirement CRUD

### Reports

- `GET /api/reports/pipeline` — Pipeline report
- `GET /api/reports/stalled` — Stalled permits report
- `GET /api/reports/contractor-compliance` — Contractor compliance
- `GET /api/reports/review-performance` — Review performance
- `GET|POST /api/reports/saved` — Saved reports
- `GET|PATCH|DELETE /api/reports/saved/[id]` — Saved report CRUD

### Review Queue

- `GET /api/review-queue` — Review queue
- `POST /api/review-assignments/[id]/comments` — Add review comment
- `PATCH|DELETE /api/review-comments/[id]` — Review comment CRUD

### Admin

- `GET|POST /api/admin/permit-types` — Permit type management
- `GET|PATCH|DELETE /api/admin/permit-types/[id]` — Permit type CRUD
- `POST /api/admin/counties/seed` — Seed county data

### Cron (requires `CRON_SECRET` header)

- `POST /api/cron/snapshot` — Scheduled snapshot job

---

## What This Project Is Not

This repository does **not** include:

- A Turbo/npm workspaces monorepo (`apps/*`, `packages/*`)
- An Electron desktop app
- An Expo/React Native mobile app

Those were aspirational in earlier drafts. The production path is the Next.js web app deployed via Docker or Node directly.

For full feature documentation, see **[README.md](./README.md)**.
