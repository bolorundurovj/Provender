# Running the Provender web image

Use Docker Compose and a Grocy server accessible from the container. Set the image owner to the GitHub account or organisation that published the release. Replace the example upstream with the Grocy origin, including any base path and excluding the trailing slash.

```sh
export PROVENDER_IMAGE=ghcr.io/OWNER/provender:0.1.0
export GROCY_URL=https://grocy.example.org
docker compose -f deploy/compose.yaml pull
docker compose -f deploy/compose.yaml up -d
curl -f http://127.0.0.1:8080/healthz
```

Use a lowercase owner name. For local testing, build with `docker build -t provender:local .`, run `bash deploy/smoke.sh provender:local`, set `PROVENDER_IMAGE=provender:local` and skip the pull.

The container serves the app on port 8080 as UID 101. Compose binds to loopback. Put the app behind HTTPS for remote access and browser camera support. Restrict access to trusted users because the proxy exposes Grocy's API. For an existing Compose stack, add the service to Grocy's network and use its service name and internal port as the upstream. Loopback inside the container points to the container itself.

Enter the **Provender origin** on the connection screen to use the same-origin proxy. Only `/api/` goes to the configured upstream. API requests carry the user's Grocy API key. No key belongs in Compose. HTTPS certificate verification is enabled for the upstream. Grocy's account administration pages remain on the original Grocy site. If you enter the Grocy origin directly instead, the server must allow browser requests from Provender.

The health check verifies the web server. Check the connection screen separately for upstream availability. After changing the upstream or its DNS address, recreate the container.

For upgrades, save the previous image digest, set `PROVENDER_IMAGE` to the new version or digest, then repeat the pull and up commands. For rollback, restore `ghcr.io/OWNER/provender@sha256:PREVIOUS_DIGEST` and repeat. The container stores no Grocy data.
