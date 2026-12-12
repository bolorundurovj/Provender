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

  it('renders the web shell with the main navigation', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('pv-web-shell nav[aria-label="Main"]')).not.toBeNull();
    expect(element.querySelector('h1')).not.toBeNull();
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
