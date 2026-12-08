FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

# Install AFTER source copy so pnpm workspace links (tsc, etc.) resolve.
FROM base AS build
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* VERSION ./
COPY packages/shared packages/shared
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm install --filter @marcternos/web... --frozen-lockfile || pnpm install --filter @marcternos/web...
RUN pnpm --filter @marcternos/shared build && pnpm --filter @marcternos/web build

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
CMD ["node", "apps/web/server.js"]
