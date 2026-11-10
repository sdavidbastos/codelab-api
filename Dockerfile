# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9 AS base
WORKDIR /workspace
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS manifests
COPY package.json package-lock.json ./

FROM manifests AS dependencies
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM dependencies AS build
COPY . .
RUN npm run db:generate && npm run typecheck && npm run build

FROM build AS test
ENV NODE_ENV=test
CMD ["npm", "test"]

FROM build AS migrate
USER node
CMD ["npm", "run", "db:deploy"]

FROM manifests AS production-dependencies
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=3000
COPY --from=production-dependencies /workspace/node_modules /workspace/node_modules
COPY --from=production-dependencies /workspace/package.json /workspace/package.json
COPY --from=build /workspace/dist /workspace/dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
