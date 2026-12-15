FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY . .
RUN ./node_modules/.bin/prisma generate
USER node
ENV HOST=0.0.0.0
EXPOSE 3000
CMD ["sh", "-c", "npm run db:setup && exec node src/server.js"]
