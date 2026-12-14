import { TestBed } from '@angular/core/testing';
import offFound from '../../../../test/fixtures/lookup/off-found.json';
import opfFound from '../../../../test/fixtures/lookup/opf-found.json';
import opfNotFound from '../../../../test/fixtures/lookup/opf-not-found.json';
import obfFound from '../../../../test/fixtures/lookup/obf-found.json';
import opffFound from '../../../../test/fixtures/lookup/opff-found.json';
import upcFound from '../../../../test/fixtures/lookup/upcitemdb-found.json';
import upcNotFound from '../../../../test/fixtures/lookup/upcitemdb-not-found.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { ExternalLookupClient } from './external-lookup.client';
import {
  BARCODE_LOOKUP_PROVIDERS,
  type LookupProviderDefinition,
  type LookupProviderId,
  isLookupProviderId,
  parseLookupResponse,
} from './lookup-providers';

function providerById(id: LookupProviderId): LookupProviderDefinition {
  const found = BARCODE_LOOKUP_PROVIDERS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown provider ${id}`);
  return found;
}

function setup(platform: UiPlatform = 'web') {
  const http = new FakeHttpPort();
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      { provide: UI_PLATFORM, useValue: platform },
    ],
  });
  return { http, client: TestBed.inject(ExternalLookupClient) };
}

describe('ExternalLookupClient', () => {
  it('validates provider IDs', () => {
    expect(isLookupProviderId('open-products-facts')).toBe(true);
    expect(isLookupProviderId('upc-item-db')).toBe(true);
    expect(isLookupProviderId('unknown-provider')).toBe(false);
    expect(isLookupProviderId(123)).toBe(false);
  });

  it('parses recorded Open Food Facts, OPF, OBF and OPFF responses without Grocy headers', async () => {
    const { http, client } = setup('web');
    http.respond(
      recordedOutcome(offFound),
      recordedOutcome(opfFound),
      recordedOutcome(obfFound),
      recordedOutcome(opffFound),
    );

    const off = await client.lookup(providerById('open-food-facts'), '3017624010701');
    expect(off).toEqual({
      status: 'found',
      product: {
        name: 'Nutella',
        barcode: '3017624010701',
        locationId: null,
        quantityUnitPurchaseId: null,
        quantityUnitStockId: null,
        imageUrl:
          'https://images.openfoodfacts.org/images/products/301/762/401/0701/front_en.100.400.jpg',
      },
    });
    expect(http.requests[0]?.headers).toEqual({});

    const opf = await client.lookup(providerById('open-products-facts'), '61534049');
    expect(opf.status === 'found' ? opf.product.name : null).toBe('nirvana premium water');

    const obf = await client.lookup(providerById('open-beauty-facts'), '3600550964707');
    expect(obf.status === 'found' ? obf.product.name : null).toBe('Déodorant Narta homme');
    expect(obf.status === 'found' ? obf.product.imageUrl : null).toContain('openbeautyfacts.org');

    const opff = await client.lookup(providerById('open-pet-food-facts'), '3760261440003');
    expect(opff.status === 'found' ? opff.product.name : null).toBe('La Ferme de Chasse Nuage');
  });

  it('marks UPCitemdb unsupported on web without sending a request', async () => {
    const { http, client } = setup('web');
    const result = await client.lookup(providerById('upc-item-db'), '3017624010701');
    expect(result).toEqual({ status: 'unsupported' });
    expect(http.requests).toHaveLength(0);
  });

  it('queries UPCitemdb on Android with User-Agent header and parses found and not-found payloads', async () => {
    const { http, client } = setup('android');
    http.respond(recordedOutcome(upcFound), recordedOutcome(upcNotFound));

    const found = await client.lookup(providerById('upc-item-db'), '3017624010701');
    expect(found.status).toBe('found');
    if (found.status === 'found') {
      expect(found.product.name).toContain('Ferrero Nutella');
      expect(found.product.imageUrl).toBeNull();
    }
    expect(http.requests[0]?.headers).toEqual({
      Accept: 'application/json',
      'User-Agent': 'Provender',
    });

    const missing = await client.lookup(providerById('upc-item-db'), '2999999999991');
    expect(missing).toEqual({ status: 'not-found' });
  });

  it('maps 404 to not-found and handles rate limits, network errors and invalid JSON', async () => {
    const { http, client } = setup('web');
    http.respond(
      recordedOutcome(opfNotFound),
      { kind: 'response', response: { status: 429, contentType: 'application/json', body: '{}' } },
      { kind: 'network' },
      { kind: 'response', response: { status: 200, contentType: 'text/html', body: 'not json' } },
    );
    const opf = providerById('open-products-facts');
    expect(await client.lookup(opf, '4015400557944')).toEqual({ status: 'not-found' });
    expect(await client.lookup(opf, '4015400557944')).toEqual({ status: 'error' });
    expect(await client.lookup(opf, '4015400557944')).toEqual({ status: 'error' });
    expect(await client.lookup(opf, '4015400557944')).toEqual({ status: 'error' });
  });

  it('falls back to generic_name and rejects non-HTTPS image URLs', () => {
    const opf = providerById('open-products-facts');
    expect(
      parseLookupResponse(opf, '12345', {
        status: 1,
        product: {
          product_name: '  ',
          generic_name_en: 'Dish soap',
          image_front_url: 'http://insecure.example/img.jpg',
          image_url: 'not-a-url',
        },
      }),
    ).toEqual({
      name: 'Dish soap',
      barcode: '12345',
      locationId: null,
      quantityUnitPurchaseId: null,
      quantityUnitStockId: null,
      imageUrl: null,
    });
    expect(parseLookupResponse(opf, '12345', { status: 1, product: {} })).toBeNull();
    expect(
      parseLookupResponse(providerById('upc-item-db'), '12345', {
        code: 'OK',
        items: [
          {
            title: 'Battery pack',
            images: ['http://bad.example/a.jpg', 'https://good.example/b.jpg'],
          },
        ],
      })?.imageUrl,
    ).toBe('https://good.example/b.jpg');
  });
});
