FROM node:24-slim
WORKDIR /app

# Installed first, so a code change alone does not reinstall every package.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && chown -R node:node .next

ENV NODE_ENV=production
ENV PORT=3001
USER node
# Pending SQL files run before the server starts; if one fails, it does not start.
CMD ["sh", "-c", "npm run migrate && (npm run seed || echo Seed failed, see the error above.) && { npm run copy-files -- --apply --auto & } && exec node scripts/start.mjs"]
