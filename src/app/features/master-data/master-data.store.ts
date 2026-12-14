import {
  householdEntity,
  type HouseholdEntity,
  type HouseholdInput,
  type HouseholdRecord,
} from '../../api/grocy/household-data';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ApiRequest } from '../../api/core/api-client';
import {
  locations,
  products,
  productGroups,
  quantityUnits,
  quantityUnitConversions,
  stores,
  type ProductRecord,
  type Location,
  type NamedRecord,
  type QuantityUnitRecord,
  type QuantityUnitConversion,
  type QuantityUnitConversionInput,
} from '../../api/grocy/master-data';
import { listObjects, createObject, updateObject, deleteObject } from '../../api/grocy/objects';
import { StockStore } from '../../core/stock/stock.store';
import { type CreateInput } from '../../ui/create/create-adapter';

export const categories = [
  { key: 'product', label: 'Products', noun: 'product', icon: 'stock' },
  { key: 'location', label: 'Locations', noun: 'location', icon: 'pin' },
  { key: 'store', label: 'Stores', noun: 'store', icon: 'cart' },
  { key: 'unit', label: 'Quantity units', noun: 'quantity unit', icon: 'units' },
  { key: 'conversion', label: 'Quantity unit conversions', noun: 'conversion', icon: 'transfer' },
  { key: 'group', label: 'Product groups', noun: 'product group', icon: 'group' },
  { key: 'chores', label: 'Chores', noun: 'chore', icon: 'chore' },
  { key: 'batteries', label: 'Batteries', noun: 'battery', icon: 'battery' },
  { key: 'task_categories', label: 'Task categories', noun: 'task category', icon: 'task' },
  { key: 'userfields', label: 'Userfields', noun: 'userfield', icon: 'edit' },
] as const;
export type Category = (typeof categories)[number]['key'];
export type NamedCategory = Exclude<Category, 'conversion' | 'product' | HouseholdEntity>;
export function extra(key: Category): key is HouseholdEntity {
  return (
    key === 'chores' || key === 'batteries' || key === 'task_categories' || key === 'userfields'
  );
}
export interface Catalog {
  product: readonly ProductRecord[];
  location: readonly Location[];
  store: readonly NamedRecord[];
  group: readonly NamedRecord[];
  unit: readonly QuantityUnitRecord[];
  conversion: readonly QuantityUnitConversion[];
}
export interface DataRow {
  record?: HouseholdRecord;
  id: number;
  label: string;
  meta: string;
  references: readonly string[];
  freezer?: boolean;
  plural?: string;
  conversion?: QuantityUnitConversion;
}
const namedEntities = {
  location: locations,
  group: productGroups,
  store: stores,
  unit: quantityUnits,
};

export function masterRows(data: Catalog, key: Exclude<Category, HouseholdEntity>): DataRow[] {
  const label = (
    rows: readonly { id: number; name: string }[],
    id: number | null,
  ): string | undefined => rows.find((r) => r.id === id)?.name;
  if (key === 'product')
    return data.product
      .map((p) => ({
        id: p.id,
        label: p.name,
        meta: [
          label(data.group, p.productGroupId),
          label(data.location, p.locationId),
          label(data.unit, p.quantityUnitStockId),
        ]
          .filter(Boolean)
          .join(' · '),
        references: [],
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  const conversionLabel = (c: QuantityUnitConversion): string => {
    const to = data.unit.find((u) => u.id === c.toUnitId);
    return (
      '1 ' +
      (label(data.unit, c.fromUnitId) ?? '—') +
      ' = ' +
      String(Number(c.factor.toPrecision(8))) +
      ' ' +
      ((c.factor === 1 ? to?.name : to?.namePlural) ?? to?.name ?? '—')
    );
  };
  if (key === 'conversion')
    return data.conversion.map((c) => ({
      id: c.id,
      label: conversionLabel(c),
      meta: label(data.product, c.productId) ?? 'All products',
      references: [],
      conversion: c,
    }));
  return data[key].map((row) => {
    const refs = data.product
      .filter((p) => {
        switch (key) {
          case 'location':
            return p.locationId === row.id;
          case 'store':
            return p.storeId === row.id;
          case 'group':
            return p.productGroupId === row.id;
          case 'unit':
            return p.quantityUnitStockId === row.id || p.quantityUnitPurchaseId === row.id;
        }
      })
      .map((p) => p.name);
    const count = String(refs.length) + ' products';
    if (key === 'unit')
      refs.push(
        ...data.conversion
          .filter((c) => c.fromUnitId === row.id || c.toUnitId === row.id)
          .map(conversionLabel),
      );
    const freezer = key === 'location' && data.location.some((l) => l.id === row.id && l.isFreezer);
    const plural = key === 'unit' ? (data.unit.find((u) => u.id === row.id)?.namePlural ?? '') : '';
    const meta =
      key === 'unit'
        ? 'Plural: ' + plural
        : key === 'location'
          ? (freezer ? 'Freezer · ' : '') + count + ' use it as default'
          : count;
    return { id: row.id, label: row.name, meta, references: refs, freezer, plural };
  });
}

@Injectable()
export class MasterDataStore {
  private readonly api = inject(Api);
  private readonly stock = inject(StockStore);
  readonly catalog = signal<Catalog | null>(null);
  readonly selected = signal<Category>('product');
  readonly loading = signal(false);
  readonly failed = signal(false);

  readonly additional = signal<Partial<Record<HouseholdEntity, readonly HouseholdRecord[]>>>({});
  async loadExtra(): Promise<void> {
    const keys = ['chores', 'batteries', 'task_categories', 'userfields'] as const;
    await Promise.all(
      keys.map(async (key) => {
        const r = await this.api.request(listObjects(householdEntity(key)));
        if (r.ok) this.additional.update((all) => ({ ...all, [key]: r.value }));
      }),
    );
  }
  count(data: Catalog, key: Category): number | string {
    return extra(key) ? (this.additional()[key]?.length ?? '\u2014') : data[key].length;
  }
  async saveRecord(
    key: HouseholdEntity,
    id: number | undefined,
    input: HouseholdInput,
  ): Promise<string | null> {
    const entity = householdEntity(key);
    return id === undefined
      ? this.write(createObject(entity, input))
      : this.write(updateObject(entity, id, input));
  }
  readonly rows = computed<DataRow[]>(() => {
    const key = this.selected();
    if (extra(key))
      return (this.additional()[key] ?? []).map((record) => ({
        id: record.id,
        label: record.caption ?? record.name,
        record,
        references: [],
        meta:
          record.entity ??
          record.period_type ??
          (record.charge_interval_days ? String(record.charge_interval_days) + ' days' : ''),
      }));
    const data = this.catalog();
    return data ? masterRows(data, key) : [];
  });
  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      const [product, location, store, unit, conversion, group] = await Promise.all([
        this.api.request(listObjects(products)),
        this.api.request(listObjects(locations)),
        this.api.request(listObjects(stores)),
        this.api.request(listObjects(quantityUnits)),
        this.api.request(listObjects(quantityUnitConversions)),
        this.api.request(listObjects(productGroups)),
      ]);
      if (product.ok && location.ok && store.ok && unit.ok && conversion.ok && group.ok) {
        this.catalog.set({
          product: product.value,
          location: location.value,
          store: store.value,
          unit: unit.value,
          conversion: conversion.value,
          group: group.value,
        });
      } else this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
  edit(key: NamedCategory, id: number, input: CreateInput): Promise<string | null> {
    const { name } = input;
    switch (key) {
      case 'location':
        return this.write(updateObject(locations, id, { name, isFreezer: input.freezer ?? false }));
      case 'unit':
        return this.write(
          updateObject(quantityUnits, id, { name, namePlural: input.plural ?? name + 's' }),
        );
      case 'store':
        return this.write(updateObject(stores, id, { name }));
      case 'group':
        return this.write(updateObject(productGroups, id, { name }));
    }
  }
  saveConversion(id: number | null, input: QuantityUnitConversionInput): Promise<string | null> {
    return id === null
      ? this.write(createObject(quantityUnitConversions, input))
      : this.write(updateObject(quantityUnitConversions, id, input));
  }
  remove(key: Exclude<Category, 'product'>, row: DataRow): Promise<string | null> {
    if (row.references.length) return Promise.resolve('Used by ' + row.references.join(', '));
    if (extra(key)) return Promise.resolve('Delete in Grocy after checking references.');
    if (key === 'conversion') return this.write(deleteObject(quantityUnitConversions, row.id));
    return this.write(deleteObject<NamedRecord, { name: string }>(namedEntities[key], row.id));
  }
  private async write<T>(request: ApiRequest<T>): Promise<string | null> {
    const result = await this.api.request(request);
    if (!result.ok)
      return 'message' in result.error && result.error.message
        ? result.error.message
        : 'Grocy rejected the change (' + result.error.kind + ').';
    void this.stock.refresh();
    return null;
  }
}
