import { readFileSync } from 'node:fs';

const targets = [
  ...readFileSync('Makefile', 'utf8').matchAll(/^([a-z][a-z0-9-]*):.*?## (.+)$/gm),
].map(([, name, description]) => [name, description]);
const width = Math.max(...targets.map(([name]) => name.length)) + 2;

console.log('Usage: make <target>\n');
for (const [name, description] of targets) {
  console.log(`  ${name.padEnd(width)}${description}`);
}
