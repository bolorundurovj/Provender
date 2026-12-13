import { type JournalKind } from '../../core/stock/journal';
import { type IconName } from '../icon/icons';

export const JOURNAL_ICONS: Readonly<Record<JournalKind, IconName>> = {
  purchase: 'plus',
  consume: 'minus',
  spoiled: 'trash',
  opened: 'open',
  transfer: 'transfer',
  inventory: 'inventory',
};
