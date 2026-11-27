import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CartService } from '../../services/cart.service';
import { OrderService } from '../../services/order.service';
import { StoreService } from '../../services/store.service';
import { Order, PaymentMethod } from '../../models/order.model';

@Component({
  selector: 'app-checkout',
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './checkout.html',
  styleUrl: './checkout.scss',
})
export class Checkout {
  private readonly fb = inject(FormBuilder);
  readonly cartService = inject(CartService);
  readonly storeService = inject(StoreService);
  private readonly orderService = inject(OrderService);

  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly placedOrder = signal<Order | null>(null);

  readonly checkoutForm = this.fb.nonNullable.group({
    customerName: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required, Validators.minLength(6)]],
    address: ['', [Validators.required, Validators.minLength(5)]],
    paymentMethod: ['COD' as PaymentMethod, [Validators.required]],
  });

  submitOrder(): void {
    if (this.checkoutForm.invalid || this.cartService.items().length === 0) {
      this.checkoutForm.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.error.set(null);

    const formVal = this.checkoutForm.getRawValue();
    const payload = {
      customerName: formVal.customerName.trim(),
      phone: formVal.phone.trim(),
      address: formVal.address.trim(),
      paymentMethod: formVal.paymentMethod,
      items: this.cartService.items().map((item) => ({
        productId: item.productId,
        name: item.name,
        size: item.size,
        color: item.color,
        quantity: item.quantity,
        price: item.price,
      })),
    };

    this.orderService.createOrder(payload).subscribe({
      next: (order) => {
        this.placedOrder.set(order);
        this.cartService.clearCart();
        this.submitting.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to place order. Please try again.');
        this.submitting.set(false);
      },
    });
  }
}
