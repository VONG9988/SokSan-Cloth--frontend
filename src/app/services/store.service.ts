import { Injectable, computed, effect, signal } from '@angular/core';

export type CurrencyCode = 'USD' | 'KHR';

const WISHLIST_KEY = 'soksan_wishlist';
const CURRENCY_KEY = 'soksan_currency';
const KHR_RATE = 4100;

@Injectable({ providedIn: 'root' })
export class StoreService {
  private readonly currencySignal = signal<CurrencyCode>(this.loadCurrency());
  private readonly wishlistSignal = signal<string[]>(this.loadWishlist());

  readonly currency = this.currencySignal.asReadonly();
  readonly wishlistIds = this.wishlistSignal.asReadonly();
  readonly wishlistCount = computed(() => this.wishlistSignal().length);

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(CURRENCY_KEY, this.currencySignal());
        localStorage.setItem(WISHLIST_KEY, JSON.stringify(this.wishlistSignal()));
      } catch {
        // Ignore storage errors
      }
    });
  }

  private loadCurrency(): CurrencyCode {
    try {
      const saved = localStorage.getItem(CURRENCY_KEY);
      return saved === 'KHR' ? 'KHR' : 'USD';
    } catch {
      return 'USD';
    }
  }

  private loadWishlist(): string[] {
    try {
      const raw = localStorage.getItem(WISHLIST_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  }

  toggleCurrency(): void {
    this.currencySignal.update((c) => (c === 'USD' ? 'KHR' : 'USD'));
  }

  formatPrice(usdAmount: number): string {
    if (this.currencySignal() === 'KHR') {
      const riel = Math.round((usdAmount * KHR_RATE) / 100) * 100;
      return `${riel.toLocaleString('en-US')} ៛`;
    }
    return `$${usdAmount.toFixed(2)}`;
  }

  formatRiel(usdAmount: number): string {
    const riel = Math.round((usdAmount * KHR_RATE) / 100) * 100;
    return `${riel.toLocaleString('en-US')} ៛`;
  }

  isWishlisted(productId: string): boolean {
    return this.wishlistSignal().includes(productId);
  }

  toggleWishlist(productId: string): void {
    this.wishlistSignal.update((ids) =>
      ids.includes(productId) ? ids.filter((id) => id !== productId) : [...ids, productId]
    );
  }
}
