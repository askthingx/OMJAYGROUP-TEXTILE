FROM node:24-slim
WORKDIR /app

# pg_dump and pg_restore for scripts/backup, from PostgreSQL's own apt repository. Keep it at the server's major version.
ARG PG_MAJOR=19
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
  && install -d /usr/share/postgresql-common/pgdg \
  && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  && . /etc/os-release \
  && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $VERSION_CODENAME-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update && apt-get install -y --no-install-recommends postgresql-client-$PG_MAJOR \
  && rm -rf /var/lib/apt/lists/*

# Installed first, so a code change alone does not reinstall every package.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && chown -R node:node .next

ENV NODE_ENV=production
ENV PORT=3001
USER node
# Pending SQL files run before the server starts; if one fails, it does not start.
# The restart backup is taken before the SQL files run; if it fails the app starts anyway.
CMD ["sh", "-c", "npm run bkp:restart || echo Restart backup failed, see the error above.; npm run migrate && (npm run seed || echo Seed failed, see the error above.) && exec node scripts/start.mjs"]
