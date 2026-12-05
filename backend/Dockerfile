# Stage 1: Build
FROM node:22-alpine AS builder

RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

# Remove devDependencies
RUN npm prune --omit=dev

# Stage 2: Production
FROM node:22-alpine

RUN apk add --no-cache tini

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
# Bundled demo photos. compose mounts a volume here (MEDIA_ROOT); Docker seeds an empty volume from this path.
COPY media /srv/media
# FAQ files for the assistant; read at runtime from /app/knowledge (see modules/assistant/index.ts).
COPY knowledge ./knowledge

EXPOSE 3000

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]
