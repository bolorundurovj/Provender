import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import {
  type Person,
  type Profile,
  type Permission,
  users,
  hierarchy,
  permissions,
  saveUser,
  savePermissions,
  deleteUser,
} from '../../api/grocy/accounts';
import { AccountSession } from '../../core/account/account-session';
import { NOTIFIER } from '../../core/notifications/notifier';
import { ConfirmService } from '../../ui/overlay/confirm.service';

const labels = new Map([
  ['STOCK', 'Stock'],
  ['SHOPPINGLIST', 'Shopping list'],
  ['RECIPES', 'Recipes and meal plan'],
  ['CHORES', 'Chores'],
  ['BATTERIES', 'Batteries'],
  ['TASKS', 'Tasks'],
  ['MASTER_DATA_EDIT', 'Master data'],
  ['USERS', 'Manage users'],
]);
export interface UserRow extends Person {
  grants: number[];
  admin: boolean;
  summary: string;
}
export interface Choice {
  id: number;
  label: string;
}
export interface UserEdit {
  original: UserRow | null;
  created?: Person;
  pendingName?: string;
  permissionsSaved?: boolean;
}
export function choices(tree: Permission[]): Choice[] {
  return [...labels].flatMap(([name, label]) => {
    const p = tree.find((x) => x.name === name);
    return p ? [{ id: p.id, label }] : [];
  });
}
function summary(tree: Permission[], grants: number[]): string {
  return grants.includes(1)
    ? 'All permissions'
    : tree
        .filter((p) => grants.includes(p.id))
        .map((p) => labels.get(p.name) ?? p.name.replaceAll('_', ' ').toLowerCase())
        .join(', ') || '—';
}

@Injectable()
export class UsersStore {
  private readonly api = inject(Api);
  readonly session = inject(AccountSession);
  private readonly confirm = inject(ConfirmService);
  private readonly notice = inject(NOTIFIER);
  readonly rows = signal<UserRow[]>([]);
  readonly options = signal<Choice[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  async load(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.rows.set([]);
    this.options.set([]);
    try {
      const [list, tree] = await Promise.all([
        this.api.request(users()),
        this.api.request(hierarchy()),
      ]);
      if (!list.ok || !tree.ok) {
        this.error.set('Could not load users and permissions.');
        return;
      }
      const rows = await Promise.all(
        list.value.map(async (user) => {
          const result = await this.api.request(permissions(user.id));
          if (!result.ok) return null;
          return {
            ...user,
            grants: result.value,
            admin: result.value.includes(1),
            summary: summary(tree.value, result.value),
          };
        }),
      );
      if (rows.some((r) => !r)) {
        this.error.set('Could not load permissions.');
        return;
      }
      this.options.set(choices(tree.value));
      this.rows.set(rows.filter((r) => r !== null));
    } finally {
      this.loading.set(false);
    }
  }
  duplicate(name: string, except?: number): boolean {
    return this.rows().some(
      (row) => row.id !== except && row.username.toLowerCase() === name.trim().toLowerCase(),
    );
  }
  async remove(row: UserRow): Promise<void> {
    if (!this.session.admin() || row.id === this.session.user()?.id || this.saving()) return;
    if (
      !(await this.confirm.confirm({
        title: 'Delete the user ' + row.displayName + '?',
        body: 'Their API keys stop working. Stock journal entries they made are kept.',
        confirmLabel: 'Delete user',
      }))
    )
      return;
    this.saving.set(true);
    try {
      const result = await this.api.request(deleteUser(row.id));
      if (result.ok) {
        this.rows.update((rows) => rows.filter((r) => r.id !== row.id));
        this.notice.show({ message: 'User ' + row.displayName + ' deleted' });
      } else this.error.set('Could not delete user.');
    } finally {
      this.saving.set(false);
    }
  }
  private fail(message: string): false {
    this.formError.set(message);
    return false;
  }
  async save(edit: UserEdit, data: Profile, password: string, grants: number[]): Promise<boolean> {
    const original = edit.original;
    if (
      !this.session.admin() ||
      this.saving() ||
      !data.username.trim() ||
      !data.first.trim() ||
      ((!original || password) && password.length < 8)
    )
      return false;
    if (this.duplicate(data.username, original?.id))
      return this.fail('This username is already in use.');
    this.saving.set(true);
    this.formError.set('');
    try {
      if (!original && !edit.pendingName) {
        // Grocy may assign ADMIN by default. Keep the account inaccessible until the requested grants are verified.
        const created = await this.api.request(
          saveUser(data, null, crypto.randomUUID() + crypto.randomUUID()),
        );
        if (!created.ok)
          return this.fail('Could not create user. Check the username and reload before retrying.');
        edit.pendingName = data.username.trim();
      }
      if (!original && !edit.created) {
        const list = await this.api.request(users());
        const match = list.ok
          ? list.value.find(
              (u) => u.username === edit.pendingName && !this.rows().some((r) => r.id === u.id),
            )
          : undefined;
        if (!match) return this.fail('User created. Retry to load the new account.');
        edit.created = match;
      }
      const user = original ?? edit.created;
      if (!user) return false;
      const change =
        grants.length !== original?.grants.length ||
        grants.some((id) => !original.grants.includes(id));
      if (change && !edit.permissionsSaved) {
        if (user.id === this.session.user()?.id || original?.admin || grants.includes(1))
          return this.fail('Administrator permissions cannot be changed here.');
        const assigned = await this.api.request(savePermissions(user.id, grants));
        const verified = assigned.ok ? await this.api.request(permissions(user.id)) : null;
        if (
          !verified?.ok ||
          verified.value.length !== grants.length ||
          grants.some((id) => !verified.value.includes(id))
        )
          return this.fail('Could not confirm permissions. Retry before setting the password.');
        edit.permissionsSaved = true;
      }
      const saved = await this.api.request(saveUser(data, user, password.length ? password : null));
      if (!saved.ok)
        return this.fail(
          edit.permissionsSaved
            ? 'Permissions saved. Retry to save the profile and password.'
            : 'Could not save user. Check the username and try again.',
        );
      if (user.id === this.session.user()?.id) await this.session.refresh();
      this.notice.show({
        message: original ? 'User saved' : 'User ' + data.first.trim() + ' created',
      });
      await this.load();
      return true;
    } finally {
      this.saving.set(false);
    }
  }
}
