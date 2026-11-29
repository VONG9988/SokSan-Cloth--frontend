import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { CartService } from './services/cart.service';
import { AuthService } from './services/auth.service';
import { StoreService } from './services/store.service';
import { SystemService } from './services/system.service';
import { AiChat } from './components/ai-chat/ai-chat';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AiChat],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnDestroy {
  readonly cartService = inject(CartService);
  readonly authService = inject(AuthService);
  readonly storeService = inject(StoreService);
  readonly systemService = inject(SystemService);
  private readonly router = inject(Router);

  private readonly currentUrl = signal<string>(this.router.url);
  private readonly routerSub: Subscription;

  readonly isLoginRoute = computed(() => this.currentUrl().startsWith('/login'));
  readonly showMaintenanceBoard = computed(
    () =>
      this.systemService.maintenanceMode() &&
      !this.authService.isAdmin() &&
      !this.isLoginRoute()
  );

  constructor() {
    this.routerSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.currentUrl.set(e.urlAfterRedirects));
  }

  ngOnDestroy(): void {
    this.routerSub.unsubscribe();
  }
}
