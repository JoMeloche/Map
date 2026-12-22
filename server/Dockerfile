# Built from the repository root, so that the web app can be included.
FROM node:22-slim AS web
WORKDIR /app/web
COPY web/ ./
RUN if [ -f package.json ]; then npm ci && npm run build; else mkdir -p dist; fi

FROM node:22-slim
WORKDIR /app/server
ENV NODE_ENV=production
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY --from=web /app/web/dist /app/web/dist
USER node
EXPOSE 8080
CMD ["node", "src/main.ts"]
