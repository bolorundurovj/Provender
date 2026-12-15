#!/usr/bin/env bash
set -euo pipefail
image=${1:?Usage: bash deploy/smoke.sh IMAGE}
network="provender-smoke-$$"
docker network create "$network" >/dev/null
cleanup() {
  docker rm -f "$network-web" "$network-upstream" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null
}
trap cleanup EXIT
# Echo the request URI on an isolated network without accessing a household server.
docker run -d --name "$network-upstream" --network "$network" --network-alias upstream \
  --entrypoint sh "$image" -c 'echo "server { listen 8080; location / { return 200 \$request_uri; } }" > /tmp/default.conf && exec nginx -c /etc/nginx/provender.conf -g "daemon off;"' >/dev/null
docker run -d --name "$network-web" --network "$network" -e GROCY_URL=http://upstream:8080 \
  -p 127.0.0.1::8080 "$image" >/dev/null
url="http://$(docker port "$network-web" 8080/tcp)"
curl --retry 12 --retry-delay 1 --retry-connrefused -fsS "$url/healthz"
test "$(docker exec "$network-web" id -u)" != 0
curl -fsS "$url/stock/1" | grep '<pv-root' >/dev/null
test "$(curl -fsS "$url/api/system/info?check=1")" = '/api/system/info?check=1'
curl -fsSI "$url/" | grep -qi 'content-security-policy:.*sha256-'
