# PermitPro PMS: Handover (updated 2026-12-17)

Start here in a new chat. Read this file, then `DEPLOY.md` §2.

## Where things stand

**Code: done and merged.** `main` got the Postgres move in `cc405b8`, from PR #121
("Move to Postgres and Cloud Storage for Firebase App Hosting"). CI was
green on it: lint/typecheck, unit tests with a Postgres service, and the
production build.

- **Database:** Postgres through Prisma 7 + `@prisma/adapter-pg`. SQLite is gone.
- **Uploads:** stored in Cloud Storage (`@google-cloud/storage`). The bucket
  comes from `GCS_BUCKET`, or else from `FIREBASE_CONFIG.storageBucket`. With
  neither set, files go to local disk under `STORAGE_ROOT` (dev and Docker).
- **Stack:** Next.js 16.5.1 and React 19.3.1, after a Dependabot bump merged
  into #121.
- **Hosting target:** Firebase App Hosting, configured in `apphosting.yaml`.
  Docker and Compose still work; Compose now includes a Postgres 16 service.

**Database: provisioned, empty.** Supabase project `qhzptrwbsyrqxfhabeit`
(us-east-1, Postgres 17, free plan, org "Trillion2.0").
- All PermitPro tables are in a dedicated **`permitpro` schema**: 28
  tables, baseline migration `20261217000000_postgres_baseline` recorded in
  `permitpro._prisma_migrations`.
- The anon, authenticated and service_role roles have **no access** to that
  schema, so Supabase's public Data API can't reach it.
- The `public` schema holds unrelated empty tables (`contacts`, `project`,
  five `athena_*`). RLS is on for all 7, with no policies, which blocks API
  access. Leave them alone.
- The free plan **pauses after about 7 days idle**. Restore it in the
  Supabase dashboard before deploying.
- The county seed has **not** run on Supabase yet. The first App Hosting
  build runs it.

**Deployment: NOT done.** This needs the owner. Cloud sessions have no
Google login, and GitHub to Firebase needs a browser sign-in.

## Next steps (owner)

Replace `<project>` with the Firebase project ID.

1. In the Firebase console:
   - Upgrade the project to **Blaze**.
   - **Build → Storage → Get started**, which creates the default bucket.
2. **App Hosting → Create backend**:
   - Region `us-east1`; repo `naciremadream81/permitpro-pms`; root `/`;
     live branch `main`; automatic rollouts on; name `permitpro`.
   - The first rollout fails until the secrets exist. That's expected.
3. Create the secrets: `firebase login`, then
   `firebase apphosting:secrets:set <name> --project <project>` for each
   one below, granting the backend access when asked.
   - `permitpro-database-url`: Supabase **transaction pooler** URL
     (port 6543) + `?schema=permitpro`.
   - `permitpro-direct-url`: Supabase **session pooler** URL (port 5432)
     + `?schema=permitpro`.
   - `permitpro-auth-secret` and `permitpro-cron-secret`: each from
     `openssl rand -base64 32`.
4. Give the app write access to the bucket:
   `gcloud storage buckets add-iam-policy-binding gs://<bucket> --member=serviceAccount:firebase-app-hosting-compute@<project>.iam.gserviceaccount.com --role=roles/storage.objectAdmin`
5. Roll out with
   `firebase apphosting:rollouts:create permitpro --git-branch main`.
   - The build runs `npm run build`; its `prebuild` hook (App Hosting only)
     runs `prisma migrate deploy`,
     then the county seed (67 FL counties, ~3,149 requirements), then
     `next build`.
   - Check that `/api/health` returns 200.
6. Create the admin from a local clone:
   `DATABASE_URL="<session-pooler-url>?schema=permitpro" ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=<12+ chars> npm run db:create-admin`
7. Optional:
   - Cloud Scheduler jobs for `/api/cron/*` with `Authorization: Bearer <CRON_SECRET>`.
   - Business details (`NEXT_PUBLIC_BUSINESS_*`) in `apphosting.yaml`.
   - A custom domain.

A cloud session can run steps 3 to 6 only if the owner attaches a project
folder on their Mac through Remote Control (Downloads is not offered to
cloud sessions) and runs `firebase login` there first.

## Non-negotiables (owner's instructions)

- **Florida county permit checklists must be preserved.** The seed is in
  `lib/seed-counties.ts`: additive and idempotent, upserting by
  `countyCode`. Never replace it with anything destructive.
- Merge PRs only when the owner explicitly asks.
- No secrets in commits, env files or chat. Secrets go in Secret Manager.
- Never auto-apply destructive Supabase changes without consent.

## Gotchas learned

- **`?schema=permitpro`** must be on both URLs.
  - `lib/database-url.ts#splitDatabaseUrl` strips it for the pg driver and
    passes it to `PrismaPg({connectionString},{schema})`.
  - The adapter's schema option does **not** apply to raw SQL. Raw SQL must
    use `table('Name')` from `lib/prisma.ts`.
- **Customer/contractor delete** (`lib/safe-parent-delete.ts`) runs in a
  transaction with `SELECT … FOR UPDATE`. Without the lock, Postgres READ
  COMMITTED lets a concurrent permit insert get cascade-deleted.
- Postgres `contains` is case-sensitive. Searches use
  `mode: 'insensitive' as const`.
- `databaseUrl()` throws in production when `DATABASE_URL` is unset, except
  during `next build`. `migrationUrl()` prefers `DIRECT_URL`.
- Integration tests run only with `PG_INTEGRATION=1` and a reachable
  database. If they fail with Prisma request errors, check that Postgres is
  actually running before suspecting the code.
- **Local Postgres** for tests: `docker compose up postgres`, or any
  Postgres 16. Example:
  `PG_INTEGRATION=1 DATABASE_URL="postgresql://postgres@localhost:5432/test?schema=permitpro" npm test`.
  Run `npx prisma migrate deploy` first.

## Repo housekeeping

- Branch consolidation appears done: 46 archive tags exist, and only `main`,
  Claude branches and Dependabot branches remain on the remote.
- Merged since the previous update: #122 (CI guards + vendored guacamole
  build), #119 (react-hook-form), #123 (postcss), #126 (upload hygiene),
  #124 (Prisma 7.10.1; lockfile keeps `prisma`, `@prisma/client`,
  `@prisma/adapter-pg` and `@prisma/engines` all on 7.10.1) and #125
  (tailwind-merge 3.7.3). No Dependabot PRs are open as of 2026-12-17.
- Open: #128, which adds a Playwright end-to-end suite and a CI job. Not yet
  reviewed in this handover.
- Supabase project `qhzptrwbsyrqxfhabeit` was `ACTIVE_HEALTHY` on 2026-12-17.
- Not addressed:
  - Review findings on the `naciremadream81/trillion` repo (PRs #23 and #25).
  - Customer uploads under `storage/permits/` (9 files) and old SQLite
    files (`dev.db`, `prisma/dev.db`) are no longer tracked (PR #126, guarded
    by `lib/repo-hygiene.test.ts`), but they are **still in git history and
    in the archive tags**. Purging them needs `git filter-repo` plus a force
    push by the owner.
