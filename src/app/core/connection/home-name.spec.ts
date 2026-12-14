import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { CredentialStore } from '../credentials/credential-store';
import { HomeName } from './home-name';

it('trims persisted home names, isolates servers and resets empty names', () => {
  const values = new Map<string, string>();
  const connection = signal<{ grocy: { baseUrl: string } } | null>(null);
  TestBed.configureTestingModule({
    providers: [
      { provide: CredentialStore, useValue: { connection } },
      {
        provide: PREFERENCE_STORE,
        useValue: {
          get: values.get.bind(values),
          set: values.set.bind(values),
          remove: values.delete.bind(values),
        },
      },
    ],
  });
  const home = TestBed.inject(HomeName);
  home.set('Ignored');
  expect(home.label()).toBe('A Grocy client');
  connection.set({ grocy: { baseUrl: 'https://example.org/one/' } });
  home.set('  Our home  ');
  expect(home.label()).toBe('Our home');
  connection.set({ grocy: { baseUrl: 'https://example.org/two' } });
  expect(home.label()).toBe('A Grocy client');
  connection.set({ grocy: { baseUrl: 'https://example.org/one' } });
  expect(home.value()).toBe('Our home');
  home.set('  ');
  expect(home.label()).toBe('A Grocy client');
  expect(values.size).toBe(0);
});
