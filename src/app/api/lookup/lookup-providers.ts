import * as v from 'valibot';
import type { ExternalProduct } from '../grocy/stock.models';

export type LookupProviderId =
  | 'open-food-facts'
  | 'open-products-facts'
  | 'open-beauty-facts'
  | 'open-pet-food-facts'
  | 'upc-item-db';

export type LookupProviderKind = 'open-facts' | 'upc-item-db';

export interface LookupProviderDefinition {
  readonly id: LookupProviderId;
  readonly name: string;
  readonly description: string;
  readonly host: string;
  readonly kind: LookupProviderKind;
  readonly defaultEnabled: boolean;
  readonly supportsWeb: boolean;
  readonly note?: string;
}

const OPEN_FACTS_FIELDS =
  'code,product_name,product_name_en,generic_name,generic_name_en,brands,image_front_url,image_url';

export const BARCODE_LOOKUP_PROVIDERS: readonly LookupProviderDefinition[] = [
  {
    id: 'open-food-facts',
    name: 'Open Food Facts',
    description: 'Groceries, snacks and beverages',
    host: 'world.openfoodfacts.org',
    kind: 'open-facts',
    defaultEnabled: true,
    supportsWeb: true,
    note: 'Skipped automatically when Grocy already checked Open Food Facts.',
  },
  {
    id: 'open-products-facts',
    name: 'Open Products Facts',
    description: 'Household, cleaning and paper goods',
    host: 'world.openproductsfacts.org',
    kind: 'open-facts',
    defaultEnabled: true,
    supportsWeb: true,
  },
  {
    id: 'open-beauty-facts',
    name: 'Open Beauty Facts',
    description: 'Toiletries, cosmetics and personal care',
    host: 'world.openbeautyfacts.org',
    kind: 'open-facts',
    defaultEnabled: true,
    supportsWeb: true,
  },
  {
    id: 'open-pet-food-facts',
    name: 'Open Pet Food Facts',
    description: 'Cat, dog, bird and small-pet food',
    host: 'world.openpetfoodfacts.org',
    kind: 'open-facts',
    defaultEnabled: false,
    supportsWeb: true,
  },
  {
    id: 'upc-item-db',
    name: 'UPCitemdb',
    description: 'General retail fallback (100 lookups/day free tier)',
    host: 'api.upcitemdb.com',
    kind: 'upc-item-db',
    defaultEnabled: true,
    supportsWeb: false,
    note: 'Android only (blocked by browser CORS on web).',
  },
];

const PROVIDER_IDS = new Set<string>(BARCODE_LOOKUP_PROVIDERS.map((provider) => provider.id));

export function isLookupProviderId(value: unknown): value is LookupProviderId {
  return typeof value === 'string' && PROVIDER_IDS.has(value);
}

export function buildLookupUrl(provider: LookupProviderDefinition, barcode: string): string {
  const encoded = encodeURIComponent(barcode);
  if (provider.kind === 'upc-item-db') {
    return `https://${provider.host}/prod/trial/lookup?upc=${encoded}`;
  }
  return `https://${provider.host}/api/v2/product/${encoded}.json?fields=${OPEN_FACTS_FIELDS}`;
}

const optionalText = v.optional(v.nullable(v.string()), null);

const openFactsSchema = v.object({
  status: v.optional(v.number(), 0),
  product: v.optional(
    v.nullable(
      v.object({
        product_name: optionalText,
        product_name_en: optionalText,
        generic_name: optionalText,
        generic_name_en: optionalText,
        image_front_url: optionalText,
        image_url: optionalText,
      }),
    ),
    null,
  ),
});

const upcItemDbSchema = v.object({
  code: v.optional(v.string(), ''),
  items: v.optional(
    v.array(
      v.object({
        title: optionalText,
        images: v.optional(v.array(v.string()), []),
      }),
    ),
    [],
  ),
});

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function httpsUrl(value: string | null | undefined): string | null {
  const trimmed = nonEmpty(value);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function parseLookupResponse(
  provider: LookupProviderDefinition,
  barcode: string,
  raw: unknown,
): ExternalProduct | null {
  if (provider.kind === 'upc-item-db') {
    const parsed = v.safeParse(upcItemDbSchema, raw);
    if (!parsed.success || parsed.output.code !== 'OK') return null;
    const item = parsed.output.items[0];
    const name = nonEmpty(item?.title);
    if (!name) return null;
    const imageUrl = item?.images.map(httpsUrl).find((url) => url !== null) ?? null;
    return {
      name,
      barcode,
      locationId: null,
      quantityUnitPurchaseId: null,
      quantityUnitStockId: null,
      imageUrl,
    };
  }
  const parsed = v.safeParse(openFactsSchema, raw);
  if (!parsed.success || parsed.output.status !== 1 || !parsed.output.product) return null;
  const p = parsed.output.product;
  const name =
    nonEmpty(p.product_name) ??
    nonEmpty(p.product_name_en) ??
    nonEmpty(p.generic_name) ??
    nonEmpty(p.generic_name_en);
  if (!name) return null;
  return {
    name,
    barcode,
    locationId: null,
    quantityUnitPurchaseId: null,
    quantityUnitStockId: null,
    imageUrl: httpsUrl(p.image_front_url) ?? httpsUrl(p.image_url),
  };
}
