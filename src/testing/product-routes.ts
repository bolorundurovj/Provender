import add from '../../test/fixtures/grocy/4.7.1/booking-add.json';
import created from '../../test/fixtures/grocy/4.7.1/object-create.json';
import updated from '../../test/fixtures/grocy/4.7.1/object-update.json';
import groupsFixture from '../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import productsFixture from '../../test/fixtures/grocy/4.7.1/objects-products.json';
import unitsFixture from '../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import locationsFixture from '../../test/fixtures/grocy/4.7.1/objects-locations.json';
import storesFixture from '../../test/fixtures/grocy/4.7.1/objects-shopping-locations.json';
import details from '../../test/fixtures/grocy/4.7.1/stock-product-details-out-of-stock.json';
import { type HttpOutcome } from '../app/platform/http/http-port';
import { RoutedHttpPort, recordedOutcome } from './fixtures';

export const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

export const productFixture = productsFixture.response.body[2] ?? { name: '' };

// Grocy routes behind the product form: lists, the product being edited (id 3), creating
// product 7 and purchasing it.
export function productRoutes(): RoutedHttpPort {
  return new RoutedHttpPort([
    [/GET .*objects\/product_groups/, () => recordedOutcome(groupsFixture)],
    [/GET .*objects\/locations/, () => recordedOutcome(locationsFixture)],
    [/GET .*objects\/quantity_units/, () => recordedOutcome(unitsFixture)],
    [/GET .*objects\/shopping_locations/, () => recordedOutcome(storesFixture)],
    [/GET .*objects\/products\/\d+$/, () => json(productFixture)],
    [/GET .*objects\/products/, () => recordedOutcome(productsFixture)],
    [/GET .*objects\/product_barcodes/, () => json([])],
    [/GET .*objects\/stock_log/, () => json([])],
    [/POST .*objects\/products$/, () => json({ created_object_id: '7' })],
    [/POST .*objects\/product_barcodes$/, () => recordedOutcome(created)],
    [/PUT .*objects\/products\/\d+$/, () => recordedOutcome(updated)],
    [/PUT .*objects\/product_barcodes\/\d+$/, () => recordedOutcome(updated)],
    [/GET .*stock\/products\/\d+$/, () => recordedOutcome(details)],
    [/POST .*stock\/products\/7\/add$/, () => recordedOutcome(add)],
  ]);
}
