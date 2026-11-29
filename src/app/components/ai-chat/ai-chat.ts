import {
  Component,
  ElementRef,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  AiChatMessage,
  AiChatSelection,
  AiChatService,
  AiRecommendedProduct,
} from '../../services/ai-chat.service';
import { AuthService } from '../../services/auth.service';
import { CartService } from '../../services/cart.service';
import { StoreService } from '../../services/store.service';

interface StoredChatState {
  messages: AiChatMessage[];
  selections: Record<string, AiChatSelection>;
}

@Component({
  selector: 'app-ai-chat',
  imports: [CommonModule, FormsModule],
  templateUrl: './ai-chat.html',
  styleUrl: './ai-chat.scss',
})
export class AiChat {
  private readonly aiChatService = inject(AiChatService);
  private readonly authService = inject(AuthService);
  private readonly cartService = inject(CartService);
  readonly storeService = inject(StoreService);
  private readonly router = inject(Router);

  @ViewChild('messagesContainer') private messagesContainer?: ElementRef<HTMLDivElement>;

  readonly isOpen = signal(false);
  readonly loading = signal(false);
  readonly inputMessage = signal('');
  readonly error = signal<string | null>(null);
  readonly addedFeedback = signal<string | null>(null);
  readonly authPromptProduct = signal<AiRecommendedProduct | null>(null);

  readonly messages = signal<AiChatMessage[]>([]);
  readonly selections = signal<Record<string, AiChatSelection>>({});

  private readonly storageKey = computed(() => {
    const userId = this.authService.user()?.id;
    return userId ? `soksan_ai_chat_${userId}` : 'soksan_ai_chat_guest';
  });

  private activeLoadedKey: string | null = null;

  constructor() {
    // Restore chat & dropdown selections whenever user/guest identity changes
    effect(() => {
      const key = this.storageKey();
      if (this.activeLoadedKey !== key) {
        this.activeLoadedKey = key;
        this.loadFromStorage(key);
      }
    });

    // Persist chat history & dropdown choices to localStorage
    effect(() => {
      const key = this.storageKey();
      const payload: StoredChatState = {
        messages: this.messages(),
        selections: this.selections(),
      };
      try {
        localStorage.setItem(key, JSON.stringify(payload));
      } catch {
        // Ignore storage quota errors
      }
    });
  }

  toggleOpen(): void {
    this.isOpen.update((v) => !v);
    if (this.isOpen()) {
      this.scrollToBottom();
    }
  }

  sendQuickPrompt(text: string): void {
    this.inputMessage.set(text);
    this.send();
  }

  send(): void {
    const text = this.inputMessage().trim();
    if (!text || this.loading()) return;

    this.error.set(null);
    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
      createdAt: Date.now(),
    };

    const history = this.messages()
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    this.messages.update((list) => [...list, userMsg]);
    this.inputMessage.set('');
    this.loading.set(true);
    this.scrollToBottom();

    this.aiChatService.sendMessage(text, history).subscribe({
      next: (res) => {
        const msgId = `m_${Date.now()}`;
        const botMsg: AiChatMessage = {
          id: msgId,
          role: 'model',
          text: res.reply,
          recommendedProducts: res.recommendedProducts || [],
          createdAt: Date.now(),
        };

        // Initialize default dropdown selections for recommended products
        if (botMsg.recommendedProducts && botMsg.recommendedProducts.length > 0) {
          this.selections.update((map) => {
            const next = { ...map };
            for (const prod of botMsg.recommendedProducts!) {
              const selKey = this.selectionKey(msgId, prod._id);
              if (!next[selKey]) {
                const firstInStock =
                  prod.variants.find((v) => v.stock > 0) ?? prod.variants[0];
                next[selKey] = {
                  color: firstInStock?.color || prod.colors[0] || '',
                  size: firstInStock?.size || prod.sizes[0] || '',
                };
              }
            }
            return next;
          });
        }

        this.messages.update((list) => [...list, botMsg]);
        this.loading.set(false);
        this.scrollToBottom();
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(
          err?.error?.message || 'Unable to reach AI assistant. Please try again.'
        );
        this.scrollToBottom();
      },
    });
  }

  clearChat(): void {
    this.messages.set([]);
    this.selections.set({});
    this.error.set(null);
    this.authPromptProduct.set(null);
    try {
      localStorage.removeItem(this.storageKey());
    } catch {
      // Ignore storage errors
    }
  }

  getSelection(msgId: string, product: AiRecommendedProduct): AiChatSelection {
    const existing = this.selections()[this.selectionKey(msgId, product._id)];
    if (existing) return existing;
    const firstInStock =
      product.variants.find((v) => v.stock > 0) ?? product.variants[0];
    return {
      color: firstInStock?.color || product.colors[0] || '',
      size: firstInStock?.size || product.sizes[0] || '',
    };
  }

  selectColor(msgId: string, product: AiRecommendedProduct, color: string): void {
    const current = this.getSelection(msgId, product);
    this.selections.update((map) => ({
      ...map,
      [this.selectionKey(msgId, product._id)]: { ...current, color },
    }));
  }

  selectSize(msgId: string, product: AiRecommendedProduct, size: string): void {
    const current = this.getSelection(msgId, product);
    this.selections.update((map) => ({
      ...map,
      [this.selectionKey(msgId, product._id)]: { ...current, size },
    }));
  }

  addToBag(msgId: string, product: AiRecommendedProduct): void {
    if (!this.authService.isLoggedIn()) {
      this.authPromptProduct.set(product);
      return;
    }

    const sel = this.getSelection(msgId, product);
    const matchingVariant = product.variants.find(
      (v) => v.color === sel.color && v.size === sel.size
    );

    if (!matchingVariant || matchingVariant.stock <= 0) {
      this.error.set(
        `${product.name} (${sel.size} / ${sel.color}) is currently out of stock.`
      );
      return;
    }

    this.cartService.addItem(
      {
        productId: product._id,
        name: product.name,
        price: product.price,
        imageUrl: product.imageUrl,
        size: matchingVariant.size,
        color: matchingVariant.color,
        maxStock: matchingVariant.stock,
      },
      1
    );

    this.error.set(null);
    this.addedFeedback.set(
      `Added ${product.name} (${matchingVariant.size} / ${matchingVariant.color}) to bag`
    );
    setTimeout(() => this.addedFeedback.set(null), 2600);
  }

  closeAuthPrompt(): void {
    this.authPromptProduct.set(null);
  }

  goToLogin(): void {
    this.authPromptProduct.set(null);
    this.isOpen.set(false);
    this.router.navigate(['/login'], { queryParams: { returnUrl: '/' } });
  }

  goToRegister(): void {
    this.authPromptProduct.set(null);
    this.isOpen.set(false);
    this.router.navigate(['/login'], { queryParams: { mode: 'register', returnUrl: '/' } });
  }

  private selectionKey(msgId: string, productId: string): string {
    return `${msgId}:${productId}`;
  }

  private loadFromStorage(key: string): void {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) {
        this.messages.set([]);
        this.selections.set({});
        return;
      }
      const parsed = JSON.parse(raw) as Partial<StoredChatState>;
      this.messages.set(Array.isArray(parsed.messages) ? parsed.messages : []);
      this.selections.set(
        parsed.selections && typeof parsed.selections === 'object'
          ? parsed.selections
          : {}
      );
    } catch {
      this.messages.set([]);
      this.selections.set({});
    }
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.messagesContainer?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }, 30);
  }
}
