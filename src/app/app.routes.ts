import { requireAdmin } from './core/account/account-session';
import { recipeTitle } from './features/recipes/recipe-title';
import { isDevMode } from '@angular/core';
import { type ActivatedRouteSnapshot, type Routes } from '@angular/router';
import { requireConnection } from './core/connection/require-connection.guard';
import { locationTitle } from './features/stock/location-title';
import { productTitle } from './features/product/product-title';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Dashboard',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage),
  },
  {
    path: 'stock',
    title: 'Stock overview',
    canActivate: [requireConnection],
    loadComponent: () =>
      import('./features/stock/stock-overview.page').then((m) => m.StockOverviewPage),
  },
  {
    path: 'stock/:productId',
    title: productTitle,
    canActivate: [requireConnection],
    loadComponent: () => import('./features/product/product.page').then((m) => m.ProductPage),
  },
  {
    path: 'shopping-list',
    title: 'Shopping list',
    canActivate: [requireConnection],
    loadComponent: () =>
      import('./features/shopping/shopping-list.page').then((m) => m.ShoppingListPage),
  },
  {
    path: 'recipes',
    title: 'Recipes',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/recipes/recipes.page').then((m) => m.RecipesPage),
  },
  {
    path: 'recipes/:recipeId',
    title: recipeTitle,
    canActivate: [requireConnection],
    loadComponent: () => import('./features/recipes/recipes.page').then((m) => m.RecipesPage),
  },
  {
    path: 'meal-plan',
    title: 'Meal plan',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/recipes/meal-plan.page').then((m) => m.MealPlanPage),
  },
  {
    path: 'locations',
    title: 'Locations',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/locations/locations.page').then((m) => m.LocationsPage),
  },
  {
    path: 'locations/:locationId',
    title: locationTitle,
    canActivate: [requireConnection],
    loadComponent: () =>
      import('./features/stock/location-stock.page').then((m) => m.LocationStockPage),
  },
  {
    path: 'journal',
    title: 'Stock journal',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/journal/journal.page').then((m) => m.JournalPage),
  },
  {
    path: 'chores',
    title: 'Chores',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/household/household.page').then((m) => m.HouseholdPage),
  },
  {
    path: 'tasks',
    title: 'Tasks',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/household/household.page').then((m) => m.HouseholdPage),
  },
  {
    path: 'batteries',
    title: 'Batteries',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/household/household.page').then((m) => m.HouseholdPage),
  },
  {
    path: 'scan',
    title: 'Scan',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/scan/scan.page').then((m) => m.ScanPage),
  },
  {
    path: 'barcode-lookup',
    title: 'Barcode lookup',
    canActivate: [requireConnection],
    loadComponent: () =>
      import('./features/barcode-lookup/barcode-lookup.page').then((m) => m.BarcodeLookupPage),
  },
  { path: 'barcode-buddy', redirectTo: 'barcode-lookup', pathMatch: 'full' },
  {
    path: 'users',
    title: 'Users',
    canActivate: [requireConnection, requireAdmin],
    loadComponent: () => import('./features/account/users.page').then((m) => m.UsersPage),
  },
  {
    path: 'master-data',
    title: 'Master data',
    canActivate: [requireConnection],
    loadComponent: () =>
      import('./features/master-data/master-data.page').then((m) => m.MasterDataPage),
  },
  {
    path: 'master-data/:category',
    title: async (route: ActivatedRouteSnapshot) => {
      const { categories } = await import('./features/master-data/master-data.store');
      return (
        categories.find((c) => c.key === route.paramMap.get('category'))?.label ?? 'Master data'
      );
    },
    canActivate: [requireConnection],
    loadComponent: () =>
      import('./features/master-data/master-data.page').then((m) => m.MasterDataPage),
  },
  {
    path: 'settings',
    title: 'Settings',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/settings/settings.page').then((m) => m.SettingsPage),
  },
  {
    path: 'account',
    title: 'My account',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/account/account.page').then((m) => m.AccountPage),
  },
  {
    path: 'search',
    title: 'Search',
    canActivate: [requireConnection],
    loadComponent: () => import('./features/search/search.page').then((m) => m.SearchPage),
  },
  {
    path: 'more',
    title: 'More',
    canActivate: [requireConnection],
    loadComponent: () => import('./shells/android/more.page').then((m) => m.MorePage),
  },
  {
    path: 'connect',
    title: 'Grocy server',
    loadComponent: () => import('./features/connect/connect.page').then((m) => m.ConnectPage),
  },
  {
    path: 'dev/tokens',
    title: 'Design tokens',
    canMatch: [() => isDevMode()],
    loadComponent: () =>
      import('./features/token-reference/token-reference.page').then((m) => m.TokenReferencePage),
  },
  {
    path: 'dev/components',
    title: 'Components',
    canMatch: [() => isDevMode()],
    loadComponent: () =>
      import('./features/component-gallery/component-gallery.page').then(
        (m) => m.ComponentGalleryPage,
      ),
  },
  {
    path: 'dev/overlays',
    title: 'Overlays',
    canMatch: [() => isDevMode()],
    loadComponent: () =>
      import('./features/overlay-gallery/overlay-gallery.page').then((m) => m.OverlayGalleryPage),
  },
  {
    path: 'dev/create',
    title: 'Create in place',
    canMatch: [() => isDevMode()],
    loadComponent: () =>
      import('./features/create-gallery/create-gallery.page').then((m) => m.CreateGalleryPage),
  },
];
