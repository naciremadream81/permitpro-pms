#!/bin/sh
set -e

echo "Starting PermitPro PMS..."

# Run database migrations — fail closed so the app never serves against a
# drifted schema (swallowed migrate failures cause write errors / data loss).
echo "Running database migrations..."
node node_modules/prisma/build/index.js migrate deploy

# Load the Florida county checklists. Additive and idempotent: existing
# jurisdictions and requirements are never changed or removed.
echo "Seeding Florida county checklists..."
node node_modules/tsx/dist/cli.mjs scripts/seed-counties.ts

# Start the application
echo "Starting Next.js application..."
exec node server.js
