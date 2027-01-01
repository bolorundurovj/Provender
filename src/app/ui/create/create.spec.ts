import { TestBed } from '@angular/core/testing';
import { NOTIFIER } from '../../core/notifications/notifier';
import { OverlayService } from '../overlay/overlay.service';
import { type CreateAdapter, type CreateInput } from './create-adapter';
import { CreateInPlace } from './create-in-place.service';

function unitAdapter(inputs: CreateInput[]): CreateAdapter {
  return {
    noun: 'Quantity unit',
    title: 'New quantity unit',
    description: 'It will be selected for this product.',
    placeholder: 'e.g. Jar',
    plural: true,
    freezer: false,
    create: (input) => {
      inputs.push(input);
      return Promise.resolve({ ok: true, id: 11, name: input.name });
    },
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const panels = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('pv-overlay-panel')];

function type(input: HTMLInputElement | null | undefined, value: string): void {
  if (input) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

describe('CreateInPlace with fields beyond the name', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: NOTIFIER, useValue: { show: vi.fn() } }],
    });
  });

  afterEach(() => {
    while (TestBed.inject(OverlayService).closeTop()) {
      // close panels a failing test left open
    }
  });

  it('opens the create dialog from the selector with the name and a following plural', async () => {
    const inputs: CreateInput[] = [];
    const result = TestBed.inject(CreateInPlace).select({
      title: 'Quantity unit',
      placeholder: 'Search units',
      options: [{ id: 1, label: 'Piece', meta: '3 products' }],
      selectedId: 1,
      adapter: unitAdapter(inputs),
    });
    await settle();
    const selector = panels()[0];
    expect(selector?.querySelector('[aria-pressed="true"] .selector__meta')?.textContent).toBe(
      '3 products',
    );
    type(selector?.querySelector('input'), 'Jar');
    await settle();
    selector?.querySelector<HTMLButtonElement>('.selector__option--create')?.click();
    await settle();
    const dialog = panels()[1];
    const [name, plural] = [...(dialog?.querySelectorAll<HTMLInputElement>('input') ?? [])];
    expect(name?.value).toBe('Jar');
    expect(plural?.value).toBe('Jars');
    type(name, 'Jug');
    await settle();
    expect(plural?.value).toBe('Jugs');
    type(plural, 'Jugfuls');
    type(name, 'Jugful');
    await settle();
    expect(plural?.value).toBe('Jugfuls');
    dialog?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(await result).toEqual({ id: 11, name: 'Jugful', created: true });
    expect(inputs).toEqual([{ name: 'Jugful', plural: 'Jugfuls' }]);
    expect(panels()).toHaveLength(0);
  });

  it('offers a new entry before anything is typed', async () => {
    const inputs: CreateInput[] = [];
    const result = TestBed.inject(CreateInPlace).select({
      title: 'Quantity unit',
      placeholder: 'Search units',
      options: [{ id: 1, label: 'Piece' }],
      selectedId: null,
      adapter: unitAdapter(inputs),
    });
    await settle();
    const selector = panels()[0];
    const create = selector?.querySelector<HTMLButtonElement>('.selector__option--create');
    expect(create?.textContent.trim()).toBe('New quantity unit');
    type(selector?.querySelector('input'), 'Pie');
    await settle();
    expect(selector?.querySelector('.selector__option--create')?.textContent.trim()).toBe(
      'Create “Pie”',
    );
    type(selector?.querySelector('input'), '');
    await settle();
    selector?.querySelector<HTMLButtonElement>('.selector__option--create')?.click();
    await settle();
    const dialog = panels()[1];
    const [name] = [...(dialog?.querySelectorAll<HTMLInputElement>('input') ?? [])];
    expect(name?.value).toBe('');
    type(name, 'Jar');
    await settle();
    dialog?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(await result).toEqual({ id: 11, name: 'Jar', created: true });
    expect(panels()).toHaveLength(0);
  });

  it('returns nothing when the selector or the dialog is dismissed', async () => {
    const service = TestBed.inject(CreateInPlace);
    const overlays = TestBed.inject(OverlayService);
    const picked = service.select({
      title: 'Unit',
      placeholder: '',
      options: [],
      selectedId: null,
    });
    await settle();
    overlays.closeTop();
    expect(await picked).toBeNull();
    const created = service.create(unitAdapter([]));
    await settle();
    overlays.closeTop();
    expect(await created).toBeNull();
  });
});
