import { TestBed } from '@angular/core/testing';
import duplicate from '../../../../test/fixtures/grocy/4.7.1/error-duplicate-name.json';
import created from '../../../../test/fixtures/grocy/4.7.1/object-create.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-create-object.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { CreateAdapters } from './create-adapters';

describe('CreateAdapters', () => {
  let http: FakeHttpPort;
  let adapters: CreateAdapters;

  beforeEach(() => {
    http = new FakeHttpPort();
    TestBed.configureTestingModule({
      providers: [
        { provide: HTTP_PORT, useValue: http },
        {
          provide: CONNECTION_SOURCE,
          useValue: {
            current: () =>
              Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
          },
        },
      ],
    });
    adapters = TestBed.inject(CreateAdapters);
  });

  it('creates a product group with the recorded request and returns its id', async () => {
    http.respond(recordedOutcome(created));
    const group = adapters.for('group');
    expect(group).toMatchObject({ noun: 'Product group', plural: false, freezer: false });
    expect(await group.create({ name: ' Probe group ' })).toEqual({
      ok: true,
      id: 4,
      name: 'Probe group',
    });
    expect(http.lastRequest.url).toBe('/api/objects/product_groups');
    expect(http.lastRequest.body).toEqual({ type: 'json', value: created.request.body });
  });

  it('explains a duplicate name and a missing permission', async () => {
    http.respond(recordedOutcome(duplicate), recordedOutcome(restricted));
    const group = adapters.for('group');
    expect(await group.create({ name: 'Dairy' })).toEqual({
      ok: false,
      message: 'A product group named “Dairy” already exists.',
    });
    expect(await group.create({ name: 'Reader group' })).toEqual({
      ok: false,
      message: 'Permission missing: MASTER_DATA_EDIT',
    });
  });

  it('sends the freezer flag, the plural name and plain names for the other entities', async () => {
    const id = {
      kind: 'response' as const,
      response: { status: 200, contentType: 'application/json', body: '{"created_object_id":"9"}' },
    };
    http.respond(id, id, id, id, { kind: 'network' });
    await adapters.for('location').create({ name: 'Garage freezer', freezer: true });
    await adapters.for('unit').create({ name: 'Jar' });
    await adapters.for('store').create({ name: 'Weekly market' });
    await adapters.for('list').create({ name: 'Hardware store' });
    expect(http.requests.map((r) => [r.url, r.body])).toEqual([
      [
        '/api/objects/locations',
        { type: 'json', value: { name: 'Garage freezer', is_freezer: 1 } },
      ],
      [
        '/api/objects/quantity_units',
        { type: 'json', value: { name: 'Jar', name_plural: 'Jars' } },
      ],
      ['/api/objects/shopping_locations', { type: 'json', value: { name: 'Weekly market' } }],
      ['/api/objects/shopping_lists', { type: 'json', value: { name: 'Hardware store' } }],
    ]);
    expect(await adapters.for('location').create({ name: 'Shed' })).toEqual({
      ok: false,
      message: 'Location “Shed” was not created (Network).',
    });
  });
});
