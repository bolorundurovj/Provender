export const COLOR_TOKENS = [
  'primary',
  'on-primary',
  'primary-container',
  'on-primary-container',
  'secondary-container',
  'on-secondary-container',
  'background',
  'surface-container-lowest',
  'surface-container-low',
  'surface-container',
  'surface-container-high',
  'surface-container-highest',
  'on-surface',
  'on-surface-variant',
  'outline',
  'outline-variant',
  'inverse-surface',
  'inverse-on-surface',
  'inverse-primary',
  'scrim',
] as const;

export const STATUS_TOKENS = ['expired', 'overdue', 'due-soon', 'below-min', 'in-stock'] as const;

export const TYPE_ROLES = ['page-title', 'figure', 'item', 'supporting', 'label'] as const;

export const RADIUS_TOKENS = [
  'field',
  'small',
  'medium',
  'large',
  'extra-large',
  'full',
  'badge',
] as const;

export const SPACE_TOKENS = ['1', '2', '3', '4', '6', '8'] as const;

export const ELEVATION_TOKENS = ['0', '1', '3', '5'] as const;

export const SIZE_TOKENS = [
  'touch-target',
  'icon-badge',
  'icon-small',
  'icon-medium',
  'icon-large',
  'row-min-android',
  'row-max-android',
  'row-min-web',
  'row-max-web',
] as const;

export const MOTION_TOKENS = [
  'enter-duration',
  'enter-easing',
  'enter-distance',
  'spin-duration',
] as const;

export const BRAND_TOKENS = ['tile', 'lid', 'fill', 'stroke'] as const;
