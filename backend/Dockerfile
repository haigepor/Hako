FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
ARG DEBIAN_MIRROR=http://deb.debian.org
RUN sed -i "s|http://deb.debian.org|$DEBIAN_MIRROR|g" /etc/apt/sources.list.d/debian.sources \
    && apt-get update -o APT::Update::Error-Mode=any \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
# npm can silently skip the optional native libvips package after a failed download.
# Retry missing packages from the locked tree, then require a working image decoder.
RUN node -e "require('sharp')" || (npm ci --omit=dev --prefer-offline --include=optional && node -e "require('sharp')")
COPY src ./src
COPY migrations ./migrations
RUN install -d -m 0700 -o node -g node /app/.cache
USER node
CMD ["node", "src/server.ts"]
