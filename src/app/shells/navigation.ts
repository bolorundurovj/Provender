import { type IconName } from '../ui/icon/icons';

export interface NavItem {
  readonly label: string;
  readonly icon: IconName;
  readonly path: string;
}

export interface NavGroup {
  readonly heading: string | null;
  readonly items: readonly NavItem[];
}

const item = (label: string, icon: IconName, path: string): NavItem => ({ label, icon, path });

export const PAGES = {
  dashboard: item('Dashboard', 'dash', '/'),
  stock: item('Stock overview', 'stock', '/stock'),
  shopping: item('Shopping list', 'cart', '/shopping-list'),
  recipes: item('Recipes', 'recipes', '/recipes'),
  mealPlan: item('Meal plan', 'cal', '/meal-plan'),
  locations: item('Locations', 'pin', '/locations'),
  journal: item('Stock journal', 'journal', '/journal'),
  chores: item('Chores', 'chore', '/chores'),
  tasks: item('Tasks', 'task', '/tasks'),
  batteries: item('Batteries', 'battery', '/batteries'),
  scan: item('Scan', 'scan', '/scan'),
  barcodeBuddy: item('Barcode Buddy', 'barcode', '/barcode-buddy'),
  users: item('Users', 'users', '/users'),
  masterData: item('Master data', 'db', '/master-data'),
  settings: item('Settings', 'settings', '/settings'),
} as const;

export const WEB_NAVIGATION: readonly NavGroup[] = [
  { heading: null, items: [PAGES.dashboard] },
  {
    heading: 'Stock',
    items: [
      PAGES.stock,
      PAGES.shopping,
      PAGES.recipes,
      PAGES.mealPlan,
      PAGES.locations,
      PAGES.journal,
    ],
  },
  { heading: 'Household', items: [PAGES.chores, PAGES.tasks, PAGES.batteries] },
  { heading: 'Scanning', items: [PAGES.scan, PAGES.barcodeBuddy] },
  { heading: 'Administration', items: [PAGES.users, PAGES.masterData, PAGES.settings] },
];

export const ANDROID_TABS: readonly NavItem[] = [
  PAGES.dashboard,
  item('Stock', 'stock', '/stock'),
  item('Shopping', 'cart', '/shopping-list'),
  PAGES.recipes,
  item('More', 'menu', '/more'),
];

export interface MoreItem extends NavItem {
  readonly description: string | null;
}

export interface MoreSection {
  readonly heading: string;
  readonly items: readonly MoreItem[];
}

const more = (page: NavItem, description: string | null = null): MoreItem => ({
  ...page,
  description,
});

export const ANDROID_MORE: readonly MoreSection[] = [
  {
    heading: 'Household',
    items: [
      more(PAGES.locations),
      more(PAGES.chores),
      more(PAGES.tasks),
      more(PAGES.batteries),
      more(PAGES.journal, 'Every purchase, consumption and correction'),
    ],
  },
  { heading: 'Barcode scanning', items: [more(PAGES.barcodeBuddy)] },
  {
    heading: 'Administration',
    items: [
      more(item('My account', 'users', '/account'), 'Profile, password, API keys'),
      more(PAGES.users),
      more(PAGES.masterData, 'Products, locations, quantity units and more'),
      more(PAGES.settings, 'Server, Barcode Buddy, appearance, scanner'),
    ],
  },
];

export const FAB_PATHS: readonly string[] = ['/', '/stock'];
