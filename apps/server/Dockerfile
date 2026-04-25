FROM node:22-alpine AS runner
WORKDIR /app
COPY . .
ENV NODE_ENV=production
RUN npm install && npm run build
CMD ["node", "apps/server/dist/index.js"]
