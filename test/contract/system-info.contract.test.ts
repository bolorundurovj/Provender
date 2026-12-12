import { describe, expect, it } from 'vitest';
import { getSystemInfo } from '../../src/app/api/grocy/system';
import { testClient, testConnection } from '../support/testenv';

describe('GET /system/info', () => {
  it('validates against the test Grocy', async () => {
    const result = await testClient().request(getSystemInfo());
    expect(result).toEqual({
      ok: true,
      value: { version: '4.7.1', releaseDate: expect.any(String) as string },
    });
  });

  it('maps a rejected key to Unauthorized', async () => {
    const config = testConnection();
    const result = await testClient({
      ...config,
      grocy: { ...config.grocy, apiKey: 'not-a-valid-key' },
    }).request(getSystemInfo());
    expect(result).toMatchObject({ ok: false, error: { kind: 'Unauthorized' } });
  });
});
