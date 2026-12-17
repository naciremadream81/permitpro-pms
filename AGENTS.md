# AGENTS.md

## Cursor Cloud specific instructions

### Project overview

PermitPro PMS — a Next.js 16 full-stack permit management system with Prisma ORM (PostgreSQL), NextAuth v5 authentication, and TailwindCSS. Production runs on Firebase App Hosting with Supabase Postgres and Cloud Storage uploads (see `DEPLOY.md`). See `README.md` for the feature list, API routes, and project structure.

### Gotchas

- **A PostgreSQL server is required.** Locally: `docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=permitpro postgres:16`, then `export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/permitpro"`.
- **`tsx` does not auto-load `.env`** files. Export `DATABASE_URL` before running seed or other scripts via `tsx`.
- **`npm run db:seed` wipes demo tables** (users, customers, contractors, packages). Never run it against production; use `npm run db:seed:counties` (additive) and `npm run db:create-admin` there.
- **The 67 Florida county checklists** (`lib/counties-seed-data.ts`) are loaded by `lib/seed-counties.ts` on every deploy. Keep that seed additive and idempotent.
- **Searches must pass `mode: 'insensitive'`**: Postgres `contains` is case-sensitive, unlike SQLite.
- `npm test` skips the Postgres integration test unless `PG_INTEGRATION=1` and `DATABASE_URL` points at a migrated database (CI sets both).
- The `setup-db.sh` script is interactive (has `read -p` prompts) and cannot be used non-interactively.

### Running the dev server

```bash
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/permitpro"
npx prisma migrate deploy
npm run db:seed
npm run dev
```

The app runs on port 3000. It redirects to `/login` when unauthenticated.

**Demo credentials** (created by seed): `admin@permitco.com` / `admin123`, `user@permitco.com` / `user123`.

### Standard commands

See `package.json` `scripts` section for all commands. Key ones:

- `npm run lint` — ESLint
- `npm run build` — production build
- `npm test` — unit/invariant tests
- `npm run db:seed` — demo data + county checklists (requires `DATABASE_URL` exported)
- `npx prisma migrate dev --name <change>` — create a migration after schema changes
- `npx prisma generate` — regenerate Prisma client after schema changes
