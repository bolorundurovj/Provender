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
    policy: `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">${host}</domain>
    </domain-config>
</network-security-config>
`,
  };
}

if (import.meta.main) {
  const { proxy, policy } = lanConfig(process.argv[2]);
  mkdirSync('tmp/lan/res/xml', { recursive: true });
  writeFileSync('tmp/hosted-proxy.json', JSON.stringify(proxy, null, 2) + '\n');
  writeFileSync('tmp/lan/res/xml/lan_security.xml', policy);
  writeFileSync(
    'tmp/lan/AndroidManifest.xml',
    `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:networkSecurityConfig="@xml/lan_security" />
</manifest>
`,
  );
}
