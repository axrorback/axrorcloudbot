# syntax=docker/dockerfile:1
FROM node:22-trixie-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine
# The root file system is read-only, so the rendered configuration goes to /tmp.
ENV NGINX_ENVSUBST_OUTPUT_DIR=/tmp \
    NGINX_ENVSUBST_FILTER=^(LISTEN_PORT|IDENTITY_UPSTREAM|PLATFORM_UPSTREAM|REAL_IP_FROM|DNS_RESOLVER|CKEDITOR_LICENSE_KEY|PUBLIC_WEB_URL)$ \
    NGINX_ENTRYPOINT_QUIET_LOGS=1 \
    LISTEN_PORT=8080 \
    DNS_RESOLVER=127.0.0.11 \
    CKEDITOR_LICENSE_KEY=GPL \
    PUBLIC_WEB_URL=
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/security.conf nginx/proxy.conf /etc/nginx/
COPY nginx/site.conf.template /etc/nginx/templates/site.conf.template
COPY --from=build /src/dist /usr/share/nginx/html
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s CMD wget -qO /dev/null "http://127.0.0.1:${LISTEN_PORT}/_health" || exit 1
