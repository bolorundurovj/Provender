import { Injectable, inject } from '@angular/core';
import * as v from 'valibot';
import { Api } from '../../api/core/api.service';
import { type ApiError } from '../../api/core/api-error';
import { products } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import { getStockLog } from '../../api/grocy/stock';
import { type StockLogEntry, type StockTransactionType } from '../../api/grocy/stock.models';
import { getCurrentUser } from '../../api/grocy/user';
import { localIsoDate } from '../clock/clock';
import { formatAmount, type UnitName } from './format';
import { StockStore } from './stock.store';

export type JournalKind = 'purchase' | 'consume' | 'spoiled' | 'opened' | 'transfer' | 'inventory';

export interface JournalEntry {
  readonly transactionId: string;
  readonly kind: JournalKind;
  readonly productId: number;
  readonly title: string;
  readonly meta: string;
  readonly undone: boolean;
  readonly canUndo: boolean;
}

export interface JournalNames {
  readonly products: ReadonlyMap<number, { name: string; unitId: number }>;
  readonly units: ReadonlyMap<number, UnitName>;
  readonly users: ReadonlyMap<number, string>;
  readonly locations?: ReadonlyMap<number, string>;
}

const TYPE_KINDS: Readonly<Partial<Record<StockTransactionType, JournalKind>>> = {
  purchase: 'purchase',
  consume: 'consume',
  'product-opened': 'opened',
  transfer_from: 'transfer',
  'inventory-correction': 'inventory',
  'self-production': 'purchase',
};

const KIND_LABELS: Readonly<Record<JournalKind, string>> = {
  purchase: 'Purchase',
  consume: 'Consume',
  spoiled: 'Consume (spoiled)',
  opened: 'Product opened',
  transfer: 'Transfer',
  inventory: 'Inventory correction',
};

function when(timestamp: string, now: Date): string {
  const [date = '', time = ''] = timestamp.split(' ');
  const today = localIsoDate(now);
  const yesterday = localIsoDate(new Date(now.getTime() - 86_400_000));
  const clock = time.slice(0, 5);
  if (date === today) return `Today, ${clock}`;
  if (date === yesterday) return `Yesterday, ${clock}`;
  const day = new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${day} ${clock}`;
}

export function journalEntries(
  rows: readonly StockLogEntry[],
  names: JournalNames,
  now: Date,
): readonly JournalEntry[] {
  const transactions = new Map<string, StockLogEntry[]>();
  const destinations = new Map<string, number>();
  for (const row of rows) {
    if (row.type === 'transfer_to' && row.locationId !== null) {
      destinations.set(row.transactionId, row.locationId);
    }
  }
  for (const row of [...rows].sort((a, b) => b.id - a.id)) {
    if (TYPE_KINDS[row.type]) {
      transactions.set(row.transactionId, [...(transactions.get(row.transactionId) ?? []), row]);
    }
  }
  const entries = [...transactions.values()].flatMap((group) => {
    const first = group[0];
    const typeKind = first ? TYPE_KINDS[first.type] : undefined;
    if (!first || !typeKind) {
      return [];
    }
    const amount = group.reduce((sum, row) => sum + row.amount, 0);
    const product = names.products.get(first.productId);
    const unit = product ? names.units.get(product.unitId) : undefined;
    const kind = typeKind === 'consume' && first.spoiled ? 'spoiled' : typeKind;
    const what = product ? ` · ${formatAmount(Math.abs(amount), unit)} of ${product.name}` : '';
    const user = names.users.get(first.userId) ?? `User ${String(first.userId)}`;
    const change =
      first.type === 'inventory-correction' ? (amount > 0 ? ' · added' : ' · removed') : '';
    const from = first.locationId === null ? undefined : names.locations?.get(first.locationId);
    const destination = destinations.get(first.transactionId);
    const to = destination === undefined ? undefined : names.locations?.get(destination);
    const route = kind === 'transfer' && from && to ? ` · ${from} to ${to}` : '';
    return [
      {
        transactionId: first.transactionId,
        productId: first.productId,
        kind,
        title: `${KIND_LABELS[kind]}${what}`,
        meta: `${when(first.createdAt, now)} · ${user}${change}${route}`,
        undone: first.undone,
        canUndo: false,
      },
    ];
  });
  const latest = entries.findIndex((entry) => !entry.undone);
  return entries.map((entry, index) => (index === latest ? { ...entry, canUndo: true } : entry));
}

const usersSchema = v.array(
  v.object({ id: v.number(), username: v.string(), display_name: v.nullable(v.string()) }),
);

export interface JournalPage {
  readonly rows: readonly StockLogEntry[];
  readonly names: JournalNames;
}

export interface JournalQuery {
  readonly limit: number;
  readonly offset?: number;
  readonly productId?: number;
}

@Injectable({ providedIn: 'root' })
export class JournalReader {
  private readonly api = inject(Api);
  private readonly stock = inject(StockStore);

  async read(
    limit: number,
    units: ReadonlyMap<number, UnitName>,
    now: Date,
    productId?: number,
  ): Promise<{ ok: true; value: readonly JournalEntry[] } | { ok: false; error: ApiError }> {
    const page = await this.load(
      productId === undefined ? { limit: limit * 4 } : { limit: limit * 4, productId },
      units,
    );
    if (!page.ok) {
      return page;
    }
    return {
      ok: true,
      value: journalEntries(page.value.rows, page.value.names, now).slice(0, limit),
    };
  }

  // One page of raw stock log rows with the names to describe them; callers that page through
  // the log keep the rows and describe them together so a transaction is never split.
  async load(
    query: JournalQuery,
    units: ReadonlyMap<number, UnitName>,
  ): Promise<{ ok: true; value: JournalPage } | { ok: false; error: ApiError }> {
    const [log, productList, users, current] = await Promise.all([
      this.api.request(
        getStockLog({
          limit: query.limit,
          offset: query.offset ?? 0,
          ...(query.productId === undefined ? {} : { productId: query.productId }),
        }),
      ),
      this.api.request(listObjects(products)),
      this.api.request({
        service: 'grocy',
        method: 'GET',
        path: 'users',
        schema: usersSchema,
      }),
      this.api.request(getCurrentUser()),
    ]);
    if (!log.ok) {
      return log;
    }
    const userNames = new Map<number, string>();
    if (users.ok) {
      for (const user of users.value) {
        userNames.set(user.id, user.display_name ?? user.username);
      }
    } else if (current.ok) {
      userNames.set(current.value.id, current.value.displayName);
    }
    const names: JournalNames = {
      products: new Map(
        (productList.ok ? productList.value : []).map((product) => [
          product.id,
          { name: product.name, unitId: product.quantityUnitStockId },
        ]),
      ),
      units,
      users: userNames,
      locations: this.stock.locations(),
    };
    const rows =
      query.productId === undefined
        ? log.value
        : log.value.filter((row) => row.productId === query.productId);
    return { ok: true, value: { rows, names } };
  }
}
