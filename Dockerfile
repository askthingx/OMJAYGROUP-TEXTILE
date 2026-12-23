FROM node:24-slim
WORKDIR /app

# Installed first, so a code change alone does not reinstall every package.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && chown -R node:node .next

ENV NODE_ENV=production
USER node
# Adds the super admin if missing, then starts the app. A failed seed does not keep the app down.
CMD ["sh", "-c", "timeout 60 npm run seed || echo 'Seed failed, see the error above.'; exec node_modules/.bin/next start -p 3001"]
