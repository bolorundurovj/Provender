import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const index = readFileSync('dist/provender/browser/index.html', 'utf8');
const hashes = [...index.matchAll(/<script>(.*?)<\/script>/gs)].map(
  ([, script]) => "'sha256-" + createHash('sha256').update(script).digest('base64') + "'",
);
const template = 'default.conf.template';
const policy = "script-src 'self'";
writeFileSync(
  template,
  readFileSync(template, 'utf8').replace(policy, [policy, ...hashes].join(' ')),
);
