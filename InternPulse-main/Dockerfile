# ==============================================================================
# InternPulse Production Dockerfile (Multi-Stage Build — Neon Postgres Edition)
# Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)
# ==============================================================================

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --prefer-offline --no-audit

ARG VITE_API_BASE_URL=""
ARG APP_URL="http://localhost:3000"
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV APP_URL=$APP_URL
ENV NODE_ENV=production

COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --prefer-offline --no-audit

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.js ./server.js

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD sh -c 'wget --quiet --tries=1 --spider "http://127.0.0.1:${PORT:-3000}/livez" || exit 1'

CMD ["node", "server.js"]
