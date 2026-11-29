import { Component, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, interval, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { CartService } from '../../services/cart.service';
import { OrderService } from '../../services/order.service';
import { StoreService } from '../../services/store.service';
import { AuthService } from '../../services/auth.service';
import { Order, PaymentMethod } from '../../models/order.model';

@Component({
  selector: 'app-checkout',
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './checkout.html',
  styleUrl: './checkout.scss',
})
export class Checkout implements OnDestroy {
  private readonly fb = inject(FormBuilder);
  readonly cartService = inject(CartService);
  readonly storeService = inject(StoreService);
  readonly authService = inject(AuthService);
  private readonly orderService = inject(OrderService);

  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly placedOrder = signal<Order | null>(null);
  readonly lastSyncedAt = signal<Date | null>(null);
  private pollSub: Subscription | null = null;

  readonly checkoutForm = this.fb.nonNullable.group({
    customerName: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required, Validators.minLength(6)]],
    address: ['', [Validators.required, Validators.minLength(5)]],
    paymentMethod: ['COD' as PaymentMethod, [Validators.required]],
  });

  ngOnDestroy(): void {
    this.stopPolling();
  }

  submitOrder(): void {
    if (!this.authService.isLoggedIn()) {
      this.error.set('Please log in or register before placing an order.');
      return;
    }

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
        this.lastSyncedAt.set(new Date());
        this.cartService.clearCart();
        this.submitting.set(false);
        this.startOrderPolling(order._id);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to place order. Please try again.');
        this.submitting.set(false);
      },
    });
  }

  private startOrderPolling(orderId: string): void {
    this.stopPolling();
    this.pollSub = interval(8000)
      .pipe(
        switchMap(() =>
          this.orderService.getOrderById(orderId).pipe(
            catchError(() =>
              this.authService.getClientDashboard().pipe(
                map((d) => d.recentOrders.find((o) => o._id === orderId) ?? null),
                catchError(() => of(null))
              )
            )
          )
        )
      )
      .subscribe((updated) => {
        if (!updated) return;
        this.placedOrder.set(updated);
        this.lastSyncedAt.set(new Date());
        if (updated.status === 'Delivered') {
          this.stopPolling();
        }
      });
  }

  private stopPolling(): void {
    if (this.pollSub) {
      this.pollSub.unsubscribe();
      this.pollSub = null;
    }
  }
}
