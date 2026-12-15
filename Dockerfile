FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY angular.json tsconfig.json tsconfig.app.json ./
COPY public/ public/
COPY src/ src/
COPY scripts/write-version.mjs scripts/release-version.mjs ./scripts/
RUN npm run build
COPY deploy/default.conf.template deploy/csp.mjs ./
RUN node csp.mjs

FROM alpine:3.24
RUN apk upgrade --no-cache && apk add --no-cache nginx gettext-envsubst ca-certificates
ENV GROCY_URL=http://127.0.0.1:1
COPY --from=build /app/default.conf.template /etc/nginx/default.conf.template
COPY --from=build /app/dist/provender/browser/ /usr/share/nginx/html/
COPY deploy/nginx.conf /etc/nginx/provender.conf
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["sh", "-ec", "envsubst '$GROCY_URL' < /etc/nginx/default.conf.template > /tmp/default.conf; exec nginx -c /etc/nginx/provender.conf -g 'daemon off;'"]
