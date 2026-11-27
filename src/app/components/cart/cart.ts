import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CartItem, CartService } from '../../services/cart.service';

@Component({
  selector: 'app-cart',
  imports: [CommonModule, RouterLink],
  templateUrl: './cart.html',
  styleUrl: './cart.scss',
})
export class Cart {
  readonly cartService = inject(CartService);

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
