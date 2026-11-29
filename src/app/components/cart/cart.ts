import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { CartItem, CartService } from '../../services/cart.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-cart',
  imports: [CommonModule, RouterLink],
  templateUrl: './cart.html',
  styleUrl: './cart.scss',
})
export class Cart {
  readonly cartService = inject(CartService);
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  readonly showAuthPrompt = signal(false);

  proceedToCheckout(): void {
    if (!this.authService.isLoggedIn()) {
      this.showAuthPrompt.set(true);
      return;
    }
    this.router.navigate(['/checkout']);
  }

  goToLogin(): void {
    this.showAuthPrompt.set(false);
    this.router.navigate(['/login'], { queryParams: { returnUrl: '/checkout' } });
  }

  goToRegister(): void {
    this.showAuthPrompt.set(false);
    this.router.navigate(['/login'], { queryParams: { mode: 'register', returnUrl: '/checkout' } });
  }

  decrement(item: CartItem): void {
    this.cartService.updateQuantity(item.productId, item.size, item.color, item.quantity - 1);
  }

  increment(item: CartItem): void {
    this.cartService.updateQuantity(item.productId, item.size, item.color, item.quantity + 1);
  }

  remove(item: CartItem): void {
    this.cartService.removeItem(item.productId, item.size, item.color);
  }
}
