import * as v from 'valibot';
import { type ApiRequest } from '../core/api-client';
import { id, nullableText } from './schema-helpers';

export interface CurrentUser {
  readonly id: number;
  readonly username: string;
  readonly displayName: string;
}

export const DEFAULT_DUE_SOON_DAYS = 5;
export const DUE_SOON_DAYS_SETTING = 'stock_due_soon_days';

const numberSetting = v.union([v.number(), v.pipe(v.string(), v.decimal(), v.transform(Number))]);

export interface UserSettings {
  readonly dueSoonDays: number;
  readonly defaultConsumeAmount: number;
  readonly useQuickConsumeAmount: boolean;
  readonly decimalPlacesAmounts: number;
  readonly decimalPlacesPrices: number;
}

const currentUserSchema = v.pipe(
  v.tuple([v.object({ id, username: v.string(), display_name: nullableText })]),
  v.transform(([user]): CurrentUser => ({
    id: user.id,
    username: user.username,
    displayName: user.display_name ?? user.username,
  })),
);

const booleanSetting = v.union([
  v.boolean(),
  v.pipe(
    v.picklist(['0', '1', 0, 1]),
    v.transform((value) => value === '1' || value === 1),
  ),
]);

const userSettingsSchema = v.pipe(
  v.object({
    stock_due_soon_days: numberSetting,
    stock_default_consume_amount: numberSetting,
    stock_default_consume_amount_use_quick_consume_amount: booleanSetting,
    stock_decimal_places_amounts: numberSetting,
    stock_decimal_places_prices_display: numberSetting,
  }),
  v.transform((settings): UserSettings => ({
    dueSoonDays: settings.stock_due_soon_days,
    defaultConsumeAmount: settings.stock_default_consume_amount,
    useQuickConsumeAmount: settings.stock_default_consume_amount_use_quick_consume_amount,
    decimalPlacesAmounts: settings.stock_decimal_places_amounts,
    decimalPlacesPrices: settings.stock_decimal_places_prices_display,
  })),
);

export function getCurrentUser(): ApiRequest<CurrentUser> {
  return { service: 'grocy', method: 'GET', path: 'user', schema: currentUserSchema };
}

export function getUserSettings(): ApiRequest<UserSettings> {
  return { service: 'grocy', method: 'GET', path: 'user/settings', schema: userSettingsSchema };
}

export function getDueSoonDays(): ApiRequest<number> {
  return {
    service: 'grocy',
    method: 'GET',
    path: `user/settings/${DUE_SOON_DAYS_SETTING}`,
    schema: v.pipe(
      v.object({ value: v.nullable(numberSetting) }),
      v.transform((setting) => setting.value ?? DEFAULT_DUE_SOON_DAYS),
    ),
  };
}

export function setDueSoonDays(days: number): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'PUT',
    path: `user/settings/${DUE_SOON_DAYS_SETTING}`,
    body: { type: 'json', value: { value: days } },
    schema: v.null(),
  };
}
