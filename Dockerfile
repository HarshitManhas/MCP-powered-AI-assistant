FROM node:24-bookworm-slim
WORKDIR /app
COPY --chmod=644 package*.json ./
RUN npm ci --omit=dev
COPY --chmod=644 index.html dashboard.js server.mjs studio.mjs sheets.mjs neon.mjs ./
USER node
ENV NODE_ENV=production HOST=0.0.0.0
CMD ["npm","start"]
