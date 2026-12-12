import * as v from 'valibot';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import dueSoon from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import unknownSetting from '../../../../test/fixtures/grocy/4.7.1/user-setting-unknown.json';
import settings from '../../../../test/fixtures/grocy/4.7.1/user-settings.json';
import afterPut from '../../../../test/fixtures/grocy/4.7.1/user-settings-after-put.json';
import {
  DEFAULT_DUE_SOON_DAYS,
  getCurrentUser,
  getDueSoonDays,
  getUserSettings,
  setDueSoonDays,
} from './user';

describe('user contracts', () => {
  it('maps the current user and falls back to the username for the display name', () => {
    expect(v.parse(getCurrentUser().schema, user.response.body)).toEqual({
      id: 1,
      username: 'admin',
      displayName: 'admin',
    });
    const [admin] = user.response.body;
    expect(v.parse(getCurrentUser().schema, [{ ...admin, display_name: null }]).displayName).toBe(
      'admin',
    );
  });

  it('rejects a user response that is not exactly one user', () => {
    expect(v.safeParse(getCurrentUser().schema, []).success).toBe(false);
  });

  it('maps the user settings Provender uses', () => {
    expect(v.parse(getUserSettings().schema, settings.response.body)).toEqual({
      dueSoonDays: 5,
      defaultConsumeAmount: 1,
      useQuickConsumeAmount: false,
      decimalPlacesAmounts: 4,
      decimalPlacesPrices: 2,
    });
  });

  it('accepts settings that Grocy returns as strings after an update', () => {
    const stored = {
      ...settings.response.body,
      stock_due_soon_days: '7',
      stock_default_consume_amount_use_quick_consume_amount: '1',
    };
    expect(v.parse(getUserSettings().schema, stored)).toMatchObject({
      dueSoonDays: 7,
      useQuickConsumeAmount: true,
    });
  });

  it.each([
    [1, true],
    [0, false],
    ['0', false],
    [true, true],
  ])('reads the quick consume flag stored as %j', (stored, expected) => {
    const values = {
      ...settings.response.body,
      stock_default_consume_amount_use_quick_consume_amount: stored,
    };
    expect(v.parse(getUserSettings().schema, values).useQuickConsumeAmount).toBe(expected);
  });

  it('reads due soon days as a number, a string or the default', () => {
    const schema = getDueSoonDays().schema;
    expect(v.parse(schema, dueSoon.response.body)).toBe(5);
    expect(v.parse(schema, afterPut.response.body)).toBe(7);
    expect(v.parse(schema, unknownSetting.response.body)).toBe(DEFAULT_DUE_SOON_DAYS);
    expect(v.safeParse(schema, { value: 'soon' }).success).toBe(false);
  });

  it('writes due soon days', () => {
    expect(setDueSoonDays(3)).toMatchObject({
      method: 'PUT',
      path: 'user/settings/stock_due_soon_days',
      body: { type: 'json', value: { value: 3 } },
    });
  });
});
