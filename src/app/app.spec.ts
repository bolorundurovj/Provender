import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { expectNoSeriousA11yViolations } from '../testing/axe';
import { App } from './app';
import { appConfig } from './app.config';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: appConfig.providers,
    }).compileComponents();
  });

  it('renders the product name as the page heading', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const heading = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(heading?.textContent.trim()).toBe('Provender');
  });

  it('registers the router from the application config', () => {
    expect(TestBed.inject(Router)).toBeInstanceOf(Router);
  });

  it('has no serious accessibility violations', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    await expectNoSeriousA11yViolations(fixture.nativeElement as HTMLElement);
  });
});
