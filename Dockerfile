FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
COPY . .
RUN echo 'dee0d1decd73c954038020ed955a459c083d8dd1538995ecbebad842bbb922dd  Cronicas_do_Vale_atualizacao.zip' | sha256sum -c - && unzip -o Cronicas_do_Vale_atualizacao.zip -d /app && rm Cronicas_do_Vale_atualizacao.zip
RUN npm ci --no-audit --no-fund && npm run test:realm && npm run build
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DB_PATH=/data/realm.sqlite COOKIE_SECURE=1 REGISTRATION_OPEN=0
COPY --from=build /app/dist ./dist
COPY --from=build /app/realm ./realm
COPY --from=build /app/ASSETS.md /app/LICENSE ./
COPY --from=build /app/licenses ./licenses
RUN mkdir -p /data
EXPOSE 8080
CMD ["node","realm/server.mjs"]
