# syntax=docker/dockerfile:1

# QuestCraft production image: a single web process, no worker (docs/PLAN.md §J, §T).
# Database migrations are a separate release step and never run at container start.

FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
# postinstall runs `prisma generate`, which needs the schema.
COPY prisma ./prisma
# package-lock.json is generated on Linux (see docs: `npm install
# --package-lock-only` inside node:24-alpine) so that `npm ci` resolves the same
# tree here and in CI. Optional deps are installed: Tailwind's native oxide
# binary is optional and the build needs it.
RUN npm ci --no-audit --no-fund

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# A placeholder connection string: nothing is prerendered from the database, and
# this value exists only in this stage — it is never copied into the runner.
ENV DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder"
RUN npm run build

FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev --no-audit --no-fund

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
RUN addgroup -S -g 1001 questcraft && adduser -S -u 1001 -G questcraft questcraft
COPY --from=prod-deps --chown=questcraft:questcraft /app/node_modules ./node_modules
COPY --from=builder --chown=questcraft:questcraft /app/package.json ./package.json
COPY --from=builder --chown=questcraft:questcraft /app/next.config.mjs ./next.config.mjs
COPY --from=builder --chown=questcraft:questcraft /app/public ./public
COPY --from=builder --chown=questcraft:questcraft /app/.next ./.next
USER questcraft
EXPOSE 3000
CMD ["npm", "start"]
