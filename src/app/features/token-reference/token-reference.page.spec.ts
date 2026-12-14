import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { routes } from '../../app.routes';
import { THEME_PREFERENCE_KEY } from '../../core/theme/theme.service';
import { BRAND_TOKENS, COLOR_TOKENS, STATUS_TOKENS } from './token-names';
import { TokenReferencePage } from './token-reference.page';

describe('TokenReferencePage', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
  });

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(TokenReferencePage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders a swatch for every colour role and status colour', async () => {
    const element = await render();
    const chips = [...element.querySelectorAll('.swatch__chip')].map((chip) => chip.className);
    expect(chips).toHaveLength(
      COLOR_TOKENS.length + BRAND_TOKENS.length + STATUS_TOKENS.length * 3 + 2,
    );
    expect(chips).toContain('swatch__chip camera-foreground');
    expect(chips).toContain('swatch__chip camera-background');
    expect(chips).toContain('swatch__chip swatch__chip--primary');
    expect(chips).toContain('swatch__chip swatch__chip--on-due-soon-container');
  });

  it('renders type, radius, spacing and elevation samples', async () => {
    const element = await render();
    expect(element.querySelectorAll('.type-sample')).toHaveLength(5);
    expect(element.querySelector('.box--radius-full')).not.toBeNull();
    expect(element.querySelector('.box--elevation-5')).not.toBeNull();
    expect(element.querySelector('.bar__fill--touch-target')).not.toBeNull();
  });

  it('switches and persists the theme from the radio group', async () => {
    const element = await render();
    const dark = element.querySelector<HTMLInputElement>('input[value="dark"]');
    dark?.click();
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem(THEME_PREFERENCE_KEY)).toBe('dark');
    expect(dark?.checked).toBe(true);
  });

  it('has no serious accessibility violations', async () => {
    await expectNoSeriousA11yViolations(await render());
  });

  it('is reachable at /dev/tokens in development builds', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    const router = TestBed.inject(Router);
    expect(await router.navigateByUrl('/dev/tokens')).toBe(true);
  });
});
