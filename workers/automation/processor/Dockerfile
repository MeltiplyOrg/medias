# Cloudflare Containers require linux/amd64.
ARG PROCESSOR_PLATFORM=linux/amd64
FROM --platform=${PROCESSOR_PLATFORM} node:24.18.0-bookworm-slim

RUN apt-get update && apt-get upgrade -y \
  && apt-get install -y --no-install-recommends ca-certificates ffmpeg libvips-tools \
  && rm -rf /var/lib/apt/lists/* /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

ENV NODE_ENV=production \
    PROCESSOR_FFMPEG_THREADS=2 \
    VIPS_CONCURRENCY=2 \
    PROCESSOR_JOB_TIMEOUT_MS=540000 \
    PROCESSOR_MAX_INPUT_BYTES=576716800 \
    PROCESSOR_MAX_OUTPUT_BYTES=536870912 \
    PROCESSOR_MAX_PENDING_JOBS=1 \
    PROCESSOR_PORT=8080 \
    PROCESSOR_WORK_DIR=/tmp/medias-processor

WORKDIR /engine
COPY engine/server.mjs engine/engine-job.mjs ./

USER 65534:65534
EXPOSE 8080

CMD ["node", "/engine/server.mjs"]
