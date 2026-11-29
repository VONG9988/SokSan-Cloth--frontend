import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ProductService } from '../../services/product.service';
import { OrderService } from '../../services/order.service';
import { StoreService } from '../../services/store.service';
import { AuthService } from '../../services/auth.service';
import { UserSecurityService } from '../../services/user-security.service';
import { ReportService } from '../../services/report.service';
import { SystemService } from '../../services/system.service';
import { Product, ProductPayload, ProductVariant } from '../../models/product.model';
import { Order, OrderStatus } from '../../models/order.model';
import { ActivityLogEntry, AdminUserRecord } from '../../models/user.model';
import { ClosedReport, ReportPeriodType } from '../../models/report.model';

interface DailyStat {
  label: string;
  revenue: number;
  count: number;
  heightPct: number;
}

interface TimeSlotStat {
  label: string;
  windowLabel: string;
  revenue: number;
  count: number;
  widthPct: number;
  isTop: boolean;
}

interface PieSlice {
  label: string;
  value: number;
  pct: number;
  color: string;
}

interface PieChartData {
  slices: PieSlice[];
  gradient: string;
  total: number;
}

interface LinePoint {
  x: number;
  y: number;
  label: string;
  revenue: number;
  count: number;
}

interface LineChartData {
  points: LinePoint[];
  polylinePoints: string;
  areaPath: string;
  gridLines: { y: number; label: string }[];
  baselineY: number;
}

const PIE_COLORS = ['#9a3412', '#1d4ed8', '#15803d', '#b45309', '#6d28d9', '#71717a'];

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
  private readonly reportService = inject(ReportService);
  readonly authService = inject(AuthService);
  readonly storeService = inject(StoreService);
  readonly systemService = inject(SystemService);

  readonly activeTab = signal<'overview' | 'products' | 'orders' | 'security' | 'maintenance'>('overview');
  readonly maintenanceDraftMode = signal(false);
  readonly maintenanceDraftMessage = signal('');
  readonly savingMaintenance = signal(false);
  readonly products = signal<Product[]>([]);
  readonly orders = signal<Order[]>([]);
  readonly users = signal<AdminUserRecord[]>([]);
  readonly securityLogs = signal<ActivityLogEntry[]>([]);
  readonly closedReports = signal<ClosedReport[]>([]);
  readonly loading = signal(false);
  readonly closingReport = signal(false);
  readonly feedback = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  readonly editingProductId = signal<string | null>(null);
  readonly showForm = signal(false);

  readonly orderSearch = signal('');
  readonly orderStatusFilter = signal<'All' | OrderStatus>('All');
  readonly productSearch = signal('');
  readonly securitySearch = signal('');
  readonly logActionFilter = signal<string>('All');

  readonly reportPeriodType = signal<'day' | 'month' | 'year' | 'all'>('day');
  readonly reportDate = signal<string>(new Date().toISOString().slice(0, 10));
  readonly reportMonth = signal<string>(new Date().toISOString().slice(0, 7));
  readonly reportYear = signal<string>(new Date().toISOString().slice(0, 4));
  readonly reportCloseNote = signal<string>('');
  readonly closedReportFilter = signal<'all' | ReportPeriodType>('all');

  readonly orderStatuses: OrderStatus[] = ['Pending', 'Shipped', 'Delivered'];

  readonly activePeriodKey = computed(() => {
    const type = this.reportPeriodType();
    if (type === 'day') return this.reportDate();
    if (type === 'month') return this.reportMonth();
    if (type === 'year') return this.reportYear();
    return 'All Time';
  });

  readonly currentClosedReport = computed(() => {
    const type = this.reportPeriodType();
    if (type === 'all') return null;
    const key = this.activePeriodKey();
    return this.closedReports().find((r) => r.periodType === type && r.periodKey === key) ?? null;
  });

  readonly filteredClosedReports = computed(() => {
    const filter = this.closedReportFilter();
    if (filter === 'all') return this.closedReports();
    return this.closedReports().filter((r) => r.periodType === filter);
  });

  readonly reportOrders = computed(() => {
    const type = this.reportPeriodType();
    const all = this.orders();
    if (type === 'all') return all;

    const key = this.activePeriodKey();
    return all.filter((o) => {
      const created = (o.createdAt ?? '').slice(0, key.length);
      return created === key;
    });
  });

  // --- Computed Analytics & Reports ---
  readonly totalRevenue = computed(() =>
    this.reportOrders().reduce((sum, o) => sum + o.totalAmount, 0)
  );

  readonly pendingOrdersCount = computed(
    () => this.reportOrders().filter((o) => o.status === 'Pending').length
  );

  readonly averageOrderValue = computed(() => {
    const count = this.reportOrders().length;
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
    const scoped = this.reportOrders();
    const total = scoped.length || 1;
    return this.orderStatuses.map((status) => {
      const count = scoped.filter((o) => o.status === status).length;
      return {
        status,
        count,
        pct: Math.round((count / total) * 100),
      };
    });
  });

  readonly paymentBreakdown = computed(() => {
    const scoped = this.reportOrders();
    const total = scoped.length || 1;
    const cod = scoped.filter((o) => o.paymentMethod === 'COD').length;
    const qr = scoped.filter((o) => o.paymentMethod === 'QR Transfer').length;
    return {
      codCount: cod,
      codPct: Math.round((cod / total) * 100),
      qrCount: qr,
      qrPct: Math.round((qr / total) * 100),
    };
  });

  readonly dailyRevenueChart = computed<DailyStat[]>(() => {
    const type = this.reportPeriodType();

    if (type === 'year') {
      const year = this.reportYear();
      const months = Array.from({ length: 12 }, (_, idx) => {
        const key = `${year}-${String(idx + 1).padStart(2, '0')}`;
        const label = new Date(Date.UTC(Number(year), idx, 1)).toLocaleDateString('en-US', {
          month: 'short',
          timeZone: 'UTC',
        });
        return { key, label, revenue: 0, count: 0 };
      });

      for (const order of this.reportOrders()) {
        const key = (order.createdAt ?? '').slice(0, 7);
        const m = months.find((item) => item.key === key);
        if (m) {
          m.revenue += order.totalAmount;
          m.count += 1;
        }
      }

      const maxRev = Math.max(...months.map((m) => m.revenue), 1);
      return months.map((m) => ({
        label: m.label,
        revenue: m.revenue,
        count: m.count,
        heightPct: m.revenue > 0 ? Math.max(10, Math.round((m.revenue / maxRev) * 100)) : 4,
      }));
    }

    if (type === 'month') {
      const buckets = [
        { label: '1–7', min: 1, max: 7, revenue: 0, count: 0 },
        { label: '8–14', min: 8, max: 14, revenue: 0, count: 0 },
        { label: '15–21', min: 15, max: 21, revenue: 0, count: 0 },
        { label: '22–31', min: 22, max: 31, revenue: 0, count: 0 },
      ];

      for (const order of this.reportOrders()) {
        const dayNum = Number((order.createdAt ?? '').slice(8, 10));
        const bucket = buckets.find((b) => dayNum >= b.min && dayNum <= b.max);
        if (bucket) {
          bucket.revenue += order.totalAmount;
          bucket.count += 1;
        }
      }

      const maxRev = Math.max(...buckets.map((b) => b.revenue), 1);
      return buckets.map((b) => ({
        label: b.label,
        revenue: b.revenue,
        count: b.count,
        heightPct: b.revenue > 0 ? Math.max(10, Math.round((b.revenue / maxRev) * 100)) : 4,
      }));
    }

    const days: { key: string; label: string; revenue: number; count: number }[] = [];
    const anchor =
      type === 'day' ? new Date(`${this.reportDate()}T00:00:00Z`) : new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(anchor);
      d.setUTCDate(anchor.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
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

  readonly revenueLineChart = computed<LineChartData>(() => {
    const data = this.dailyRevenueChart();
    const left = 48;
    const right = 692;
    const top = 24;
    const bottom = 162;
    const plotWidth = right - left;
    const plotHeight = bottom - top;

    const maxRev = Math.max(...data.map((d) => d.revenue), 1);
    const n = data.length;

    const points: LinePoint[] = data.map((d, idx) => {
      const x = n > 1 ? left + (idx / (n - 1)) * plotWidth : left + plotWidth / 2;
      const y = bottom - (d.revenue / maxRev) * plotHeight;
      return {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        label: d.label,
        revenue: d.revenue,
        count: d.count,
      };
    });

    const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
    const areaPath =
      points.length > 0
        ? `M ${points[0].x},${bottom} ` +
          points.map((p) => `L ${p.x},${p.y}`).join(' ') +
          ` L ${points[points.length - 1].x},${bottom} Z`
        : '';

    const gridLines = [
      { y: top, label: `$${Math.round(maxRev)}` },
      { y: top + plotHeight / 2, label: `$${Math.round(maxRev / 2)}` },
      { y: bottom, label: '$0' },
    ];

    return {
      points,
      polylinePoints,
      areaPath,
      gridLines,
      baselineY: bottom,
    };
  });

  readonly todayRevenueChart = computed<{
    bars: DailyStat[];
    totalRevenue: number;
    totalOrders: number;
  }>(() => {
    const now = new Date();
    const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;

    const slots = [
      { label: '00–03', min: 0, max: 2, revenue: 0, count: 0 },
      { label: '03–06', min: 3, max: 5, revenue: 0, count: 0 },
      { label: '06–09', min: 6, max: 8, revenue: 0, count: 0 },
      { label: '09–12', min: 9, max: 11, revenue: 0, count: 0 },
      { label: '12–15', min: 12, max: 14, revenue: 0, count: 0 },
      { label: '15–18', min: 15, max: 17, revenue: 0, count: 0 },
      { label: '18–21', min: 18, max: 20, revenue: 0, count: 0 },
      { label: '21–24', min: 21, max: 23, revenue: 0, count: 0 },
    ];

    let totalRevenue = 0;
    let totalOrders = 0;

    for (const order of this.orders()) {
      if (!order.createdAt) continue;
      const d = new Date(order.createdAt);
      const localKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      if (localKey !== todayLocal) continue;

      const hour = d.getHours();
      const slot = slots.find((s) => hour >= s.min && hour <= s.max);
      if (slot) {
        slot.revenue += order.totalAmount;
        slot.count += 1;
      }
      totalRevenue += order.totalAmount;
      totalOrders += 1;
    }

    const maxRev = Math.max(...slots.map((s) => s.revenue), 1);
    return {
      totalRevenue,
      totalOrders,
      bars: slots.map((s) => ({
        label: s.label,
        revenue: s.revenue,
        count: s.count,
        heightPct: s.revenue > 0 ? Math.max(10, Math.round((s.revenue / maxRev) * 100)) : 4,
      })),
    };
  });

  readonly weekRevenueChart = computed<{
    bars: DailyStat[];
    totalRevenue: number;
    totalOrders: number;
  }>(() => {
    const days: { key: string; label: string; revenue: number; count: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      days.push({ key, label, revenue: 0, count: 0 });
    }

    let totalRevenue = 0;
    let totalOrders = 0;

    for (const order of this.orders()) {
      if (!order.createdAt) continue;
      const d = new Date(order.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const day = days.find((item) => item.key === key);
      if (day) {
        day.revenue += order.totalAmount;
        day.count += 1;
        totalRevenue += order.totalAmount;
        totalOrders += 1;
      }
    }

    const maxRev = Math.max(...days.map((d) => d.revenue), 1);
    return {
      totalRevenue,
      totalOrders,
      bars: days.map((d) => ({
        label: d.label,
        revenue: d.revenue,
        count: d.count,
        heightPct: d.revenue > 0 ? Math.max(10, Math.round((d.revenue / maxRev) * 100)) : 4,
      })),
    };
  });

  readonly topSellingTimesChart = computed<TimeSlotStat[]>(() => {
    const windows = [
      { label: 'Morning', windowLabel: '06:00 – 09:00', hours: [6, 7, 8], revenue: 0, count: 0 },
      { label: 'Late Morning', windowLabel: '09:00 – 12:00', hours: [9, 10, 11], revenue: 0, count: 0 },
      { label: 'Afternoon', windowLabel: '12:00 – 15:00', hours: [12, 13, 14], revenue: 0, count: 0 },
      { label: 'Late Afternoon', windowLabel: '15:00 – 18:00', hours: [15, 16, 17], revenue: 0, count: 0 },
      { label: 'Evening', windowLabel: '18:00 – 21:00', hours: [18, 19, 20], revenue: 0, count: 0 },
      {
        label: 'Night',
        windowLabel: '21:00 – 06:00',
        hours: [21, 22, 23, 0, 1, 2, 3, 4, 5],
        revenue: 0,
        count: 0,
      },
    ];

    for (const order of this.orders()) {
      if (!order.createdAt) continue;
      const hour = new Date(order.createdAt).getHours();
      const win = windows.find((w) => w.hours.includes(hour));
      if (win) {
        win.revenue += order.totalAmount;
        win.count += 1;
      }
    }

    const sorted = [...windows].sort((a, b) => b.revenue - a.revenue || b.count - a.count);
    const maxRev = Math.max(...sorted.map((w) => w.revenue), 1);

    return sorted.map((w, idx) => ({
      label: w.label,
      windowLabel: w.windowLabel,
      revenue: w.revenue,
      count: w.count,
      widthPct: w.revenue > 0 ? Math.max(8, Math.round((w.revenue / maxRev) * 100)) : 4,
      isTop: idx === 0 && w.revenue > 0,
    }));
  });

  readonly topSellingPie = computed<PieChartData>(() =>
    this.buildProductPie('revenue')
  );

  readonly popularProductsPie = computed<PieChartData>(() =>
    this.buildProductPie('units')
  );

  private buildProductPie(metric: 'revenue' | 'units'): PieChartData {
    const totals = new Map<string, { label: string; revenue: number; units: number }>();

    for (const order of this.reportOrders()) {
      for (const item of order.items) {
        const key = item.productId || item.name;
        const entry = totals.get(key) ?? { label: item.name, revenue: 0, units: 0 };
        entry.revenue += item.price * item.quantity;
        entry.units += item.quantity;
        totals.set(key, entry);
      }
    }

    const sorted = Array.from(totals.values()).sort((a, b) => b[metric] - a[metric]);
    const grandTotal = sorted.reduce((sum, item) => sum + item[metric], 0);
    if (grandTotal <= 0) {
      return { slices: [], gradient: 'conic-gradient(#f4f4f5 0deg 360deg)', total: 0 };
    }

    const top = sorted.slice(0, 5);
    const rest = sorted.slice(5);
    const restVal = rest.reduce((sum, item) => sum + item[metric], 0);
    const combined =
      restVal > 0
        ? [...top.map((t) => ({ label: t.label, value: t[metric] })), { label: 'Other', value: restVal }]
        : top.map((t) => ({ label: t.label, value: t[metric] }));

    let currentDeg = 0;
    const stops: string[] = [];
    const slices: PieSlice[] = combined.map((item, idx) => {
      const color = PIE_COLORS[idx % PIE_COLORS.length];
      const pct = Math.round((item.value / grandTotal) * 100);
      const deg = (item.value / grandTotal) * 360;
      const start = currentDeg;
      const end = idx === combined.length - 1 ? 360 : currentDeg + deg;
      currentDeg = end;
      stops.push(`${color} ${start.toFixed(1)}deg ${end.toFixed(1)}deg`);
      return {
        label: item.label,
        value: item.value,
        pct,
        color,
      };
    });

    return {
      slices,
      gradient: `conic-gradient(${stops.join(', ')})`,
      total: grandTotal,
    };
  }

  readonly categorySalesChart = computed<CategoryStat[]>(() => {
    const catByProductId = new Map<string, string>();
    for (const p of this.products()) {
      catByProductId.set(p._id, p.category);
    }

    const stats = new Map<string, { revenue: number; units: number }>();
    for (const order of this.reportOrders()) {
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
    this.loadClosedReports();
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

  loadClosedReports(): void {
    this.reportService.getClosedReports().subscribe({
      next: (reports) => this.closedReports.set(reports),
      error: (err) => this.error.set(err?.error?.message || 'Failed to load closed reports.'),
    });
  }

  closeCurrentReport(): void {
    const type = this.reportPeriodType();
    if (type === 'all') return;

    const key = this.activePeriodKey();
    const note = this.reportCloseNote().trim();
    this.closingReport.set(true);
    this.error.set(null);

    this.reportService.closeReport(type, key, note).subscribe({
      next: (created) => {
        this.closingReport.set(false);
        this.closedReports.update((list) => [created, ...list]);
        this.reportCloseNote.set('');
        this.notify(`Closed ${type} report for ${key}.`);
      },
      error: (err) => {
        this.closingReport.set(false);
        this.error.set(err?.error?.message || 'Failed to close report.');
      },
    });
  }

  reopenClosedReport(report: ClosedReport): void {
    this.reportService.reopenReport(report._id).subscribe({
      next: () => {
        this.closedReports.update((list) => list.filter((r) => r._id !== report._id));
        this.notify(`Reopened ${report.periodType} report for ${report.periodKey}.`);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Failed to reopen report.');
      },
    });
  }

  exportClosedReportCsv(report: ClosedReport): void {
    const headers = [
      'PeriodType',
      'PeriodKey',
      'TotalOrders',
      'TotalRevenueUSD',
      'AvgOrderValueUSD',
      'CODCount',
      'CODRevenueUSD',
      'KHQRCount',
      'KHQRRevenueUSD',
      'Pending',
      'Shipped',
      'Delivered',
      'ClosedBy',
      'ClosedAt',
      'Note',
    ];
    const row = [
      report.periodType,
      report.periodKey,
      String(report.totalOrders),
      report.totalRevenue.toFixed(2),
      report.averageOrderValue.toFixed(2),
      String(report.codCount),
      report.codRevenue.toFixed(2),
      String(report.qrCount),
      report.qrRevenue.toFixed(2),
      String(report.statusBreakdown.pending),
      String(report.statusBreakdown.shipped),
      String(report.statusBreakdown.delivered),
      this.csvCell(report.closedBy),
      report.createdAt,
      this.csvCell(report.note || ''),
    ];
    this.downloadCsv(`soksan-closed-report-${report.periodType}-${report.periodKey}.csv`, [
      headers,
      row,
    ]);
    this.notify(`Exported closed report for ${report.periodKey}.`);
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

  loadMaintenanceSettings(): void {
    this.systemService.fetchStatus().subscribe((status) => {
      if (status) {
        this.maintenanceDraftMode.set(status.maintenanceMode);
        this.maintenanceDraftMessage.set(status.announcement);
      }
    });
  }

  saveMaintenanceSettings(): void {
    this.savingMaintenance.set(true);
    this.error.set(null);

    this.systemService
      .updateMaintenance(this.maintenanceDraftMode(), this.maintenanceDraftMessage())
      .subscribe({
        next: (res) => {
          this.savingMaintenance.set(false);
          this.maintenanceDraftMode.set(res.maintenanceMode);
          this.maintenanceDraftMessage.set(res.announcement);
          this.notify(
            res.maintenanceMode
              ? 'Maintenance mode activated and announcement published.'
              : 'Maintenance mode turned off. Storefront is now live.'
          );
        },
        error: (err) => {
          this.savingMaintenance.set(false);
          this.error.set(err?.error?.message || 'Failed to update maintenance settings.');
        },
      });
  }
}
