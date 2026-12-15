# Running the Provender web image

Use Docker Compose and a Grocy server accessible from the container. Set the image owner to the GitHub account or organisation that published the release. Replace the example upstream with the Grocy origin, including any base path and excluding the trailing slash.

## Option A: Provender only, existing Grocy elsewhere

This is the minimal `deploy/compose.yaml` from this repository:

```yaml
services:
  provender:
    image: ${PROVENDER_IMAGE:?Set PROVENDER_IMAGE to the approved image}
    ports:
      - '127.0.0.1:8080:8080'
    environment:
      GROCY_URL: ${GROCY_URL:?Set the Grocy base URL without a trailing slash}
    restart: unless-stopped
```

Run it with:

```sh
export PROVENDER_IMAGE=ghcr.io/bolorundurovj/provender:0.1.0
export GROCY_URL=https://grocy.example.org
docker compose -f deploy/compose.yaml pull
docker compose -f deploy/compose.yaml up -d
curl -f http://127.0.0.1:8080/healthz
```

## Option B: Grocy and Provender in one Compose file

Use this when starting from scratch, or when you prefer one file for both services. It uses the LinuxServer Grocy image verified for Provender, stores Grocy data in a named volume, and keeps both web UIs on loopback behind your reverse proxy:

```yaml
services:
  grocy:
    image: lscr.io/linuxserver/grocy:v4.7.1-ls354
    environment:
      PUID: ${PUID:-1000}
      PGID: ${PGID:-1000}
      TZ: ${TZ:-Europe/London}
    ports:
      - '127.0.0.1:9283:80'
    volumes:
      - grocy-config:/config
    healthcheck:
      test: ['CMD', 'curl', '-fsS', '-o', '/dev/null', 'http://localhost/']
      interval: 5s
      timeout: 3s
      retries: 30
    restart: unless-stopped

  provender:
    image: ghcr.io/bolorundurovj/provender:0.1.0
    depends_on:
      grocy:
        condition: service_healthy
    ports:
      - '127.0.0.1:8080:8080'
    environment:
      GROCY_URL: http://grocy
    restart: unless-stopped

volumes:
  grocy-config:
```

Run it with:

```sh
docker compose -f compose.yaml pull
docker compose -f compose.yaml up -d
curl -f http://127.0.0.1:8080/healthz
```

Then open Provender and enter its own origin (for example `http://127.0.0.1:8080` locally, or your public HTTPS origin) on the connection screen so requests use the same-origin `/api/` proxy.

## Option C: Add Provender to an existing Grocy Compose file

If Grocy already runs in your Compose file, add this service next to it and point `GROCY_URL` at Grocy's service name and internal port:

```yaml
services:
  grocy:
    # your existing Grocy service...

  provender:
    image: ghcr.io/bolorundurovj/provender:0.1.0
    depends_on:
      - grocy
    ports:
      - '127.0.0.1:8080:8080'
    environment:
      GROCY_URL: http://grocy
    restart: unless-stopped
```

If Provender stays in a separate Compose file, attach it to Grocy's network instead. Find the network name with `docker network ls`, then use it as the external network below:

```yaml
services:
  provender:
    image: ghcr.io/bolorundurovj/provender:0.1.0
    ports:
      - '127.0.0.1:8080:8080'
    environment:
      GROCY_URL: http://grocy
    restart: unless-stopped
    networks:
      - grocy-net

networks:
  grocy-net:
    external: true
    name: your-grocy-network
```

## Notes

Use a lowercase owner name. For local testing, build with `docker build -t provender:local .`, run `bash deploy/smoke.sh provender:local`, set `PROVENDER_IMAGE=provender:local` and skip the pull.

The Provender container serves the app on port 8080 as UID 101. The examples bind to loopback. Put the app behind HTTPS for remote access and browser camera support. Restrict access to trusted users because the proxy exposes Grocy's API. Loopback inside a container points to the container itself, so do not use `127.0.0.1` as the upstream when Grocy runs in another container; use the service name instead.

Enter the **Provender origin** on the connection screen to use the same-origin proxy. Only `/api/` goes to the configured upstream. API requests carry the user's Grocy API key. No key belongs in Compose. HTTPS certificate verification is enabled for the upstream. Grocy's account administration pages remain on the original Grocy site. If you enter the Grocy origin directly instead, the server must allow browser requests from Provender.

The health check verifies the web server. Check the connection screen separately for upstream availability. After changing the upstream or its DNS address, recreate the container.

For upgrades, save the previous image digest, set `PROVENDER_IMAGE` to the new version or digest (or update the pinned `image:` value in options B/C), then repeat the pull and up commands. For rollback, restore `ghcr.io/bolorundurovj/provender@sha256:PREVIOUS_DIGEST` and repeat. The container stores no Grocy data.
