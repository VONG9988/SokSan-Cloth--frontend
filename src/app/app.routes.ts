import { Routes } from '@angular/router';
import { ProductList } from './components/product-list/product-list';
import { Cart } from './components/cart/cart';
import { Checkout } from './components/checkout/checkout';
import { Login } from './components/login/login';
import { AdminDashboard } from './components/admin-dashboard/admin-dashboard';
import { ClientSettings } from './components/client-settings/client-settings';
import { adminGuard, authGuard, initialGateGuard } from './guards/auth.guard';

export const routes: Routes = [
  { path: '', component: ProductList, canActivate: [initialGateGuard], title: 'SokSan Cloth Shop' },
  { path: 'cart', component: Cart, title: 'Shopping Bag — SokSan' },
  { path: 'checkout', component: Checkout, title: 'Checkout — SokSan' },
  { path: 'login', component: Login, title: 'Sign In — SokSan' },
  {
    path: 'settings',
    component: ClientSettings,
    canActivate: [authGuard],
    title: 'Account & Settings — SokSan',
  },
  {
    path: 'admin',
    component: AdminDashboard,
    canActivate: [adminGuard],
    title: 'Admin Dashboard — SokSan',
  },
  { path: '**', redirectTo: '' },
];
