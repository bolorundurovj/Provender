import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DESIGN_FILE = resolve('raw/Provender design.html');
export const SNAPSHOT_FILE = resolve('test/fixtures/design/board-colors.json');

const BOARD_PATTERN =
  /\{"key": "(android|web)", "label": "[^"]+", "mode": "[^"]+", "css": "([\s\S]*?)", "tpl": "/g;
const BLOCK_PATTERN = /\.(lt|dk)\{([^}]*)\}/g;

function unescapeScript(text) {
  return text
    .replace(/\\n/g, '\n')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"');
}

export function parseBoardColors(html) {
  const source = unescapeScript(html);
  const boards = {};
  for (const [, board, css] of source.matchAll(BOARD_PATTERN)) {
    const themes = { light: {}, dark: {} };
    for (const [, theme, body] of css.matchAll(BLOCK_PATTERN)) {
      const target = theme === 'lt' ? themes.light : themes.dark;
      for (const declaration of body.split(';')) {
        const separator = declaration.indexOf(':');
        if (separator > 0) {
          target[declaration.slice(0, separator).trim().replace(/^--/, '')] = declaration
            .slice(separator + 1)
            .trim();
        }
      }
    }
    boards[board] = themes;
  }
  if (!boards.android || !boards.web) {
    throw new Error('Could not find the Android and Web boards in the design file.');
  }
  return boards;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const boards = parseBoardColors(readFileSync(DESIGN_FILE, 'utf8'));
  mkdirSync(dirname(SNAPSHOT_FILE), { recursive: true });
  writeFileSync(SNAPSHOT_FILE, `${JSON.stringify(boards, null, 2)}\n`);
  console.log(`Wrote ${SNAPSHOT_FILE}`);
}
