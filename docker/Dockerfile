FROM node:22-alpine AS bot
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --from=bot /app/dist ./dist
COPY --from=bot /app/node_modules ./node_modules
COPY --from=bot /app/package.json ./
COPY configs ./configs
ENV NODE_ENV=production
CMD ["node", "dist/launcher.js"]
