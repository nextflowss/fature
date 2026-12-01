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
COPY base44/functions/getPublicMenu ./ported/getPublicMenu
COPY base44/functions/createNativeOrder ./ported/createNativeOrder
COPY base44/functions/manageKitchen ./ported/manageKitchen
COPY base44/functions/manageBoardOrder ./ported/manageBoardOrder
COPY base44/functions/managePosSale ./ported/managePosSale
COPY base44/functions/getMyDeliveryPermissions ./ported/getMyDeliveryPermissions
COPY base44/functions/manageMerchantCatalog ./ported/manageMerchantCatalog
COPY base44/functions/manageCatalogPause ./ported/manageCatalogPause
COPY base44/functions/manageStoreAvailability ./ported/manageStoreAvailability
COPY base44/functions/manageStoreSchedule ./ported/manageStoreSchedule
COPY base44/functions/manageDeliveryZones ./ported/manageDeliveryZones
COPY base44/functions/manageStoreBranding ./ported/manageStoreBranding
COPY base44/functions/manageStoreDetails ./ported/manageStoreDetails
COPY base44/functions/manageGeneralSettings ./ported/manageGeneralSettings
COPY base44/functions/createServiceRequest ./ported/createServiceRequest
COPY base44/functions/manageServiceRequests ./ported/manageServiceRequests
COPY src/components/delivery/finance/nativeFinanceModel.mjs ./ported/nativeFinanceModel.mjs
COPY base44/functions/manageCatalogStock/stockRules.mjs ./ported/stockRules.mjs
RUN node src/prepare-ports.mjs
COPY --from=web /source/standalone/web-dist ./web-dist
USER node
EXPOSE 8080
CMD ["node","src/server.mjs"]
