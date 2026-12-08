FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

# Install AFTER source copy so pnpm workspace links (tsc, etc.) resolve.
# Copying node_modules between stages breaks package-local typescript symlinks.
FROM base AS build
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* VERSION ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm install --filter @marcternos/api... --frozen-lockfile || pnpm install --filter @marcternos/api...
RUN pnpm --filter @marcternos/shared build && pnpm --filter @marcternos/api build

FROM base AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/VERSION ./
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/drizzle ./apps/api/drizzle
# Needed when RUN_DB_PUSH=true (drizzle-kit push reads TS schema + config)
COPY --from=build /app/apps/api/drizzle.config.ts ./apps/api/drizzle.config.ts
COPY --from=build /app/apps/api/src/db/schema.ts ./apps/api/src/db/schema.ts
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
ENV RUN_DB_PUSH=false
EXPOSE 3848
CMD ["node", "apps/api/dist/index.js"]
