import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ProductVariant } from '../models/product.model';
import { API_BASE_URL } from './api-config';

export interface AiRecommendedProduct {
  _id: string;
  name: string;
  category: string;
  price: number;
  imageUrl: string;
  description?: string;
  variants: ProductVariant[];
  colors: string[];
  sizes: string[];
}

export interface AiChatResponse {
  reply: string;
  recommendedProductIds: string[];
  recommendedProducts: AiRecommendedProduct[];
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  recommendedProducts?: AiRecommendedProduct[];
  createdAt: number;
}

export interface AiChatSelection {
  color: string;
  size: string;
}

@Injectable({ providedIn: 'root' })
export class AiChatService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${API_BASE_URL}/api/ai/chat`;

  sendMessage(
    message: string,
    history: { role: 'user' | 'model'; text: string }[]
  ): Observable<AiChatResponse> {
    return this.http.post<AiChatResponse>(this.apiUrl, { message, history });
  }
}
