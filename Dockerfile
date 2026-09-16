# syntax=docker/dockerfile:1

# QuestCraft production image: a single web process, no worker (docs/PLAN.md §J, §T).
# Database migrations are a separate release step and never run at container start.

FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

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
