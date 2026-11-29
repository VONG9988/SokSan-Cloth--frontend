import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, interval, of } from 'rxjs';
import { catchError, filter, switchMap } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';
import { StoreService } from '../../services/store.service';
import { ClientDashboardData, ClientTheme } from '../../models/user.model';

@Component({
  selector: 'app-client-settings',
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink],
  templateUrl: './client-settings.html',
  styleUrl: './client-settings.scss',
})
export class ClientSettings implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  readonly authService = inject(AuthService);
  readonly storeService = inject(StoreService);

  readonly activeTab = signal<'dashboard' | 'settings'>('dashboard');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly depositing = signal(false);
  readonly feedback = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  readonly dashboard = signal<ClientDashboardData | null>(null);
  readonly topUpAmount = signal<number>(25);
  readonly autoReloadEnabled = signal(true);
  readonly refreshing = signal(false);
  readonly lastSyncedAt = signal<Date | null>(null);
  private pollSub: Subscription | null = null;

  readonly themes: { id: ClientTheme; name: string; description: string; swatch: string }[] = [
    { id: 'sand', name: 'Warm Sand', description: 'Classic SokSan Phnom Penh palette', swatch: '#f3efe6' },
    { id: 'light', name: 'Clean Light', description: 'Crisp pure white storefront', swatch: '#ffffff' },
    { id: 'dark', name: 'Midnight Dark', description: 'Low-glare dark mode', swatch: '#18181b' },
  ];

  readonly profileForm = this.fb.nonNullable.group({
    displayName: [''],
    username: ['', [Validators.required, Validators.minLength(3)]],
    avatarUrl: [''],
    theme: ['sand' as ClientTheme],
  });

  readonly initials = computed(() => {
    const user = this.authService.user();
    const label = user?.displayName || user?.username || 'S';
    return label.slice(0, 2).toUpperCase();
  });

  ngOnInit(): void {
    const user = this.authService.user();
    if (user) {
      this.profileForm.patchValue({
        displayName: user.displayName ?? '',
        username: user.username,
        avatarUrl: user.avatarUrl ?? '',
        theme: user.theme ?? this.authService.theme(),
      });
    }
    this.loadDashboard();
    this.startAutoReload();
  }

  ngOnDestroy(): void {
    this.stopAutoReload();
  }

  startAutoReload(): void {
    this.stopAutoReload();
    this.pollSub = interval(8000)
      .pipe(
        filter(() => this.autoReloadEnabled() && this.activeTab() === 'dashboard'),
        switchMap(() => {
          this.refreshing.set(true);
          return this.authService.getClientDashboard().pipe(catchError(() => of(null)));
        })
      )
      .subscribe((data) => {
        this.refreshing.set(false);
        if (data) {
          this.dashboard.set(data);
          this.lastSyncedAt.set(new Date());
        }
      });
  }

  stopAutoReload(): void {
    if (this.pollSub) {
      this.pollSub.unsubscribe();
      this.pollSub = null;
    }
  }

  toggleAutoReload(): void {
    this.autoReloadEnabled.update((v) => !v);
  }

  refreshNow(): void {
    this.refreshing.set(true);
    this.authService.getClientDashboard().subscribe({
      next: (data) => {
        this.dashboard.set(data);
        this.lastSyncedAt.set(new Date());
        this.refreshing.set(false);
      },
      error: () => {
        this.refreshing.set(false);
      },
    });
  }

  loadDashboard(): void {
    this.loading.set(true);
    this.authService.getClientDashboard().subscribe({
      next: (data) => {
        this.dashboard.set(data);
        this.lastSyncedAt.set(new Date());
        this.profileForm.patchValue({
          displayName: data.user.displayName ?? '',
          username: data.user.username,
          avatarUrl: data.user.avatarUrl ?? '',
          theme: data.user.theme ?? this.authService.theme(),
        });
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Unable to load your dashboard.');
        this.loading.set(false);
      },
    });
  }

  selectTheme(theme: ClientTheme): void {
    this.profileForm.controls.theme.setValue(theme);
    this.authService.applyTheme(theme);
  }

  onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.error.set('Please select an image file (PNG, JPG, WebP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(maxSide / img.width, maxSide / img.height, 1);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        this.profileForm.controls.avatarUrl.setValue(dataUrl);
        this.error.set(null);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  removePhoto(): void {
    this.profileForm.controls.avatarUrl.setValue('');
  }

  saveSettings(): void {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    const values = this.profileForm.getRawValue();

    this.authService
      .updateProfile({
        displayName: values.displayName,
        username: values.username,
        avatarUrl: values.avatarUrl,
        theme: values.theme,
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.dashboard.update((prev) => (prev ? { ...prev, user: res.user } : prev));
          this.notify('Profile & settings saved.');
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message || 'Failed to save settings.');
        },
      });
  }

  addDeposit(): void {
    const amount = Number(this.topUpAmount());
    if (!Number.isFinite(amount) || amount <= 0) {
      this.error.set('Please enter a valid deposit amount greater than $0.');
      return;
    }

    this.depositing.set(true);
    this.error.set(null);
    this.authService.updateProfile({ topUpAmount: amount }).subscribe({
      next: () => {
        this.depositing.set(false);
        this.notify(`Added $${amount.toFixed(2)} to your deposit balance.`);
        this.loadDashboard();
      },
      error: (err) => {
        this.depositing.set(false);
        this.error.set(err?.error?.message || 'Failed to add deposit.');
      },
    });
  }

  private notify(msg: string): void {
    this.feedback.set(msg);
    setTimeout(() => this.feedback.set(null), 3000);
  }
}
