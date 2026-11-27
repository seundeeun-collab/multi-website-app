FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --workspace backend --include-workspace-root=false
RUN npx playwright install --with-deps chromium
COPY backend ./backend
WORKDIR /app/backend
RUN npx prisma generate --schema prisma/schema.postgres.prisma
ENV NODE_ENV=production
EXPOSE 3001
CMD ["node", "src/index.js"]
