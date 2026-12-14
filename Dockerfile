FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && mkdir /data && chown node:node /data
COPY public/ ./public/
COPY src/ ./src/
COPY server.js LICENSE LICENSE.lucide ./
USER node
ENV BELL_HOST=0.0.0.0 BELL_DATA=/data PORT=4317 TZ=Asia/Shanghai
VOLUME ["/data"]
EXPOSE 4317
CMD ["node", "server.js"]
