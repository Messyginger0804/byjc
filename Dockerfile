# Stage 1: Install all dependencies and build
FROM node:26.14.0-alpine3.23 AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts
COPY . .
# The production build needs the canonical URL (sitemap, robots and feed hosts).
ARG NEXT_PUBLIC_PROD_URL=https://www.byjc.dev
ENV NODE_ENV=production
ENV NEXT_PUBLIC_PROD_URL=$NEXT_PUBLIC_PROD_URL
# Only the compiler cache is kept between builds: the data cache beside it would put old posts into a new image.
RUN --mount=type=cache,target=/app/.next/cache/turbopack npm run build
# The trace also copies image codecs for glibc and WebAssembly, which Alpine (musl) never loads.
RUN find .next/standalone/node_modules/@img -mindepth 1 -maxdepth 1 \( -name '*-linux-*' -o -name '*-wasm32' \) -exec rm -r {} +

# Dev stage (docker-compose only): lockfile deps; source is bind-mounted at runtime.
# Not on the production path; the final stage below remains the default build target.
FROM node:26.14.0-alpine3.23 AS dev
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 npm ci --ignore-scripts && mkdir -p .next
EXPOSE 3000
CMD ["npm", "run", "dev"]

# Stage 2: Production runner
FROM node:26.14.0-alpine3.23 AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs nextjs

# Copy public assets
COPY --from=builder /app/public ./public

# Copy standalone output
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

# Compiled bytecode for a faster start. Node writes it when the process ends, so the server runs once here.
ENV NODE_COMPILE_CACHE=/app/.next/compile-cache
RUN PORT=3999 HOSTNAME=127.0.0.1 node server.js & pid=$!; \
  until wget -q -O /dev/null http://127.0.0.1:3999/api/health/live; do kill -0 $pid || exit 1; sleep 0.2; done; \
  kill $pid; wait $pid; test -n "$(ls "$NODE_COMPILE_CACHE")"

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
# The build has no database, so the server renders the home page itself once it has started (src/instrumentation.js).
ENV WARM_HOME_PAGE=1

CMD ["node", "server.js"]
