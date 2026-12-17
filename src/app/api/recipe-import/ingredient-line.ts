export type IngredientQuantity =
  | { readonly kind: 'exact'; readonly amount: number }
  | { readonly kind: 'range'; readonly from: number; readonly to: number }
  | { readonly kind: 'none' };

export interface ParsedIngredientLine {
  readonly original: string;
  readonly quantity: IngredientQuantity;
  readonly unit: string | null;
  readonly name: string;
  readonly note: string | null;
}

const UNICODE_FRACTIONS: Readonly<Record<string, string>> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};

const UNIT_ALIASES: Readonly<Record<string, string>> = {
  tsp: 'teaspoon',
  tspn: 'teaspoon',
  tsps: 'teaspoon',
  t: 'teaspoon',
  tbsp: 'tablespoon',
  tbspn: 'tablespoon',
  tbsps: 'tablespoon',
  tbl: 'tablespoon',
  tbs: 'tablespoon',
  oz: 'ounce',
  'fl oz': 'fluid ounce',
  floz: 'fluid ounce',
  lb: 'pound',
  lbs: 'pound',
  '#': 'pound',
  g: 'gram',
  gr: 'gram',
  gm: 'gram',
  kg: 'kilogram',
  kgs: 'kilogram',
  ml: 'milliliter',
  l: 'liter',
  lt: 'liter',
  litre: 'liter',
  cup: 'cup',
  cups: 'cup',
  c: 'cup',
  pint: 'pint',
  pints: 'pint',
  pt: 'pint',
  quart: 'quart',
  quarts: 'quart',
  qt: 'quart',
  gallon: 'gallon',
  gallons: 'gallon',
  gal: 'gallon',
  pinch: 'pinch',
  dash: 'dash',
  clove: 'clove',
  cloves: 'clove',
  slice: 'slice',
  slices: 'slice',
  can: 'can',
  cans: 'can',
  package: 'package',
  packages: 'package',
  pkg: 'package',
  packet: 'packet',
  bunch: 'bunch',
  sprig: 'sprig',
  stick: 'stick',
  sticks: 'stick',
  piece: 'piece',
  pieces: 'piece',
};

const NAME_ONLY_UNITS = new Set([
  'bunch',
  'can',
  'clove',
  'dash',
  'package',
  'packet',
  'piece',
  'pinch',
  'slice',
  'sprig',
  'stick',
]);

const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join('');
const UNICODE_CLASS = `[${FRACTION_CHARS}]`;
const AMOUNT_PATTERN =
  '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/' +
  '\\d+|\\d+(?:[.,]\\d+)?|\\d+\\s*' +
  UNICODE_CLASS +
  '+(?:\\s*\\/\\s*\\d+)?|' +
  UNICODE_CLASS +
  '+)';
const RANGE_SPLIT = new RegExp(
  `^(${AMOUNT_PATTERN})\\s*(?:-|\\u2013|\\u2014|to)\\s*(${AMOUNT_PATTERN})\\s+(.+)$`,
  'i',
);

function normalizeUnicodeFractions(text: string): string {
  let out = '';
  for (const char of text) {
    out += UNICODE_FRACTIONS[char] ?? char;
  }
  return out
    .replace(/(\d)\s*(\d+\/\d+)/g, '$1 $2')
    .replace(/(\d)\s*\/\s*(\d)/g, '$1/$2')
    .replace(/\s+/g, ' ');
}

function parseNumber(raw: string): number | null {
  const spaced = normalizeUnicodeFractions(raw.trim());
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(spaced);
  if (mixed) {
    const whole = Number(mixed[1]);
    const numerator = Number(mixed[2]);
    const denominator = Number(mixed[3]);
    if (denominator === 0) return null;
    return whole + numerator / denominator;
  }
  const cleaned = spaced.replace(',', '.').replace(/\s+/g, '');
  const fraction = /^(\d+)\/(\d+)$/.exec(cleaned);
  if (fraction) {
    const numerator = Number(fraction[1]);
    const denominator = Number(fraction[2]);
    if (denominator === 0) return null;
    return numerator / denominator;
  }
  const value = Number(cleaned);
  return Number.isFinite(value) && cleaned.length > 0 ? value : null;
}

function normalizeUnit(unit: string): string {
  const key = unit.toLowerCase().replace(/\./g, '').trim();
  return UNIT_ALIASES[key] ?? UNIT_ALIASES[unit.toLowerCase().trim()] ?? key;
}

function isUnitToken(token: string): boolean {
  const key = token.toLowerCase().replace(/\./g, '').trim();
  return UNIT_ALIASES[key] !== undefined || NAME_ONLY_UNITS.has(key);
}

function splitNote(namePart: string): { name: string; note: string | null } {
  const match = /,(?!\d)/.exec(namePart);
  if (!match) {
    return { name: namePart.trim(), note: null };
  }
  const name = namePart.slice(0, match.index).trim();
  const note = namePart.slice(match.index + 1).trim();
  return { name, note: note.length > 0 ? note : null };
}

function withNotes(note: string | null, extra: string | null): string | null {
  return (
    [note, extra]
      .filter((entry): entry is string => entry !== null && entry.length > 0)
      .join(', ') || null
  );
}

export function parseIngredientLine(original: string): ParsedIngredientLine {
  const trimmed = original.trim().replace(/\s+/g, ' ');
  const { name: body, note } = splitNote(trimmed);

  if (/^(salt|pepper|sugar|water)\s+to\s+taste$/i.test(body)) {
    return {
      original: trimmed,
      quantity: { kind: 'none' },
      unit: null,
      name: body,
      note: note ?? 'to taste',
    };
  }

  const normalizedBody = normalizeUnicodeFractions(body);
  const range = RANGE_SPLIT.exec(normalizedBody);
  if (range) {
    const from = parseNumber(range[1] ?? '');
    const to = parseNumber(range[2] ?? '');
    const rest = (range[3] ?? '').trim();
    if (from !== null && to !== null && rest.length > 0) {
      const split = splitNote(rest);
      return {
        original: trimmed,
        quantity: { kind: 'range', from, to },
        unit: null,
        name: split.name,
        note: withNotes(split.note, note),
      };
    }
  }

  const amountUnit = new RegExp(`^(${AMOUNT_PATTERN})\\s+(\\S+)\\s+(.+)$`).exec(normalizedBody);
  if (amountUnit) {
    const amount = parseNumber(amountUnit[1] ?? '');
    const unitToken = amountUnit[2] ?? '';
    const rest = (amountUnit[3] ?? '').trim();
    if (amount !== null && rest.length > 0 && isUnitToken(unitToken)) {
      const split = splitNote(rest);
      return {
        original: trimmed,
        quantity: { kind: 'exact', amount },
        unit: normalizeUnit(unitToken),
        name: split.name,
        note: withNotes(split.note, note),
      };
    }
  }

  const leading = new RegExp(`^(${AMOUNT_PATTERN})\\s+(.+)$`).exec(normalizedBody);
  if (leading) {
    const amount = parseNumber(leading[1] ?? '');
    const rest = (leading[2] ?? '').trim();
    if (amount !== null && rest.length > 0) {
      const split = splitNote(rest);
      return {
        original: trimmed,
        quantity: { kind: 'exact', amount },
        unit: null,
        name: split.name,
        note: withNotes(split.note, note),
      };
    }
  }

  return {
    original: trimmed,
    quantity: { kind: 'none' },
    unit: null,
    name: body.length > 0 ? body : trimmed,
    note,
  };
}

export function normalizeUnitName(unit: string): string {
  return normalizeUnit(unit);
}
