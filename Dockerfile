# Multi-stage build for Next.js application
FROM node:24-alpine AS base

# Install dependencies only when needed
FROM base AS deps
# Install build dependencies for native modules (works on both amd64 and arm64)
RUN apk add --no-cache libc6-compat python3 make g++ \
    && rm -rf /var/cache/apk/*
WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app

# Next.js inlines public settings at build time; these are not secrets.
ARG NEXT_PUBLIC_PRODUCT_NAME
ARG NEXT_PUBLIC_PRODUCT_TAGLINE
ARG NEXT_PUBLIC_BUSINESS_LEGAL_NAME
ARG NEXT_PUBLIC_BUSINESS_ADDRESS
ARG NEXT_PUBLIC_BUSINESS_EMAIL
ARG NEXT_PUBLIC_BUSINESS_PHONE
ARG NEXT_PUBLIC_SUPPORT_EMAIL
ARG NEXT_PUBLIC_GOVERNING_LAW_STATE
ARG NEXT_PUBLIC_SHOW_DEMO_CREDENTIALS
ARG NEXT_PUBLIC_CDN_ANALYTICS_ENABLED
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Copy and set up entrypoint script
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh

# Generate Prisma Client
RUN npx prisma generate

# Build the application
# DATABASE_URL is required during build for pages that use Prisma
# This is a placeholder - the real value will be provided at runtime
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL="file:./build-time-db.db"
RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

# Reported by GET /api/health so a smoke test can confirm what is running.
ARG APP_VERSION=unknown
ENV APP_VERSION=$APP_VERSION

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy necessary files
# Next.js standalone output includes public files, so we don't need to copy it separately
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=nextjs:nodejs /app/lib/database-url.ts ./lib/database-url.ts
# Include the matching CLI and its dependencies for startup migrations.
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/docker-entrypoint.sh ./docker-entrypoint.sh

# Create storage and data directories
RUN mkdir -p /app/storage /app/data && chown -R nextjs:nodejs /app/storage /app/data && chmod +x ./docker-entrypoint.sh

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Use entrypoint script for migrations and startup
ENTRYPOINT ["./docker-entrypoint.sh"]

