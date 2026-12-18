// npm "prebuild" hook: runs before every `npm run build`.
//
// On Firebase App Hosting it applies pending migrations and loads the 67
// Florida county checklists (additive, idempotent) before `next build`, so a
// failed migration fails the rollout and new code never serves against an old
// schema. Everywhere else (local, CI) it does nothing.
//
// This lives here rather than in apphosting.yaml `scripts.buildCommand`: a
// custom buildCommand makes App Hosting skip its Next.js adapter and run
// `npm ci` against a rewritten package.json without `overrides`, which fails
// with "Missing: <pkg> from lock file".

import { execSync } from 'node:child_process';

if (!process.env.FIREBASE_APP_HOSTING) {
  process.exit(0);
}

for (const cmd of ['npx prisma migrate deploy', 'npx tsx scripts/seed-counties.ts']) {
  console.log(`[apphosting-prebuild] ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
}
