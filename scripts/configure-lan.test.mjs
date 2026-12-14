import { it, expect } from 'vitest';
import { lanConfig } from './configure-lan.mjs';

it('pins the development proxy and the Android cleartext exception to the supplied LAN server', () => {
  const { proxy, policy } = lanConfig('http://192.168.1.20:9283/');
  expect(proxy).toEqual({
    '/api/**': { target: 'http://192.168.1.20:9283', changeOrigin: true, followRedirects: false },
  });
  expect(policy).toContain('<base-config cleartextTrafficPermitted="false"');
  expect(policy).toContain('<domain includeSubdomains="false">192.168.1.20</domain>');
});

it.each([
  'http://example.org',
  'http://10.0.0.1.example.org',
  'http://172.32.0.1',
  'http://user@10.1.1.1',
  'http://192.168.0.1/api',
  'http://127.0.0.1',
  'ftp://10.1.1.1',
])('rejects unsupported target %s', (url) => {
  expect(() => lanConfig(url)).toThrow();
});
