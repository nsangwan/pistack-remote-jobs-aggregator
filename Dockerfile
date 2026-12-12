FROM apify/actor-node:22 AS build
COPY --chown=myuser:myuser package*.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY --chown=myuser:myuser tsconfig.json ./
COPY --chown=myuser:myuser src ./src
RUN npm run build

FROM apify/actor-node:22
COPY --chown=myuser:myuser package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build --chown=myuser:myuser /usr/src/app/dist ./dist
COPY --chown=myuser:myuser .actor ./.actor
ENV NODE_OPTIONS=--max-old-space-size=128
CMD ["node", "dist/main.js"]
