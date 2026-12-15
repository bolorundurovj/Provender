import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import list from '../../../../test/fixtures/grocy/4.7.1/users-list.json';
import tree from '../../../../test/fixtures/grocy/4.7.1/permission-hierarchy.json';
import grants from '../../../../test/fixtures/grocy/4.7.1/user-permissions-admin.json';
import reader from '../../../../test/fixtures/grocy/4.7.1/user-permissions-reader-after.json';
import forbidden from '../../../../test/fixtures/grocy/4.7.1/restricted-users-list.json';
import saved from '../../../../test/fixtures/grocy/4.7.1/user-permissions-set.json';
import created from '../../../../test/fixtures/grocy/4.7.1/user-create.json';
import { AccountSession, requireAdmin } from '../../core/account/account-session';
import { CredentialStore } from '../../core/credentials/credential-store';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM } from '../../platform/platform';
import { NOTIFIER } from '../../core/notifications/notifier';
import { ConfirmService } from '../../ui/overlay/confirm.service';
import { OVERLAY_DATA, OVERLAY_HANDLE } from '../../ui/overlay/overlay-ref';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { UserEditor } from './user-editor';
import { UsersPage } from './users.page';
import { AccountPage } from './account.page';
import { AccountStore } from './account.store';
import { UsersStore, type UserEdit, type UserRow } from './users.store';

const ok = recordedOutcome(saved);
const admin = recordedOutcome(grants);
const no = { kind: 'network' } as const;
const listed = [list, tree, grants].map(recordedOutcome);
const current = recordedOutcome(user);
const profile = { username: 'admin', first: 'Test', last: 'User' };
const other: UserRow = {
  ...profile,
  username: 'other',
  id: 2,
  displayName: 'Test User',
  picture: null,
  admin: false,
  summary: 'Stock consume',
  grants: [16],
};
function setup() {
  const http = new FakeHttpPort();
  const show = vi.fn(),
    confirm = vi.fn(),
    open = vi.fn(),
    close = vi.fn();
  const editor: { store?: UsersStore; original: null } = { original: null };
  const connection = signal({ grocy: { baseUrl: 'https://grocy.home.lan' }, barcodeBuddy: null });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      UsersStore,
      AccountStore,
      { provide: HTTP_PORT, useValue: http },
      { provide: CredentialStore, useValue: { connection } },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ ...connection(), grocy: { baseUrl: '', apiKey: 'test' } }),
        },
      },
      { provide: NOTIFIER, useValue: { show } },
      { provide: ConfirmService, useValue: { confirm } },
      { provide: OverlayService, useValue: { open } },
      { provide: OVERLAY_DATA, useValue: editor },
      { provide: OVERLAY_HANDLE, useValue: { close } },
      { provide: UI_PLATFORM, useValue: 'web' },
    ],
  });
  const session = TestBed.inject(AccountSession),
    users = TestBed.inject(UsersStore),
    account = TestBed.inject(AccountStore);
  editor.store = users;
  session.user.set({ ...other, ...profile, id: 1 });
  session.admin.set(true);
  return { http, show, confirm, open, close, session, users, account };
}
describe('Account and users', () => {
  it('counts users for admins only and discards results after sign out', async () => {
    const { http, session } = setup();
    http.respond(recordedOutcome(list), recordedOutcome(forbidden), recordedOutcome(list));
    await session.refreshUserCount();
    expect(session.userCount()).toBe(1);
    await session.refreshUserCount();
    expect(session.userCount()).toBeNull();
    const pending = session.refreshUserCount();
    session.clear();
    await pending;
    await session.refreshUserCount();
    expect(session.userCount()).toBeNull();
    expect(http.requests).toHaveLength(3);
  });

  it('allows only confirmed administrators and clears stale access', async () => {
    const { http, session } = setup();
    http.respond(current, admin, current, recordedOutcome(forbidden));
    const check = () =>
      TestBed.runInInjectionContext(() =>
        requireAdmin(
          TestBed.inject(Router).routerState.snapshot.root,
          TestBed.inject(Router).routerState.snapshot,
        ),
      );
    expect(await check()).toBe(true);
    expect(await check()).toEqual(TestBed.inject(Router).parseUrl('/account'));
    expect(session.admin()).toBe(false);
    http.respond(current);
    const pending = session.refresh();
    session.clear();
    expect(await pending).toBe(false);
    expect(session.user()).toBeNull();
  });
  it('edits the current profile without changing the password and reloads the identity', async () => {
    const { http, show, account } = setup();
    http.respond(no, recordedOutcome(forbidden), ok, current, admin);
    await account.save({ ...profile, username: ' ' });
    await account.save(profile);
    expect(account.error()).toContain('Could not save');
    await account.save(profile);
    expect(account.error()).toContain('permission');
    await account.save(profile);
    expect(show).toHaveBeenCalledWith({ message: 'Profile saved' });
    expect(http.requests[0]?.url).toMatch(/users\/1$/);
    expect(http.requests[0]?.body).toMatchObject({
      value: { first_name: 'Test', last_name: 'User', password: null },
    });
    expect(account.saving()).toBe(false);
  });
  it('loads profile controls and enables save only for a change', async () => {
    setup();
    const fixture = TestBed.createComponent(AccountPage);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    const manageKeys = el.querySelector<HTMLAnchorElement>('a[href$="/manageapikeys"]');
    expect(manageKeys).toBeTruthy();
    expect(manageKeys?.target).toBe('_blank');
    expect(el.querySelector('.key-create')).toBeNull();
    const field = el.querySelector<HTMLInputElement>('input[name=first]');
    const submit = el.querySelector<HTMLButtonElement>('button[type=submit]');
    expect(submit?.disabled).toBe(true);
    if (!field) throw new Error('No first name');
    field.value = 'New';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(submit?.disabled).toBe(false);
  });
  it('loads a user row with the role and denies duplicate usernames', async () => {
    const { http, users } = setup();
    http.respond(...listed);
    await users.load();
    expect(users.rows()[0]).toMatchObject({ admin: true, summary: 'All permissions' });
    expect(users.options().map((p) => p.label)).toContain('Manage users');
    expect(await users.save({ original: null }, profile, crypto.randomUUID(), [])).toBe(false);
    expect(users.formError()).toContain('already in use');
    expect(await users.save({ original: null }, profile, '', [])).toBe(false);
    expect(http.requests).toHaveLength(3);
  });
  it('does not offer permission changes when the server cannot confirm access', async () => {
    const { http, users } = setup();
    http.respond(no, no, ...listed.slice(0, 2), no);
    await users.load();
    expect(users.error()).toContain('users and permissions');
    await users.load();
    expect(users.error()).toContain('load permissions');
    expect(users.rows()).toEqual([]);
  });
  it('never enables an account before the assigned permissions have been confirmed', async () => {
    const { http, users, session } = setup();
    session.user.set(other);
    const edit: UserEdit = { original: null };
    http.respond(recordedOutcome(created), no, recordedOutcome(list), no, ok, admin);
    for (let i = 0; i < 3; i++)
      expect(await users.save(edit, profile, crypto.randomUUID(), [7])).toBe(false);
    expect(http.requests.filter((r) => r.method === 'POST')).toHaveLength(1);
    expect(
      http.requests.filter((r) => r.method === 'PUT' && !r.url.endsWith('/permissions')),
    ).toHaveLength(0);
    expect(users.formError()).toContain('confirm permissions');
  });
  it('resumes a partially saved user without repeating creation or replacing permissions twice', async () => {
    const { http, users, show } = setup();
    const edit: UserEdit = { original: null, created: other, pendingName: other.username };
    http.respond(ok, recordedOutcome(reader), no, ok, ...listed);
    expect(await users.save(edit, other, crypto.randomUUID(), [16])).toBe(false);
    expect(users.formError()).toContain('Permissions saved');
    expect(await users.save(edit, other, crypto.randomUUID(), [16])).toBe(true);
    expect(
      http.requests.filter((r) => r.method === 'PUT' && r.url.endsWith('/permissions')),
    ).toHaveLength(1);
    expect(show).toHaveBeenCalledOnce();
  });
  it('preserves unchanged permissions, blocks self-demotion and confirms deletion', async () => {
    const { http, users, confirm, session } = setup();
    http.respond(ok, ...listed, no, ok);
    expect(await users.save({ original: other }, other, '', [16])).toBe(true);
    const me = users.rows()[0];
    if (!me) throw new Error('Missing current user');
    expect(await users.save({ original: me }, profile, '', [7])).toBe(false);
    await users.remove(me);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false).mockResolvedValue(true);
    await users.remove(other);
    await users.remove(other);
    expect(users.error()).toContain('delete');
    await users.remove(other);
    expect(http.lastRequest.method).toBe('DELETE');
    session.admin.set(false);
    await users.remove(other);
    expect(confirm).toHaveBeenCalledTimes(3);
  });
  it('opens an edit drawer for the signed-in administrator', async () => {
    const { http, open } = setup();
    http.respond(...listed);
    const fixture = TestBed.createComponent(UsersPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('td button')?.click();
    expect(open).toHaveBeenCalledWith(UserEditor, expect.objectContaining({ label: 'Edit user' }));
  });
  it('uses the approved initial permissions and supports toggling individual choices', async () => {
    const { users, http } = setup();
    http.respond(...listed);
    await users.load();
    const fixture = TestBed.createComponent(UserEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const boxes = el.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    expect([...boxes].filter((x) => x.checked)).toHaveLength(4);
    boxes[0]?.click();
    boxes[4]?.click();
    await fixture.whenStable();
    expect(boxes[0]?.checked).toBe(false);
    expect(boxes[4]?.checked).toBe(true);
  });
});
