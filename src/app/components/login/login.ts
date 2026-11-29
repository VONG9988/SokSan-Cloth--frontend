import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { OAuthConfig, OAuthPayload, OAuthProvider } from '../../models/user.model';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          prompt: () => void;
        };
      };
    };
    AppleID?: {
      auth: {
        init: (config: {
          clientId: string;
          scope: string;
          redirectURI: string;
          usePopup: boolean;
        }) => void;
        signIn: () => Promise<{
          authorization?: { id_token?: string };
          user?: { name?: { firstName?: string; lastName?: string }; email?: string };
        }>;
      };
    };
  }
}

@Component({
  selector: 'app-login',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private returnUrl: string | null = null;

  readonly isRegisterMode = signal(false);
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly oauthConfig = signal<OAuthConfig>({ googleClientId: null, appleClientId: null });
  readonly socialModalProvider = signal<OAuthProvider | null>(null);

  readonly form = this.fb.nonNullable.group({
    username: ['', [Validators.required, Validators.minLength(3)]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  readonly socialForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    name: [''],
  });

  ngOnInit(): void {
    const mode = this.route.snapshot.queryParamMap.get('mode');
    if (mode === 'register') {
      this.isRegisterMode.set(true);
    }
    this.returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');

    this.authService.getOAuthConfig().subscribe({
      next: (config) => this.oauthConfig.set(config),
      error: () => {
        // Fallback to local email modal if config endpoint is unreachable
      },
    });
  }

  toggleMode(): void {
    this.isRegisterMode.update((v) => !v);
    this.error.set(null);
  }

  togglePasswordVisibility(): void {
    this.showPassword.update((v) => !v);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    const payload = this.form.getRawValue();

    const request$ = this.isRegisterMode()
      ? this.authService.register(payload)
      : this.authService.login(payload);

    request$.subscribe({
      next: (res) => {
        this.loading.set(false);
        this.navigateAfterAuth(res.user.role);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || 'Authentication failed. Please check your credentials.');
      },
    });
  }

  async signInWithProvider(provider: OAuthProvider): Promise<void> {
    this.error.set(null);
    const config = this.oauthConfig();

    if (provider === 'google' && config.googleClientId) {
      await this.launchGoogleSdk(config.googleClientId);
      return;
    }

    if (provider === 'apple' && config.appleClientId) {
      await this.launchAppleSdk(config.appleClientId);
      return;
    }

    this.socialForm.reset({ email: '', name: '' });
    this.socialModalProvider.set(provider);
  }

  closeSocialModal(): void {
    this.socialModalProvider.set(null);
  }

  submitSocialModal(): void {
    const provider = this.socialModalProvider();
    if (!provider) return;

    if (this.socialForm.invalid) {
      this.socialForm.markAllAsTouched();
      return;
    }

    const { email, name } = this.socialForm.getRawValue();
    const normalizedEmail = email.trim().toLowerCase();

    if (
      provider === 'google' &&
      !normalizedEmail.endsWith('@gmail.com') &&
      !normalizedEmail.endsWith('@googlemail.com')
    ) {
      this.error.set('Please enter a valid Gmail address (@gmail.com).');
      return;
    }

    this.completeOAuth({
      provider,
      email: normalizedEmail,
      name: name.trim() || undefined,
    });
  }

  private completeOAuth(payload: OAuthPayload): void {
    this.loading.set(true);
    this.error.set(null);

    this.authService.loginWithOAuth(payload).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.socialModalProvider.set(null);
        this.navigateAfterAuth(res.user.role);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.message || 'Social sign-in failed. Please try again.');
      },
    });
  }

  private async launchGoogleSdk(clientId: string): Promise<void> {
    try {
      await this.loadScript('https://accounts.google.com/gsi/client', 'google-gsi-script');
      if (!window.google?.accounts?.id) {
        this.error.set('Google Sign-In failed to initialize.');
        return;
      }
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential) {
            this.completeOAuth({ provider: 'google', idToken: response.credential });
          } else {
            this.error.set('Google sign-in did not return a valid token.');
          }
        },
      });
      window.google.accounts.id.prompt();
    } catch {
      this.error.set('Unable to load Google Sign-In.');
    }
  }

  private async launchAppleSdk(clientId: string): Promise<void> {
    try {
      await this.loadScript(
        'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js',
        'apple-auth-script'
      );
      if (!window.AppleID?.auth) {
        this.error.set('Apple Sign-In failed to initialize.');
        return;
      }
      window.AppleID.auth.init({
        clientId,
        scope: 'name email',
        redirectURI: window.location.origin,
        usePopup: true,
      });
      const result = await window.AppleID.auth.signIn();
      const idToken = result.authorization?.id_token;
      if (!idToken) {
        this.error.set('Apple sign-in did not return a valid token.');
        return;
      }
      const firstName = result.user?.name?.firstName ?? '';
      const lastName = result.user?.name?.lastName ?? '';
      const fullName = `${firstName} ${lastName}`.trim();

      this.completeOAuth({
        provider: 'apple',
        idToken,
        name: fullName || undefined,
      });
    } catch {
      this.error.set('Apple Sign-In was cancelled or failed.');
    }
  }

  private loadScript(src: string, id: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (document.getElementById(id)) {
        resolve();
        return;
      }
      const script = document.createElement('script');
      script.id = id;
      script.src = src;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(script);
    });
  }

  skipToBrowse(): void {
    this.authService.enterGuestMode();
    this.router.navigate(['/']);
  }

  private navigateAfterAuth(role: string): void {
    if (this.returnUrl && this.returnUrl.startsWith('/')) {
      this.router.navigateByUrl(this.returnUrl);
      return;
    }
    if (role === 'admin') {
      this.router.navigate(['/admin']);
    } else {
      this.router.navigate(['/']);
    }
  }
}
