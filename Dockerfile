FROM node:24-alpine AS build
WORKDIR /workspace
RUN npm install -g pnpm@12.31.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm -r run build && pnpm --filter @mili/server deploy --legacy --prod --offline /out

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN --mount=type=cache,target=/var/cache/apk apk add --cache-dir /var/cache/apk --cache-packages --cache-predownload ffmpeg
COPY --from=build /workspace/apps/server/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /workspace/apps/server/dist ./dist
COPY --from=build /workspace/apps/web/dist ./public
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
