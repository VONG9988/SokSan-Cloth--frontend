import { Injectable, computed, effect, signal } from '@angular/core';

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  imageUrl: string;
  size: string;
  color: string;
  quantity: number;
  maxStock: number;
}

const CART_STORAGE_KEY = 'soksan_cart';

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly itemsSignal = signal<CartItem[]>(this.loadFromStorage());

  readonly items = this.itemsSignal.asReadonly();

  readonly totalItems = computed(() =>
    this.itemsSignal().reduce((sum, item) => sum + item.quantity, 0)
  );

  readonly totalPrice = computed(() =>
    this.itemsSignal().reduce((sum, item) => sum + item.price * item.quantity, 0)
  );

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(this.itemsSignal()));
      } catch {
        // Ignore storage quota or SSR errors
      }
    });
  }

  private loadFromStorage(): CartItem[] {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  }

  private matchesVariant(item: CartItem, productId: string, size: string, color: string): boolean {
    return item.productId === productId && item.size === size && item.color === color;
  }

  addItem(newItem: Omit<CartItem, 'quantity'>, quantity = 1): void {
    this.itemsSignal.update((current) => {
      const index = current.findIndex((i) =>
        this.matchesVariant(i, newItem.productId, newItem.size, newItem.color)
      );

      if (index > -1) {
        const existing = current[index];
        const nextQty = Math.min(existing.quantity + quantity, newItem.maxStock);
        const updated = [...current];
        updated[index] = { ...existing, quantity: nextQty, maxStock: newItem.maxStock };
        return updated;
      }

      const clampedQty = Math.min(Math.max(1, quantity), newItem.maxStock);
      return [...current, { ...newItem, quantity: clampedQty }];
    });
  }

  updateQuantity(productId: string, size: string, color: string, quantity: number): void {
    if (quantity <= 0) {
      this.removeItem(productId, size, color);
      return;
    }

    this.itemsSignal.update((current) =>
      current.map((item) => {
        if (!this.matchesVariant(item, productId, size, color)) return item;
        const clamped = Math.min(quantity, item.maxStock);
        return { ...item, quantity: clamped };
      })
    );
  }

  removeItem(productId: string, size: string, color: string): void {
    this.itemsSignal.update((current) =>
      current.filter((item) => !this.matchesVariant(item, productId, size, color))
    );
  }

  clearCart(): void {
    this.itemsSignal.set([]);
  }
}
