FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir /data && chown node:node /data
COPY src/ ./src/

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/data/quiz.sqlite
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
