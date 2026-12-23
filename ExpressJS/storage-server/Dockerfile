FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY storage-server/server.js storage-server/server.js
RUN mkdir -p /opt/file-storage/uploads && chown node:node /opt/file-storage/uploads
USER node
ENV NODE_ENV=production
EXPOSE 3001
CMD ["node", "storage-server/server.js"]
