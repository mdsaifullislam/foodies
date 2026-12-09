# Foodies — Restaurant POS & Management System (Next.js 15 + Prisma + PostgreSQL)
FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
# npm downloads can be flaky; ignore-scripts avoids a failing @prisma/engines
# postinstall — engines are fetched in the build stage via the mirror below.
RUN npm ci --ignore-scripts

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV PRISMA_ENGINES_MIRROR=https://registry.npmmirror.com/-/binary/prisma
ENV NEXT_TELEMETRY_DISABLED=1
# Placeholder only so `next build` can collect page data; the real
# DATABASE_URL is injected at runtime by Railway.
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/railway
ENV SESSION_SECRET=build-time-placeholder
RUN node node_modules/@prisma/engines/postinstall.js || true
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
RUN groupadd --system nodejs && useradd --system --gid nodejs nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
# prisma/seed.ts imports src/lib/rbac/{permissions,defaults} — the runner
# needs src/ present or `prisma db seed` fails with module-not-found.
COPY --from=builder /app/src ./src
COPY --from=builder /app/package.json ./package.json
# Full node_modules so the entrypoint can run `prisma migrate deploy`
# and `prisma db seed` (tsx) exactly as verified locally.
COPY --from=builder /app/node_modules ./node_modules
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x docker-entrypoint.sh
USER nextjs
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
