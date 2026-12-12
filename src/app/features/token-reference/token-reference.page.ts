import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { type ThemePreference, ThemeService } from '../../core/theme/theme.service';
import {
  BRAND_TOKENS,
  COLOR_TOKENS,
  ELEVATION_TOKENS,
  MOTION_TOKENS,
  RADIUS_TOKENS,
  SIZE_TOKENS,
  SPACE_TOKENS,
  STATUS_TOKENS,
  TYPE_ROLES,
} from './token-names';

@Component({
  selector: 'pv-token-reference',
  templateUrl: './token-reference.page.html',
  styleUrl: './token-reference.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TokenReferencePage {
  protected readonly theme = inject(ThemeService);
  protected readonly preferences: readonly ThemePreference[] = ['light', 'dark', 'system'];
  protected readonly colors = COLOR_TOKENS;
  protected readonly brand = BRAND_TOKENS;
  protected readonly statuses = STATUS_TOKENS.flatMap((status) => [
    status,
    `${status}-container`,
    `on-${status}-container`,
  ]);
  protected readonly typeRoles = TYPE_ROLES;
  protected readonly radii = RADIUS_TOKENS;
  protected readonly spaces = SPACE_TOKENS;
  protected readonly elevations = ELEVATION_TOKENS;
  protected readonly sizes = SIZE_TOKENS;
  protected readonly motion = MOTION_TOKENS;
}
