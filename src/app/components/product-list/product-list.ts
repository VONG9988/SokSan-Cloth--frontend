import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, interval, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { ProductChangeEvent, ProductService } from '../../services/product.service';
import { CartService } from '../../services/cart.service';
import { StoreService } from '../../services/store.service';
import { AuthService } from '../../services/auth.service';
import { Product, ProductVariant } from '../../models/product.model';

interface VariantSelection {
  size: string;
  color: string;
}

interface HeroHighlight {
  title: string;
  subtitle: string;
}

interface HeroSlide {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  primaryCta: { label: string; category: string };
  secondaryCta: { label: string; category: string };
  imageUrl: string;
  imageAlt: string;
  badge: string;
  theme: 'warm' | 'terracotta' | 'olive' | 'charcoal';
  highlights: HeroHighlight[];
}

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'newest';

const COLOR_SWATCHES: Record<string, string> = {
  ivory: '#f5f0e6',
  white: '#ffffff',
  black: '#18181b',
  charcoal: '#3f3f46',
  sand: '#d6c7b2',
  khaki: '#c3b091',
  olive: '#556b2f',
  navy: '#1e3a5f',
  espresso: '#4b3621',
  terracotta: '#c2410c',
  beige: '#e6dccf',
  grey: '#9ca3af',
  gray: '#9ca3af',
  blue: '#2563eb',
  red: '#b91c1c',
  green: '#15803d',
};

@Component({
  selector: 'app-product-list',
  imports: [CommonModule, FormsModule],
  templateUrl: './product-list.html',
  styleUrl: './product-list.scss',
})
export class ProductList implements OnInit, OnDestroy {
  private readonly productService = inject(ProductService);
  private readonly cartService = inject(CartService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  readonly storeService = inject(StoreService);

  readonly heroSlides: HeroSlide[] = [
    {
      id: 'new-season-linen',
      eyebrow: 'NEW ARRIVALS · SEASON 2026',
      title: 'Modern Cambodian tailoring for warm-weather living.',
      description:
        'Breathable linen camp shirts, heavyweight organic tees, and relaxed pleated chinos crafted for Siem Reap streets and beyond.',
      primaryCta: { label: 'Shop Collection', category: 'All' },
      secondaryCta: { label: 'Explore Linen', category: 'Shirts' },
      imageUrl:
        'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=80',
      imageAlt: 'Relaxed Linen Camp Shirt from SokSan New Season 2026',
      badge: 'New Drop',
      theme: 'warm',
      highlights: [
        { title: 'Same-Day SR', subtitle: 'Express courier across Siem Reap' },
        { title: 'KHQR & COD', subtitle: 'ABA, ACLEDA, or Cash on Delivery' },
        { title: '7-Day Exchange', subtitle: 'Easy size & color swaps' },
      ],
    },
    {
      id: 'siem-reap-trunk-show',
      eyebrow: 'SHOP EVENT · SIEM REAP POP-UP',
      title: 'Weekend Trunk Show & 20% Off Linen Sets.',
      description:
        'Visit our Angkor Shopping Arcade studio this Friday through Sunday for complimentary custom hemming, iced coffee, and exclusive in-store garment bundles.',
      primaryCta: { label: 'Shop Event Picks', category: 'Shirts' },
      secondaryCta: { label: 'View All Pieces', category: 'All' },
      imageUrl:
        'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80',
      imageAlt: 'SokSan Heavyweight Boxy Tee featured at the Angkor Shopping Arcade Trunk Show',
      badge: 'Shop Event',
      theme: 'terracotta',
      highlights: [
        { title: 'Angkor Arcade Studio · Fri–Sun', subtitle: '10:00 AM – 8:00 PM · Siem Reap' },
        { title: '20% Off Bundles', subtitle: 'Mix any 2+ linen or tee pieces' },
        { title: 'Free Hemming', subtitle: 'On-the-spot tailoring for chinos' },
      ],
    },
    {
      id: 'capsule-outerwear',
      eyebrow: 'NEW CLOTHES · CAPSULE 04',
      title: 'Structured Utility Overshirts & Pleated Chinos.',
      description:
        'Heavyweight canvas layers and double-pleated cotton twill designed to transition effortlessly from daytime studio to evening.',
      primaryCta: { label: 'Shop Outerwear', category: 'Outerwear' },
      secondaryCta: { label: 'Shop Bottoms', category: 'Bottoms' },
      imageUrl:
        'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=900&q=80',
      imageAlt: 'Cropped Utility Overshirt from Capsule 04',
      badge: 'Just Dropped',
      theme: 'olive',
      highlights: [
        { title: 'Utility Overshirt', subtitle: 'Structured canvas · $62.00' },
        { title: 'Pleated Chinos', subtitle: 'Relaxed cotton-twill · $49.00' },
        { title: 'Limited Batch', subtitle: 'Small-run Siem Reap studio cut' },
      ],
    },
    {
      id: 'free-delivery-event',
      eyebrow: 'SPECIAL OFFER · MEMBER PERKS',
      title: 'Free Express Delivery on Orders Over $50.',
      description:
        'Refresh your wardrobe with 280gsm organic tees and breathable shirts—delivered same-day in Siem Reap with zero shipping fee.',
      primaryCta: { label: 'Shop Tops', category: 'Tops' },
      secondaryCta: { label: 'Browse All', category: 'All' },
      imageUrl:
        'https://images.unsplash.com/photo-1473966968600-fa801b869a1a?auto=format&fit=crop&w=900&q=80',
      imageAlt: 'Wide-Leg Pleated Chino and Everyday Essentials',
      badge: 'Limited Offer',
      theme: 'charcoal',
      highlights: [
        { title: 'Free SR Courier', subtitle: 'Automatically applied over $50' },
        { title: 'Instant KHQR', subtitle: 'Scan & pay with ABA or ACLEDA' },
        { title: 'Easy Returns', subtitle: '7-day hassle-free exchanges' },
      ],
    },
  ];

  readonly activeSlide = signal<number>(0);
  readonly isSlideshowPaused = signal<boolean>(false);
  private slideTimer: ReturnType<typeof setInterval> | null = null;
  private productPollSub: Subscription | null = null;
  private productSseSub: Subscription | null = null;

  readonly products = signal<Product[]>([]);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);

  readonly selectedCategory = signal<string>('All');
  readonly searchQuery = signal<string>('');
  readonly sortBy = signal<SortOption>('featured');
  readonly wishlistOnly = signal<boolean>(false);

  readonly selections = signal<Record<string, VariantSelection>>({});
  readonly addedNotice = signal<string | null>(null);

  readonly quickViewProduct = signal<Product | null>(null);
  readonly quickViewQty = signal<number>(1);
  readonly authPromptProduct = signal<Product | null>(null);

  readonly categories = computed(() => {
    const cats = new Set(this.products().map((p) => p.category));
    return ['All', ...Array.from(cats).sort()];
  });

  readonly filteredProducts = computed(() => {
    const cat = this.selectedCategory();
    const q = this.searchQuery().trim().toLowerCase();
    const sort = this.sortBy();
    const onlySaved = this.wishlistOnly();
    const savedIds = this.storeService.wishlistIds();

    const list = this.products().filter((p) => {
      const matchesCategory = cat === 'All' || p.category.toLowerCase() === cat.toLowerCase();
      const matchesWishlist = !onlySaved || savedIds.includes(p._id);
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCategory && matchesWishlist && matchesSearch;
    });

    if (sort === 'price-asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sort === 'price-desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    if (sort === 'newest') {
      return [...list].sort(
        (a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()
      );
    }
    return list;
  });

  ngOnInit(): void {
    this.loadProducts();
    this.startSlideshow();
    this.startRealtimeProductSync();
  }

  ngOnDestroy(): void {
    this.stopSlideshow();
    this.stopRealtimeProductSync();
  }

  startSlideshow(): void {
    this.stopSlideshow();
    this.slideTimer = setInterval(() => {
      if (!this.isSlideshowPaused()) {
        this.nextSlide();
      }
    }, 5500);
  }

  stopSlideshow(): void {
    if (this.slideTimer !== null) {
      clearInterval(this.slideTimer);
      this.slideTimer = null;
    }
  }

  nextSlide(): void {
    this.activeSlide.update((index) => (index + 1) % this.heroSlides.length);
  }

  prevSlide(): void {
    this.activeSlide.update(
      (index) => (index - 1 + this.heroSlides.length) % this.heroSlides.length
    );
  }

  goToSlide(index: number): void {
    this.activeSlide.set(index);
  }

  pauseSlideshow(): void {
    this.isSlideshowPaused.set(true);
  }

  resumeSlideshow(): void {
    this.isSlideshowPaused.set(false);
  }

  loadProducts(silent = false): void {
    if (!silent) {
      this.loading.set(true);
      this.error.set(null);
    }

    this.productService.getProducts().subscribe({
      next: (data) => {
        this.applyProductList(data);
        if (!silent) {
          this.loading.set(false);
        }
      },
      error: (err) => {
        if (!silent) {
          this.error.set(
            err?.error?.message || 'Unable to load products. Make sure the backend is running.'
          );
          this.loading.set(false);
        }
      },
    });
  }

  private applyProductList(data: Product[]): void {
    this.products.set(data);
    this.selections.update((current) => {
      const next: Record<string, VariantSelection> = {};
      for (const product of data) {
        const existing = current[product._id];
        if (existing) {
          next[product._id] = existing;
        } else {
          const firstInStock = product.variants.find((v) => v.stock > 0) ?? product.variants[0];
          if (firstInStock) {
            next[product._id] = { size: firstInStock.size, color: firstInStock.color };
          }
        }
      }
      return next;
    });

    const activeQv = this.quickViewProduct();
    if (activeQv) {
      const updatedQv = data.find((p) => p._id === activeQv._id) ?? null;
      this.quickViewProduct.set(updatedQv);
    }
  }

  private startRealtimeProductSync(): void {
    this.stopRealtimeProductSync();

    this.productSseSub = this.productService.connectProductEvents().subscribe((event) => {
      this.handleRealtimeProductEvent(event);
    });

    this.productPollSub = interval(6000)
      .pipe(
        switchMap(() => this.productService.getProducts().pipe(catchError(() => of(null))))
      )
      .subscribe((data) => {
        if (data) {
          this.applyProductList(data);
        }
      });
  }

  private stopRealtimeProductSync(): void {
    if (this.productSseSub) {
      this.productSseSub.unsubscribe();
      this.productSseSub = null;
    }
    if (this.productPollSub) {
      this.productPollSub.unsubscribe();
      this.productPollSub = null;
    }
  }

  private handleRealtimeProductEvent(event: ProductChangeEvent): void {
    if (event.type === 'created') {
      const created = event.payload as Product;
      const exists = this.products().some((p) => p._id === created._id);
      if (!exists) {
        this.applyProductList([created, ...this.products()]);
      }
    } else if (event.type === 'updated') {
      const updated = event.payload as Product;
      this.applyProductList(
        this.products().map((p) => (p._id === updated._id ? updated : p))
      );
    } else if (event.type === 'deleted') {
      const deletedId = event.payload._id;
      this.applyProductList(this.products().filter((p) => p._id !== deletedId));
    }
  }

  getUniqueSizes(product: Product): string[] {
    return Array.from(new Set(product.variants.map((v) => v.size)));
  }

  getUniqueColors(product: Product): string[] {
    return Array.from(new Set(product.variants.map((v) => v.color)));
  }

  getColorHex(colorName: string): string {
    return COLOR_SWATCHES[colorName.trim().toLowerCase()] ?? '#a1a1aa';
  }

  getSelection(productId: string): VariantSelection {
    return this.selections()[productId] ?? { size: '', color: '' };
  }

  selectSize(productId: string, size: string): void {
    const current = this.getSelection(productId);
    this.selections.update((map) => ({
      ...map,
      [productId]: { ...current, size },
    }));
  }

  selectColor(productId: string, color: string): void {
    const current = this.getSelection(productId);
    this.selections.update((map) => ({
      ...map,
      [productId]: { ...current, color },
    }));
  }

  getSelectedVariant(product: Product): ProductVariant | undefined {
    const sel = this.getSelection(product._id);
    return product.variants.find((v) => v.size === sel.size && v.color === sel.color);
  }

  isOutOfStock(product: Product): boolean {
    const variant = this.getSelectedVariant(product);
    return !variant || variant.stock <= 0;
  }

  addToCart(product: Product, quantity = 1): void {
    if (!this.authService.isLoggedIn()) {
      this.closeQuickView();
      this.authPromptProduct.set(product);
      return;
    }

    const variant = this.getSelectedVariant(product);
    if (!variant || variant.stock <= 0) return;

    this.cartService.addItem(
      {
        productId: product._id,
        name: product.name,
        price: product.price,
        imageUrl: product.imageUrl,
        size: variant.size,
        color: variant.color,
        maxStock: variant.stock,
      },
      quantity
    );

    this.addedNotice.set(`Added ${quantity}× ${product.name} (${variant.size} / ${variant.color}) to bag`);
    setTimeout(() => {
      this.addedNotice.set(null);
    }, 2600);
  }

  openQuickView(product: Product): void {
    this.quickViewProduct.set(product);
    this.quickViewQty.set(1);
  }

  closeQuickView(): void {
    this.quickViewProduct.set(null);
  }

  closeAuthPrompt(): void {
    this.authPromptProduct.set(null);
  }

  goToLogin(): void {
    this.authPromptProduct.set(null);
    this.router.navigate(['/login'], { queryParams: { returnUrl: '/' } });
  }

  goToRegister(): void {
    this.authPromptProduct.set(null);
    this.router.navigate(['/login'], { queryParams: { mode: 'register', returnUrl: '/' } });
  }

  adjustQuickViewQty(delta: number, maxStock: number): void {
    this.quickViewQty.update((q) => Math.max(1, Math.min(maxStock, q + delta)));
  }

  scrollToCatalog(category?: string): void {
    if (category) {
      this.selectedCategory.set(category);
    }
    const el = document.getElementById('catalog-section');
    el?.scrollIntoView({ behavior: 'smooth' });
  }
}
