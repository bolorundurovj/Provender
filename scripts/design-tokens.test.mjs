import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBoardColors } from './extract-design-tokens.mjs';

const BOARD = JSON.parse(readFileSync('test/fixtures/design/board-colors.json', 'utf8'));
const SCSS = readFileSync('src/styles/tokens/_colors.scss', 'utf8');

const DESIGN_TO_TOKEN = {
  pri: 'primary',
  onpri: 'on-primary',
  pric: 'primary-container',
  onpric: 'on-primary-container',
  secc: 'secondary-container',
  onsecc: 'on-secondary-container',
  bg: 'background',
  s0: 'surface-container-lowest',
  s1: 'surface-container-low',
  s2: 'surface-container',
  s3: 'surface-container-high',
  s4: 'surface-container-highest',
  on: 'on-surface',
  onv: 'on-surface-variant',
  out: 'outline',
  outv: 'outline-variant',
  inv: 'inverse-surface',
  oninv: 'inverse-on-surface',
  invpri: 'inverse-primary',
  scrim: 'scrim',
  exp: 'expired',
  expc: 'expired-container',
  onexpc: 'on-expired-container',
  ovd: 'overdue',
  ovdc: 'overdue-container',
  onovdc: 'on-overdue-container',
  due: 'due-soon',
  duec: 'due-soon-container',
  onduec: 'on-due-soon-container',
  low: 'below-min',
  lowc: 'below-min-container',
  onlowc: 'on-below-min-container',
  ok: 'in-stock',
  okc: 'in-stock-container',
  onokc: 'on-in-stock-container',
};

function block(selector) {
  const start = SCSS.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Missing ${selector}`);
  const body = SCSS.slice(start, SCSS.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--pv-color-([a-z-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
  );
}

const webLight = block(':root');
const webDark = { ...webLight, ...block(":root[data-theme='dark']") };
const androidLight = { ...webLight, ...block(":root[data-platform='android']") };
const androidDark = {
  ...webDark,
  ...block(":root[data-platform='android']"),
  ...block(":root[data-platform='android'][data-theme='dark']"),
};
const THEMES = {
  'web light': [webLight, BOARD.web.light],
  'web dark': [webDark, BOARD.web.dark],
  'android light': [androidLight, BOARD.android.light],
  'android dark': [androidDark, BOARD.android.dark],
};

export function toRgba(value) {
  const text = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join('') : hex[1];
    return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)).concat(1);
  }
  const legacy = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(text);
  if (legacy) return [+legacy[1], +legacy[2], +legacy[3], +legacy[4]];
  const modern = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)%\)$/.exec(text);
  if (modern) return [+modern[1], +modern[2], +modern[3], +modern[4] / 100];
  throw new Error(`Unsupported colour ${value}`);
}

function luminance([r, g, b]) {
  const channel = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a, b) {
  const [l1, l2] = [luminance(toRgba(a)), luminance(toRgba(b))].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const SURFACES = [
  'background',
  'surface-container-lowest',
  'surface-container-low',
  'surface-container',
  'surface-container-high',
];
const STATUSES = ['expired', 'overdue', 'due-soon', 'below-min', 'in-stock'];

const TEXT_PAIRS = [
  ['on-primary', 'primary'],
  ['on-primary-container', 'primary-container'],
  ['on-secondary-container', 'secondary-container'],
  ['inverse-on-surface', 'inverse-surface'],
  ['inverse-primary', 'inverse-surface'],
  ...SURFACES.flatMap((surface) => [
    ['on-surface', surface],
    ['on-surface-variant', surface],
    ['primary', surface],
  ]),
  ...STATUSES.map((status) => [`on-${status}-container`, `${status}-container`]),
];

// Outlines draw field borders, which sit on the page background or a low surface.
const FIELD_SURFACES = ['background', 'surface-container-lowest', 'surface-container-low'];

const NON_TEXT_PAIRS = [
  ...FIELD_SURFACES.map((surface) => ['outline', surface]),
  ...SURFACES.flatMap((surface) => STATUSES.map((status) => [status, surface])),
];

describe('design tokens', () => {
  it.each(Object.entries(THEMES))(
    'match the approved board colours in %s',
    (_theme, [tokens, board]) => {
      for (const [designName, tokenName] of Object.entries(DESIGN_TO_TOKEN)) {
        expect({ token: tokenName, value: toRgba(tokens[tokenName]) }).toEqual({
          token: tokenName,
          value: toRgba(board[designName]),
        });
      }
      expect(Object.keys(board).sort()).toEqual(Object.keys(DESIGN_TO_TOKEN).sort());
    },
  );

  it.each(Object.entries(THEMES))('meet 4.5:1 for text roles in %s', (_theme, [tokens]) => {
    const failing = TEXT_PAIRS.map(([fg, bg]) => [fg, bg, contrast(tokens[fg], tokens[bg])]).filter(
      ([, , ratio]) => ratio < 4.5,
    );
    expect(failing).toEqual([]);
  });

  it.each(Object.entries(THEMES))('meet 3:1 for non-text roles in %s', (_theme, [tokens]) => {
    const failing = NON_TEXT_PAIRS.map(([fg, bg]) => [
      fg,
      bg,
      contrast(tokens[fg], tokens[bg]),
    ]).filter(([, , ratio]) => ratio < 3);
    expect(failing).toEqual([]);
  });

  it('shows every token on the token reference page', () => {
    const tokenFiles = ['_colors', '_typography', '_shape', '_motion'].map((name) =>
      readFileSync(`src/styles/tokens/${name}.scss`, 'utf8'),
    );
    const declared = new Set(
      tokenFiles.flatMap((text) => [...text.matchAll(/(--pv-[a-z0-9-]+):/g)].map((m) => m[1])),
    );
    const page = readFileSync('src/app/features/token-reference/token-reference.page.scss', 'utf8');
    const html = readFileSync('src/app/features/token-reference/token-reference.page.html', 'utf8');
    const shown = (token) => {
      const name = token.replace(/^--pv-/, '');
      if (html.includes(token)) return true;
      const [group, ...rest] = name.split('-');
      const tail = rest.join('-');
      if (group === 'color')
        return (
          page.includes(tail) || page.includes(tail.replace(/^on-/, '').replace(/-container$/, ''))
        );
      if (group === 'type') return page.includes(tail.replace(/-(size|line|weight)$/, ''));
      if (['radius', 'elevation', 'space'].includes(group)) return page.includes(tail);
      if (group === 'brand') return html.includes('--pv-brand-{{ name }}');
      if (group === 'motion') return html.includes(`--pv-motion-{{ name }}`);
      return page.includes(name);
    };
    expect([...declared].filter((token) => !shown(token))).toEqual([]);
    expect(declared.has('--pv-camera-background')).toBe(true);
    expect(declared.has('--pv-camera-foreground')).toBe(true);
    expect(declared.size).toBe(88);
  });

  it('parses colour blocks of the Android and Web boards', () => {
    const html =
      '{"key": "android", "label": "A", "mode": "phone", "css": ".lt{--pri:#005AC1;--bg:#FAF9FD}\\n.dk{--pri:#ADC6FF}", "tpl": ""}' +
      '{"key": "web", "label": "W", "mode": "fill", "css": ".lt{--pri:#005AC1}.lt.my{--pri:#3A6A1E}", "tpl": ""}';
    expect(parseBoardColors(html)).toEqual({
      android: { light: { pri: '#005AC1', bg: '#FAF9FD' }, dark: { pri: '#ADC6FF' } },
      web: { light: { pri: '#005AC1' }, dark: {} },
    });
    expect(() => parseBoardColors('<html></html>')).toThrow(/Android and Web boards/);
  });

  it('converts the colour notations used by the board and the tokens', () => {
    expect(toRgba('#FFF')).toEqual([255, 255, 255, 1]);
    expect(toRgba('rgba(15,18,24,.36)')).toEqual([15, 18, 24, 0.36]);
    expect(toRgba('rgb(15 18 24 / 36%)')).toEqual([15, 18, 24, 0.36]);
    expect(() => toRgba('red')).toThrow(/Unsupported/);
  });
});
