import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ProductService } from '../../services/product.service';
import { OrderService } from '../../services/order.service';
import { StoreService } from '../../services/store.service';
import { AuthService } from '../../services/auth.service';
import { UserSecurityService } from '../../services/user-security.service';
import { Product, ProductPayload, ProductVariant } from '../../models/product.model';
import { Order, OrderStatus } from '../../models/order.model';
import { ActivityLogEntry, AdminUserRecord } from '../../models/user.model';

interface DailyStat {
  label: string;
  revenue: number;
  count: number;
  heightPct: number;
}

interface CategoryStat {
  category: string;
  revenue: number;
  units: number;
  widthPct: number;
}

interface LowStockEntry {
  product: Product;
  size: string;
  color: string;
  stock: number;
}

@Component({
  selector: 'app-admin-dashboard',
  imports: [CommonModule, FormsModule, ReactiveFormsModule],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.scss',
})
export class AdminDashboard implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly productService = inject(ProductService);
  private readonly orderService = inject(OrderService);
  private readonly userSecurityService = inject(UserSecurityService);
  readonly authService = inject(AuthService);
  readonly storeService = inject(StoreService);

  readonly activeTab = signal<'overview' | 'products' | 'orders' | 'security'>('overview');
  readonly products = signal<Product[]>([]);
  readonly orders = signal<Order[]>([]);
  readonly users = signal<AdminUserRecord[]>([]);
  readonly securityLogs = signal<ActivityLogEntry[]>([]);
  readonly loading = signal(false);
  readonly feedback = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  readonly editingProductId = signal<string | null>(null);
  readonly showForm = signal(false);

  readonly orderSearch = signal('');
  readonly orderStatusFilter = signal<'All' | OrderStatus>('All');
  readonly productSearch = signal('');
  readonly securitySearch = signal('');
  readonly logActionFilter = signal<string>('All');

  readonly orderStatuses: OrderStatus[] = ['Pending', 'Shipped', 'Delivered'];

  // --- Computed Analytics & Reports ---
  readonly totalRevenue = computed(() =>
    this.orders().reduce((sum, o) => sum + o.totalAmount, 0)
  );

  readonly pendingOrdersCount = computed(
    () => this.orders().filter((o) => o.status === 'Pending').length
  );

  readonly averageOrderValue = computed(() => {
    const count = this.orders().length;
    return count > 0 ? this.totalRevenue() / count : 0;
  });

  readonly lowStockVariants = computed<LowStockEntry[]>(() => {
    const entries: LowStockEntry[] = [];
    for (const product of this.products()) {
      for (const v of product.variants) {
        if (v.stock <= 5) {
          entries.push({ product, size: v.size, color: v.color, stock: v.stock });
        }
      }
    }
    return entries.sort((a, b) => a.stock - b.stock);
  });

  readonly statusBreakdown = computed(() => {
    const total = this.orders().length || 1;
    return this.orderStatuses.map((status) => {
      const count = this.orders().filter((o) => o.status === status).length;
      return {
        status,
        count,
        pct: Math.round((count / total) * 100),
      };
    });
  });

  readonly paymentBreakdown = computed(() => {
    const total = this.orders().length || 1;
    const cod = this.orders().filter((o) => o.paymentMethod === 'COD').length;
    const qr = this.orders().filter((o) => o.paymentMethod === 'QR Transfer').length;
    return {
      codCount: cod,
      codPct: Math.round((cod / total) * 100),
      qrCount: qr,
      qrPct: Math.round((qr / total) * 100),
    };
  });

  readonly dailyRevenueChart = computed<DailyStat[]>(() => {
    const days: { key: string; label: string; revenue: number; count: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      days.push({ key, label, revenue: 0, count: 0 });
    }

    for (const order of this.orders()) {
      const key = (order.createdAt ?? '').slice(0, 10);
      const day = days.find((d) => d.key === key);
      if (day) {
        day.revenue += order.totalAmount;
        day.count += 1;
      }
    }

    const maxRev = Math.max(...days.map((d) => d.revenue), 1);
    return days.map((d) => ({
      label: d.label,
      revenue: d.revenue,
      count: d.count,
      heightPct: d.revenue > 0 ? Math.max(10, Math.round((d.revenue / maxRev) * 100)) : 4,
    }));
  });

  readonly categorySalesChart = computed<CategoryStat[]>(() => {
    const catByProductId = new Map<string, string>();
    for (const p of this.products()) {
      catByProductId.set(p._id, p.category);
    }

    const stats = new Map<string, { revenue: number; units: number }>();
    for (const order of this.orders()) {
      for (const item of order.items) {
        const category = catByProductId.get(item.productId) ?? 'Other';
        const current = stats.get(category) ?? { revenue: 0, units: 0 };
        current.revenue += item.price * item.quantity;
        current.units += item.quantity;
        stats.set(category, current);
      }
    }

    const entries = Array.from(stats.entries()).map(([category, val]) => ({
      category,
      revenue: val.revenue,
      units: val.units,
    }));

    const maxRev = Math.max(...entries.map((e) => e.revenue), 1);
    return entries
      .sort((a, b) => b.revenue - a.revenue)
      .map((e) => ({
        ...e,
        widthPct: Math.max(8, Math.round((e.revenue / maxRev) * 100)),
      }));
  });

  readonly filteredProducts = computed(() => {
    const q = this.productSearch().trim().toLowerCase();
    if (!q) return this.products();
    return this.products().filter(
      (p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  });

  readonly filteredOrders = computed(() => {
    const status = this.orderStatusFilter();
    const q = this.orderSearch().trim().toLowerCase();

    return this.orders().filter((o) => {
      const matchesStatus = status === 'All' || o.status === status;
      const matchesQuery =
        !q ||
        o.customerName.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        o._id.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  });

  readonly securityStats = computed(() => {
    const allUsers = this.users();
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const activeToday = allUsers.filter(
      (u) => u.lastActiveAt && new Date(u.lastActiveAt).getTime() >= dayAgo
    ).length;
    const blockedCount = allUsers.filter((u) => u.isBlocked).length;
    const uniqueIps = new Set<string>();
    for (const u of allUsers) {
      if (u.lastIp) uniqueIps.add(u.lastIp);
      for (const k of u.knownIps ?? []) {
        if (k.ip) uniqueIps.add(k.ip);
      }
    }
    return {
      totalUsers: allUsers.length,
      activeToday,
      blockedCount,
      uniqueIps: uniqueIps.size,
    };
  });

  readonly filteredUsers = computed(() => {
    const q = this.securitySearch().trim().toLowerCase();
    if (!q) return this.users();
    return this.users().filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.displayName ?? '').toLowerCase().includes(q) ||
        (u.lastIp ?? '').toLowerCase().includes(q) ||
        (u.knownIps ?? []).some((k) => k.ip.toLowerCase().includes(q))
    );
  });

  readonly filteredLogs = computed(() => {
    const action = this.logActionFilter();
    const q = this.securitySearch().trim().toLowerCase();
    return this.securityLogs().filter((log) => {
      const matchesAction = action === 'All' || log.action === action;
      const matchesQuery =
        !q ||
        (log.username ?? '').toLowerCase().includes(q) ||
        (log.email ?? '').toLowerCase().includes(q) ||
        log.ip.toLowerCase().includes(q) ||
        (log.details ?? '').toLowerCase().includes(q);
      return matchesAction && matchesQuery;
    });
  });

  readonly productForm = this.fb.group({
    name: ['', [Validators.required]],
    description: ['', [Validators.required]],
    category: ['Tops', [Validators.required]],
    price: [0, [Validators.required, Validators.min(0)]],
    imageUrl: ['', [Validators.required]],
    variants: this.fb.array<FormGroup>([]),
  });

  get variantsArray(): FormArray<FormGroup> {
    return this.productForm.get('variants') as FormArray<FormGroup>;
  }

  ngOnInit(): void {
    this.loadProducts();
    this.loadOrders();
    this.loadSecurityData();
  }

  private createVariantGroup(variant?: ProductVariant): FormGroup {
    return this.fb.group({
      size: [variant?.size ?? 'M', [Validators.required]],
      color: [variant?.color ?? 'Black', [Validators.required]],
      stock: [variant?.stock ?? 10, [Validators.required, Validators.min(0)]],
    });
  }

  addVariantRow(variant?: ProductVariant): void {
    this.variantsArray.push(this.createVariantGroup(variant));
  }

  removeVariantRow(index: number): void {
    if (this.variantsArray.length > 1) {
      this.variantsArray.removeAt(index);
    }
  }

  openCreateForm(): void {
    this.activeTab.set('products');
    this.editingProductId.set(null);
    this.productForm.reset({
      name: '',
      description: '',
      category: 'Tops',
      price: 25,
      imageUrl: '',
    });
    this.variantsArray.clear();
    this.addVariantRow({ size: 'M', color: 'Black', stock: 10 });
    this.showForm.set(true);
    this.error.set(null);
  }

  openEditForm(product: Product): void {
    this.activeTab.set('products');
    this.editingProductId.set(product._id);
    this.productForm.patchValue({
      name: product.name,
      description: product.description,
      category: product.category,
      price: product.price,
      imageUrl: product.imageUrl,
    });
    this.variantsArray.clear();
    for (const v of product.variants) {
      this.addVariantRow(v);
    }
    this.showForm.set(true);
    this.error.set(null);
  }

  cancelForm(): void {
    this.showForm.set(false);
    this.editingProductId.set(null);
  }

  saveProduct(): void {
    if (this.productForm.invalid || this.variantsArray.length === 0) {
      this.productForm.markAllAsTouched();
      return;
    }

    const raw = this.productForm.getRawValue();
    const payload: ProductPayload = {
      name: raw.name ?? '',
      description: raw.description ?? '',
      category: raw.category ?? '',
      price: Number(raw.price ?? 0),
      imageUrl: raw.imageUrl ?? '',
      variants: (raw.variants ?? []).map((v) => ({
        size: String(v['size']).trim(),
        color: String(v['color']).trim(),
        stock: Number(v['stock']),
      })),
    };

    const editId = this.editingProductId();
    const request$ = editId
      ? this.productService.updateProduct(editId, payload)
      : this.productService.createProduct(payload);

    request$.subscribe({
      next: () => {
        this.notify(editId ? 'Product updated successfully.' : 'Product created successfully.');
        this.showForm.set(false);
        this.loadProducts();
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to save product.');
      },
    });
  }

  deleteProduct(id: string): void {
    this.productService.deleteProduct(id).subscribe({
      next: () => {
        this.notify('Product deleted.');
        this.products.update((list) => list.filter((p) => p._id !== id));
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to delete product.');
      },
    });
  }

  loadProducts(): void {
    this.loading.set(true);
    this.productService.getProducts().subscribe({
      next: (data) => {
        this.products.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to load products.');
        this.loading.set(false);
      },
    });
  }

  loadOrders(): void {
    this.orderService.getOrders().subscribe({
      next: (data) => this.orders.set(data),
      error: (err) => this.error.set(err?.error?.message || 'Failed to load orders.'),
    });
  }

  loadSecurityData(): void {
    this.userSecurityService.getUsers().subscribe({
      next: (data) => this.users.set(data),
      error: (err) => this.error.set(err?.error?.message || 'Failed to load user accounts.'),
    });
    this.userSecurityService.getSecurityLogs().subscribe({
      next: (logs) => this.securityLogs.set(logs),
      error: (err) => this.error.set(err?.error?.message || 'Failed to load security logs.'),
    });
  }

  toggleUserBlock(user: AdminUserRecord): void {
    const nextBlocked = !user.isBlocked;
    this.userSecurityService.toggleBlockUser(user._id, nextBlocked).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((u) => (u._id === updated._id ? updated : u)));
        this.notify(
          `${updated.username} has been ${updated.isBlocked ? 'suspended' : 'reactivated'}.`
        );
        this.loadSecurityData();
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to update user status.');
      },
    });
  }

  formatDevice(userAgent?: string): string {
    if (!userAgent) return 'Unknown';
    if (userAgent.includes('iPhone') || userAgent.includes('iPad')) return 'iOS Device';
    if (userAgent.includes('Android')) return 'Android Device';
    if (userAgent.includes('Edg/')) return 'Microsoft Edge';
    if (userAgent.includes('Chrome/')) return 'Chrome Browser';
    if (userAgent.includes('Safari/')) return 'Safari Browser';
    if (userAgent.includes('Firefox/')) return 'Firefox Browser';
    return userAgent.slice(0, 32);
  }

  getAvailableStatuses(currentStatus: OrderStatus): OrderStatus[] {
    if (currentStatus === 'Delivered') {
      return this.orderStatuses.filter((status) => status !== 'Pending');
    }
    return this.orderStatuses;
  }

  updateOrderStatus(orderId: string, event: Event): void {
    const status = (event.target as HTMLSelectElement).value as OrderStatus;
    this.orderService.updateOrderStatus(orderId, status).subscribe({
      next: (updated) => {
        this.orders.update((list) => list.map((o) => (o._id === updated._id ? updated : o)));
        this.notify(`Order updated to ${status}.`);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to update order status.');
      },
    });
  }

  exportOrdersCsv(): void {
    const headers = ['OrderID', 'Customer', 'Phone', 'Address', 'Payment', 'Status', 'TotalUSD', 'CreatedAt'];
    const rows = this.orders().map((o) => [
      o._id,
      this.csvCell(o.customerName),
      this.csvCell(o.phone),
      this.csvCell(o.address),
      o.paymentMethod,
      o.status,
      o.totalAmount.toFixed(2),
      o.createdAt ?? '',
    ]);
    this.downloadCsv('soksan-orders-report.csv', [headers, ...rows]);
    this.notify('Orders report exported.');
  }

  exportInventoryCsv(): void {
    const headers = ['ProductID', 'Name', 'Category', 'PriceUSD', 'Size', 'Color', 'Stock'];
    const rows: string[][] = [];
    for (const p of this.products()) {
      for (const v of p.variants) {
        rows.push([
          p._id,
          this.csvCell(p.name),
          this.csvCell(p.category),
          p.price.toFixed(2),
          v.size,
          v.color,
          String(v.stock),
        ]);
      }
    }
    this.downloadCsv('soksan-inventory-report.csv', [headers, ...rows]);
    this.notify('Inventory report exported.');
  }

  private csvCell(value: string): string {
    return `"${String(value).replace(/"/g, '""')}"`;
  }

  private downloadCsv(filename: string, rows: string[][]): void {
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  private notify(msg: string): void {
    this.feedback.set(msg);
    setTimeout(() => this.feedback.set(null), 3000);
  }
}
