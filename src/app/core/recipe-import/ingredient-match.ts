import type { ParsedIngredientLine } from '../../api/recipe-import/ingredient-line';

export interface MatchProduct {
  readonly id: number;
  readonly name: string;
  readonly quantityUnitStockId: number;
}

export interface MatchUnit {
  readonly id: number;
  readonly name: string;
}

export interface MatchConversion {
  readonly fromUnitId: number;
  readonly toUnitId: number;
  readonly factor: number;
  readonly productId: number | null;
}

export interface RememberedMapping {
  readonly lineKey: string;
  readonly productId: number;
  readonly unitId: number | null;
}

export type MatchAction = 'match' | 'note' | 'skip';

export interface IngredientMatch {
  readonly line: ParsedIngredientLine;
  readonly action: MatchAction;
  readonly productId: number | null;
  readonly productName: string | null;
  readonly unitId: number | null;
  readonly unitName: string | null;
  readonly amount: number | null;
  readonly note: string | null;
  readonly status: 'matched' | 'unit-confirmed' | 'needs-attention';
  readonly issue: 'unit-missing' | 'unit-incompatible' | 'amount-missing' | 'no-product' | null;
  readonly suggestions: readonly MatchProduct[];
}

export function lineKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function findConversion(
  conversions: readonly MatchConversion[],
  fromUnitId: number,
  toUnitId: number,
  productId: number | null,
): MatchConversion | null {
  if (fromUnitId === toUnitId) {
    return { fromUnitId, toUnitId, factor: 1, productId: null };
  }
  return (
    conversions.find(
      (row) =>
        row.fromUnitId === fromUnitId &&
        row.toUnitId === toUnitId &&
        (productId === null || row.productId === null || row.productId === productId),
    ) ?? null
  );
}

function exactProduct(products: readonly MatchProduct[], name: string): MatchProduct | null {
  const key = lineKey(name);
  const direct = products.find((product) => lineKey(product.name) === key);
  if (direct) return direct;
  return (
    products.find((product) => {
      const productKey = lineKey(product.name);
      return (
        productKey.length > 0 &&
        (key.startsWith(productKey + ' ') || key.endsWith(' ' + productKey))
      );
    }) ?? null
  );
}

function approximate(
  products: readonly MatchProduct[],
  name: string,
  excludeId: number | null,
): MatchProduct[] {
  const key = lineKey(name);
  if (key.length < 3) return [];
  const tokens = key.split(' ').filter((token) => token.length >= 3);
  return products
    .filter((product) => product.id !== excludeId)
    .map((product) => {
      const productKey = lineKey(product.name);
      const productTokens = productKey.split(' ').filter((token) => token.length >= 3);
      const shared = tokens.filter((token) =>
        productTokens.some(
          (other) => other === token || other.startsWith(token) || token.startsWith(other),
        ),
      );
      const score =
        shared.length * 2 + (productKey.includes(key) || key.includes(productKey) ? 1 : 0);
      return { product, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((row) => row.product);
}

function unitIdForName(units: readonly MatchUnit[], unit: string | null): number | null {
  if (!unit) return null;
  const key = lineKey(unit);
  return units.find((row) => lineKey(row.name) === key)?.id ?? null;
}

export function matchIngredientLine(
  line: ParsedIngredientLine,
  options: {
    readonly products: readonly MatchProduct[];
    readonly units: readonly MatchUnit[];
    readonly conversions: readonly MatchConversion[];
    readonly remembered: readonly RememberedMapping[];
  },
): IngredientMatch {
  const key = lineKey(line.name);
  const remembered = options.remembered.find((row) => row.lineKey === key) ?? null;
  const rememberedProduct = remembered
    ? (options.products.find((row) => row.id === remembered.productId) ?? null)
    : null;
  const product = rememberedProduct ?? exactProduct(options.products, line.name);
  const suggestions = approximate(options.products, line.name, product?.id ?? null);

  if (line.quantity.kind === 'range') {
    return {
      line,
      action: 'match',
      productId: product?.id ?? null,
      productName: product?.name ?? null,
      unitId: null,
      unitName: line.unit,
      amount: null,
      note: line.note,
      status: 'needs-attention',
      issue: 'amount-missing',
      suggestions,
    };
  }

  if (line.quantity.kind === 'none' && !product) {
    return {
      line,
      action: 'note',
      productId: null,
      productName: null,
      unitId: null,
      unitName: null,
      amount: null,
      note: line.note ?? line.name,
      status: 'needs-attention',
      issue: 'no-product',
      suggestions,
    };
  }

  if (!product) {
    return {
      line,
      action: 'match',
      productId: null,
      productName: null,
      unitId: unitIdForName(options.units, line.unit),
      unitName: line.unit,
      amount: line.quantity.kind === 'exact' ? line.quantity.amount : null,
      note: line.note,
      status: 'needs-attention',
      issue: 'no-product',
      suggestions,
    };
  }

  const rememberedUnitId = remembered?.unitId ?? null;
  const parsedUnitId = unitIdForName(options.units, line.unit);
  const unitId = rememberedUnitId ?? parsedUnitId;
  const stockUnitId = product.quantityUnitStockId;
  const amount = line.quantity.kind === 'exact' ? line.quantity.amount : null;

  if (line.quantity.kind === 'none') {
    return {
      line,
      action: 'match',
      productId: product.id,
      productName: product.name,
      unitId: stockUnitId,
      unitName: options.units.find((row) => row.id === stockUnitId)?.name ?? null,
      amount: null,
      note: line.note ?? line.name,
      status: 'needs-attention',
      issue: 'amount-missing',
      suggestions,
    };
  }

  if (unitId === null) {
    return {
      line,
      action: 'match',
      productId: product.id,
      productName: product.name,
      unitId: stockUnitId,
      unitName: options.units.find((row) => row.id === stockUnitId)?.name ?? null,
      amount,
      note: line.note,
      status: 'matched',
      issue: null,
      suggestions,
    };
  }

  const conversion = findConversion(options.conversions, unitId, stockUnitId, product.id);
  if (!conversion) {
    return {
      line,
      action: 'match',
      productId: product.id,
      productName: product.name,
      unitId,
      unitName: line.unit,
      amount,
      note: line.note,
      status: 'needs-attention',
      issue: 'unit-incompatible',
      suggestions,
    };
  }

  return {
    line,
    action: 'match',
    productId: product.id,
    productName: product.name,
    unitId,
    unitName: line.unit,
    amount,
    note: line.note,
    status: 'unit-confirmed',
    issue: null,
    suggestions,
  };
}

export function matchAll(
  lines: readonly ParsedIngredientLine[],
  options: {
    readonly products: readonly MatchProduct[];
    readonly units: readonly MatchUnit[];
    readonly conversions: readonly MatchConversion[];
    readonly remembered: readonly RememberedMapping[];
  },
): IngredientMatch[] {
  return lines.map((line) => matchIngredientLine(line, options));
}
