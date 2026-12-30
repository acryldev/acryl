# A container for this app: the starter pack a hosting platform runs per user.
#   docker build -t my-app .
#   docker run -p 3100:3100 -v my-app-data:/data -e ACRYLBLENDS_MODEL_URL=... -e ACRYLBLENDS_MODEL=... -e ACRYLBLENDS_MODEL_KEY=... my-app
# The app's own data (settings, installed extensions, the ledger, tasks) lives in /data: mount a volume there to keep what the agent built.
# ACRYL_ALLOWED_HOSTS lists the exact names and ports a browser reaches it by: docker run -p 3100:3100 gives Host localhost:3100 (or 127.0.0.1:3100).
# Behind a reverse proxy on another name, set ACRYL_PUBLIC_ORIGIN and ACRYL_TRUSTED_PROXY instead; or add that exact name:port here.
FROM node:24-slim
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
ENV ACRYLBLENDS_HOME=/data ACRYLBLENDS_HOST=0.0.0.0 ACRYLBLENDS_PORT=3100 ACRYL_ALLOWED_HOSTS=localhost:3100,127.0.0.1:3100
RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME /data
EXPOSE 3100
CMD ["node", "src/main.ts"]
