# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder

RUN apk add --no-cache openssl libc6-compat

WORKDIR /workspace/dbi-webapp

COPY dbi-webapp/package.json dbi-webapp/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    sh -c 'npm ci --fetch-retries=5 --fetch-retry-mintimeout=15000 --fetch-retry-maxtimeout=60000 || (sleep 3 && npm ci --fetch-retries=5)'

COPY dbi-webapp/prisma ./prisma
RUN npx prisma generate

COPY dbi-webapp/ ./

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_OPTIONS=--max-old-space-size=1536

RUN --mount=type=cache,target=/workspace/dbi-webapp/.next/cache npm run build

FROM node:22-alpine AS runner

RUN apk add --no-cache openssl tzdata wget

WORKDIR /workspace/dbi-webapp

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV TZ=Asia/Ho_Chi_Minh
ENV PORT=5001
ENV HOSTNAME=0.0.0.0

COPY --from=builder /workspace/dbi-webapp/package.json ./package.json
COPY --from=builder /workspace/dbi-webapp/package-lock.json ./package-lock.json
COPY --from=builder /workspace/dbi-webapp/next.config.ts ./next.config.ts
COPY --from=builder /workspace/dbi-webapp/public ./public
COPY --from=builder /workspace/dbi-webapp/.next ./.next
COPY --from=builder /workspace/dbi-webapp/node_modules ./node_modules
COPY --from=builder /workspace/dbi-webapp/prisma ./prisma

# Seed data spreadsheets expected by prisma/seed.ts in parent directory (..)
COPY DBI_Enterprise_Toolkit.xlsx /workspace/DBI_Enterprise_Toolkit.xlsx
COPY DBI_Enterprise_Toolkit_DK_Pharma1111.xlsx /workspace/DBI_Enterprise_Toolkit_DK_Pharma1111.xlsx

RUN mkdir -p /workspace/dbi-webapp/uploads/evidences

EXPOSE 5001

CMD ["sh", "-c", "npx next start -H 0.0.0.0 -p ${PORT:-5001}"]
