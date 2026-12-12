import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'pv-logo',
  template: `<svg viewBox="0 0 108 108" role="img" aria-label="Provender">
    <rect width="108" height="108" rx="28" class="logo__tile" />
    <g transform="translate(54 54) scale(.86) translate(-54 -53)">
      <path d="M41 36h26" class="logo__stroke" stroke-width="4.5" opacity=".9" />
      <rect x="38" y="21" width="32" height="12" rx="4.5" class="logo__lid" />
      <path
        d="M34.5 63.5c4.2-2.6 8.5-2.6 12.7 0s8.5 2.6 12.7 0 8.5-2.6 12.7 0c.5.3 1 .5 1.4.7V73a8 8 0 0 1-8 8H42a8 8 0 0 1-8-8v-9.2z"
        class="logo__fill"
      />
      <path
        d="M43 38h22c0 3.6 3 5.4 7 7.2 3.8 1.7 6 4.6 6 8.8v19a12 12 0 0 1-12 12H42a12 12 0 0 1-12-12V54c0-4.2 2.2-7.1 6-8.8 4-1.8 7-3.6 7-7.2z"
        fill="none"
        class="logo__stroke"
        stroke-width="4.5"
      />
    </g>
  </svg>`,
  styleUrl: './logo.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogoComponent {}
