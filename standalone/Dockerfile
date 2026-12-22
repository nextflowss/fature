FROM node:22-bookworm-slim AS web
WORKDIR /source
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY src ./src
COPY tailwind.config.js postcss.config.js ./
COPY standalone/web ./standalone/web
RUN ./node_modules/.bin/vite build --config standalone/web/vite.config.mjs

FROM node:22-bookworm-slim
WORKDIR /app
COPY standalone/package.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --chown=node:node standalone/src ./src
COPY --chown=node:node standalone/tests ./tests
COPY --chown=node:node standalone/ported ./ported
RUN node src/prepare-ports.mjs
COPY --from=web /source/standalone/web-dist ./web-dist
USER node
EXPOSE 8080
CMD ["node","src/server.mjs"]
