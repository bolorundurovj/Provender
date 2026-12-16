#!/bin/sh
set -eu
umask 077
fail() { echo "$1" >&2; exit 1; }
validate_url() {
  case "$1" in *[!a-zA-Z0-9./:_~%\[\]-]*) fail "Invalid $2" ;; esac
  printf '%s\n' "$1" | grep -Eq '^https?://([a-zA-Z0-9_.-]+|\[[a-fA-F0-9:]+\])(:[0-9]+)?(/[^/]+)*$' || fail "Invalid $2"
}
url=
scope=
if [ -n "${GROCY_URL:-}" ]; then
  GROCY_URL=${GROCY_URL%/}
  validate_url "$GROCY_URL" GROCY_URL
  url=$GROCY_URL
  scope=$(printf %s "$GROCY_URL" | sha256sum | cut -c1-32)
else
  export GROCY_URL=http://127.0.0.1:1
fi
sed "s|<head>|<head><meta name=\"provender-deployment\" data-url=\"$url\" data-scope=\"$scope\">|" /usr/share/nginx/html/index.html > /tmp/index.html
envsubst '$GROCY_URL' < /etc/nginx/default.conf.template > /tmp/default.conf
exec nginx -c /etc/nginx/provender.conf -g 'daemon off;'
