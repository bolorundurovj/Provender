import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ApiRequest } from '../../api/core/api-client';
import { type ApiError } from '../../api/core/api-error';
import {
  locations,
  productGroups,
  quantityUnits,
  shoppingLists,
  stores,
} from '../../api/grocy/master-data';
import { createObject } from '../../api/grocy/objects';

export type CreatableEntity = 'location' | 'store' | 'group' | 'unit' | 'list';

interface CreateRequest {
  readonly name: string;
  readonly plural?: string;
  readonly freezer?: boolean;
}

type Created = { ok: true; id: number; name: string } | { ok: false; message: string };

// Matches the create dialog's adapter shape (src/app/ui/create) without core depending on ui.
export interface EntityAdapter {
  readonly noun: string;
  readonly title: string;
  readonly description: string;
  readonly placeholder: string;
  readonly plural: boolean;
  readonly freezer: boolean;
  create(input: CreateRequest): Promise<Created>;
}

const TEXTS: Readonly<
  Record<CreatableEntity, { noun: string; title: string; description: string; placeholder: string }>
> = {
  location: {
    noun: 'Location',
    title: 'New location',
    description: 'It will be selected in the form you were filling in.',
    placeholder: 'e.g. Garage freezer',
  },
  store: {
    noun: 'Store',
    title: 'New store',
    description: 'It will be selected in the form you were filling in.',
    placeholder: 'e.g. Weekly market',
  },
  group: {
    noun: 'Product group',
    title: 'New product group',
    description: 'It will be selected for this product.',
    placeholder: 'e.g. Fermented foods',
  },
  unit: {
    noun: 'Quantity unit',
    title: 'New quantity unit',
    description: 'It will be selected for this product.',
    placeholder: 'e.g. Jar',
  },
  list: {
    noun: 'Shopping list',
    title: 'New shopping list',
    description: 'Items can then be added to it.',
    placeholder: 'e.g. Hardware store',
  },
};

function failure(error: ApiError, noun: string, name: string): string {
  if (error.kind === 'Validation' && /UNIQUE constraint/i.test(error.message)) {
    return `A ${noun.toLocaleLowerCase()} named “${name}” already exists.`;
  }
  if ('message' in error && error.message) {
    return error.message;
  }
  return `${noun} “${name}” was not created (${error.kind}).`;
}

@Injectable({ providedIn: 'root' })
export class CreateAdapters {
  private readonly api = inject(Api);

  for(entity: CreatableEntity): EntityAdapter {
    const texts = TEXTS[entity];
    return {
      ...texts,
      plural: entity === 'unit',
      freezer: entity === 'location',
      create: async (input) => {
        const name = input.name.trim();
        const result = await this.api.request(this.request(entity, { ...input, name }));
        return result.ok
          ? { ok: true, id: result.value, name }
          : { ok: false, message: failure(result.error, texts.noun, name) };
      },
    };
  }

  private request(entity: CreatableEntity, input: CreateRequest): ApiRequest<number> {
    switch (entity) {
      case 'location':
        return createObject(locations, { name: input.name, isFreezer: input.freezer ?? false });
      case 'store':
        return createObject(stores, { name: input.name });
      case 'group':
        return createObject(productGroups, { name: input.name });
      case 'unit':
        return createObject(quantityUnits, {
          name: input.name,
          namePlural: input.plural ?? `${input.name}s`,
        });
      case 'list':
        return createObject(shoppingLists, { name: input.name });
    }
  }
}
