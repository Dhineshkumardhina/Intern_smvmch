# ==============================================================================
# InternPulse Production Dockerfile (Multi-Stage Build)
# Sri Manakula Vinayagar Engineering College (Autonomous) — SMVEC
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build Frontend Assets
# ------------------------------------------------------------------------------
FROM node:20-alpine AS builder

WORKDIR /app

# Cache package dependencies
COPY package.json package-lock.json ./
RUN npm ci --prefer-offline --no-audit

# Build-time environment variable arguments (Vite requires VITE_* at build time)
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG APP_URL

ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
ENV APP_URL=$APP_URL
ENV NODE_ENV=production

# Copy application source code
COPY . .

# Run production build (Vite -> /app/dist)
RUN npm run build

# ------------------------------------------------------------------------------
# Stage 2: Hardened Nginx Runtime
# ------------------------------------------------------------------------------
FROM nginx:1.27-alpine-slim AS runner

# Remove default nginx welcome page
RUN rm -rf /usr/share/nginx/html/*

# Copy hardened nginx configuration
COPY nginx.conf /etc/nginx/nginx.conf

# Copy compiled frontend distribution from builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Create health check endpoint file if needed
RUN touch /usr/share/nginx/html/robots.txt

# Expose HTTP port
EXPOSE 80

# Container Healthcheck (polls /livez)
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://127.0.0.1/livez || exit 1

# Launch Nginx in foreground
CMD ["nginx", "-g", "daemon off;"]
