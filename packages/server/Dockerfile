FROM node:24-bookworm-slim AS dependencies
WORKDIR /workspace
RUN npm install --global pnpm@12.21.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/server/package.json packages/server/package.json

FROM dependencies AS portal
RUN pnpm --filter @boris1993/hexo-next-blogroll-server install --frozen-lockfile
COPY packages/server/admin packages/server/admin
RUN pnpm --dir packages/server build

FROM dependencies AS production
RUN pnpm --filter @boris1993/hexo-next-blogroll-server install --prod --frozen-lockfile

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /workspace/packages/server
COPY --from=production /workspace/node_modules /workspace/node_modules
COPY --from=production /workspace/packages/server/node_modules ./node_modules
COPY --from=portal /workspace/packages/server/admin/dist ./admin/dist
COPY packages/server/core ./core
COPY packages/server/drizzle ./drizzle
COPY packages/server/scripts/db-migrate.js ./scripts/db-migrate.js
COPY packages/server/index.js packages/server/assets.js packages/server/package.json ./
USER node
EXPOSE 3000
CMD ["node", "index.js"]
