import { TestBed } from '@angular/core/testing';
import { onTestFinished } from 'vitest';
import { IS_NATIVE_PLATFORM } from '../../platform/platform';
import { PREFERENCE_STORE, type PreferenceStore } from '../../platform/storage/preference-store';
import { DARK_SCHEME_QUERY, THEME_PREFERENCE_KEY, ThemeService } from './theme.service';

class FakeQuery {
  private listeners: ((event: { matches: boolean }) => void)[] = [];
  constructor(public matches: boolean) {}
  addEventListener(_type: string, listener: (event: { matches: boolean }) => void): void {
    this.listeners.push(listener);
  }
  removeEventListener(_type: string, listener: (event: { matches: boolean }) => void): void {
    this.listeners = this.listeners.filter((entry) => entry !== listener);
  }
  change(matches: boolean): void {
    this.matches = matches;
    for (const listener of this.listeners) {
      listener({ matches });
    }
  }
  get listenerCount(): number {
    return this.listeners.length;
  }
}

function memoryStore(initial: Record<string, string> = {}): PreferenceStore & {
  values: Record<string, string>;
} {
  const values = { ...initial };
  return {
    values,
    get: (key) => values[key] ?? null,
    set: (key, value) => {
      values[key] = value;
    },
    remove: (key) => {
      Reflect.deleteProperty(values, key);
    },
  };
}

describe('ThemeService', () => {
  let query: FakeQuery;
  let store: ReturnType<typeof memoryStore>;

  function setUp(
    options: { stored?: string; dark?: boolean; native?: boolean } = {},
  ): ThemeService {
    query = new FakeQuery(options.dark ?? false);
    store = memoryStore(options.stored ? { [THEME_PREFERENCE_KEY]: options.stored } : {});
    TestBed.configureTestingModule({
      providers: [
        { provide: DARK_SCHEME_QUERY, useValue: query },
        { provide: PREFERENCE_STORE, useValue: store },
        { provide: IS_NATIVE_PLATFORM, useValue: options.native ?? false },
      ],
    });
    const service = TestBed.inject(ThemeService);
    TestBed.tick();
    return service;
  }

  afterEach(() => {
    delete document.documentElement.dataset['theme'];
    delete document.documentElement.dataset['platform'];
  });

  it('follows the system theme by default and switches live without reload', () => {
    const service = setUp({ dark: false });
    expect(service.preference()).toBe('system');
    expect(document.documentElement.dataset['theme']).toBe('light');
    query.change(true);
    TestBed.tick();
    expect(service.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('applies and persists an explicit choice that ignores the system theme', () => {
    const service = setUp({ dark: true });
    service.setPreference('light');
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(store.values[THEME_PREFERENCE_KEY]).toBe('light');
    query.change(false);
    service.setPreference('dark');
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('restores the stored choice on this device', () => {
    expect(setUp({ stored: 'dark' }).theme()).toBe('dark');
  });

  it('ignores an unknown stored value', () => {
    expect(setUp({ stored: 'sepia' }).preference()).toBe('system');
  });

  it('marks the platform so Android and web tokens apply', () => {
    setUp({ native: true });
    expect(document.documentElement.dataset['platform']).toBe('android');
    TestBed.resetTestingModule();
    setUp({ native: false });
    expect(document.documentElement.dataset['platform']).toBe('web');
  });

  it('stops listening when destroyed', () => {
    setUp();
    expect(query.listenerCount).toBe(1);
    TestBed.resetTestingModule();
    expect(query.listenerCount).toBe(0);
  });

  it('works without matchMedia', () => {
    const view = document.defaultView as Window;
    const own = Object.getOwnPropertyDescriptor(view, 'matchMedia');
    Object.defineProperty(view, 'matchMedia', { configurable: true, value: undefined });
    onTestFinished(() => {
      if (own) Object.defineProperty(view, 'matchMedia', own);
      else Reflect.deleteProperty(view, 'matchMedia');
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: PREFERENCE_STORE, useValue: memoryStore() },
        { provide: IS_NATIVE_PLATFORM, useValue: false },
      ],
    });
    expect(TestBed.inject(DARK_SCHEME_QUERY)).toBeNull();
    expect(TestBed.inject(ThemeService).theme()).toBe('light');
  });
});
