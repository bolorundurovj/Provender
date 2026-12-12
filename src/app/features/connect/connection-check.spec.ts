import config from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import unauthorized from '../../../../test/fixtures/grocy/4.7.1/error-unauthorized.json';
import unknownRoute from '../../../../test/fixtures/grocy/4.7.1/error-unknown-route.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-users-list.json';
import systemInfo from '../../../../test/fixtures/grocy/4.7.1/system-info.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import {
  checkConnection,
  isServerAddress,
  lookupPluginName,
  normaliseServerAddress,
} from './connection-check';
import { checkLines, INVALID_ADDRESS_MESSAGE } from './connect.store';

const KEY = 'test-key-0123456789';

describe('checkConnection', () => {
  it('reports a reachable Grocy with an accepted key, version and lookup plugin', async () => {
    const http = new FakeHttpPort().respond(recordedOutcome(systemInfo), recordedOutcome(config));
    const result = await checkConnection(http, ' http://grocy.lan:9283/ ', ` ${KEY} `);
    expect(result).toEqual({
      reachable: true,
      keyAccepted: true,
      version: '4.7.1',
      lookupPlugin: 'Open Food Facts',
      problem: null,
    });
    expect(http.requests.map((request) => request.url)).toEqual([
      'http://grocy.lan:9283/api/system/info',
      'http://grocy.lan:9283/api/system/config',
    ]);
    expect(http.requests[0]?.headers['GROCY-API-KEY']).toBe(KEY);
  });

  it('keeps the result when the config cannot be read', async () => {
    const http = new FakeHttpPort().respond(recordedOutcome(systemInfo), { kind: 'network' });
    expect((await checkConnection(http, 'http://g', KEY)).lookupPlugin).toBeUndefined();
  });

  it.each([
    ['a rejected key', recordedOutcome(unauthorized), true, 'rejected'],
    ['a missing permission', recordedOutcome(restricted), true, 'forbidden'],
    ['a page that is not Grocy', recordedOutcome(unknownRoute), true, 'not-grocy'],
    ['an unreachable server', { kind: 'network' as const }, false, 'unreachable'],
    ['a server that does not answer', { kind: 'timeout' as const }, false, 'timeout'],
    ['a cancelled request', { kind: 'cancelled' as const }, false, 'unreachable'],
  ])('reports %s', async (_name, outcome, reachable, problem) => {
    const http = new FakeHttpPort().respond(outcome);
    expect(await checkConnection(http, 'http://g', KEY)).toEqual({
      reachable,
      keyAccepted: false,
      version: null,
      lookupPlugin: undefined,
      problem,
    });
  });
});

describe('server address helpers', () => {
  it.each(['http://192.168.1.20:9283', 'https://grocy.example.com', 'http://localhost:4300/'])(
    'accepts %s',
    (address) => {
      expect(isServerAddress(address)).toBe(true);
    },
  );

  it.each(['grocy.lan', 'ftp://grocy.lan', '', 'http://'])('rejects %j', (address) => {
    expect(isServerAddress(address)).toBe(false);
  });

  it('normalises trailing slashes and spaces', () => {
    expect(normaliseServerAddress(' https://grocy.home/// ')).toBe('https://grocy.home');
  });

  it('names lookup plugins from their class names', () => {
    expect(lookupPluginName('OpenFoodFactsBarcodeLookupPlugin')).toBe('Open Food Facts');
    expect(lookupPluginName('DemoBarcodeLookupPlugin')).toBe('Demo');
    expect(lookupPluginName('')).toBeNull();
  });
});

describe('checkLines', () => {
  const base = {
    reachable: true,
    keyAccepted: true,
    version: '4.7.1',
    lookupPlugin: 'Open Food Facts',
    problem: null,
  } as const;

  it('lists the four checks of a working connection', () => {
    expect(checkLines(base, 'http://g').map((line) => [line.text, line.state])).toEqual([
      ['Server reachable', 'ok'],
      ['Grocy 4.7.1 found', 'ok'],
      ['API key accepted', 'ok'],
      ['Barcode lookup plugin: Open Food Facts', 'ok'],
    ]);
  });

  it('warns when no lookup plugin is configured and omits an unknown plugin', () => {
    expect(checkLines({ ...base, lookupPlugin: null }, 'http://g').at(-1)).toMatchObject({
      text: 'No barcode lookup plugin configured in Grocy',
      state: 'warning',
    });
    expect(checkLines({ ...base, lookupPlugin: undefined }, 'http://g')).toHaveLength(3);
  });

  it.each([
    ['rejected', 'API key rejected (401). Check that it was copied completely.'],
    ['forbidden', 'API key accepted, but this user may not read system information.'],
    ['not-grocy', 'No Grocy server found at this address'],
  ] as const)('explains %s', (problem, text) => {
    const lines = checkLines(
      { ...base, keyAccepted: false, version: null, lookupPlugin: undefined, problem },
      'http://g',
    );
    expect(lines.map((line) => line.text)).toEqual(['Server reachable', text]);
  });

  it('names the host that cannot be reached', () => {
    const unreachable = {
      reachable: false,
      keyAccepted: false,
      version: null,
      lookupPlugin: undefined,
    } as const;
    expect(
      checkLines({ ...unreachable, problem: 'unreachable' }, 'https://grocy.home.lan:443/x'),
    ).toEqual([
      {
        text: "Can't reach grocy.home.lan",
        detail: 'Check that this device is on your home network or VPN.',
        state: 'failed',
        icon: 'close',
      },
    ]);
    expect(checkLines({ ...unreachable, problem: 'timeout' }, 'not a url')[0]?.text).toBe(
      "Can't reach not a url",
    );
  });

  it('uses the States board text for an invalid address', () => {
    expect(INVALID_ADDRESS_MESSAGE).toBe(
      "That isn't a web address. Try something like http://192.168.1.20:9283",
    );
  });
});
