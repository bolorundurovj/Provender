import { mkdirSync, writeFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';

// Deliberately fixed at setup time. A browser request cannot choose the upstream.
export function lanConfig(address) {
  const url = new URL(address);
  const host = url.hostname;
  if (
    !isIPv4(host) ||
    !/^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(host) ||
    url.protocol !== 'http:' ||
    url.href !== url.origin + '/'
  ) {
    throw new Error('Expected an HTTP origin with a private IPv4 address and optional port.');
  }
  return {
    proxy: { '/api/**': { target: url.origin, changeOrigin: true, followRedirects: false } },
  };
}

if (import.meta.main) {
  const { proxy } = lanConfig(process.argv[2]);
  mkdirSync('tmp', { recursive: true });
  writeFileSync('tmp/hosted-proxy.json', JSON.stringify(proxy, null, 2) + '\n');
}
