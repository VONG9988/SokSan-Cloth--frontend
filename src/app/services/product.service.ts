import { Injectable, NgZone, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Product, ProductPayload } from '../models/product.model';
import { API_BASE_URL } from './api-config';

export interface ProductChangeEvent {
  type: 'created' | 'updated' | 'deleted';
  payload: Product | { _id: string };
  timestamp: number;
}

@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);
  private readonly ngZone = inject(NgZone);
  private readonly apiUrl = `${API_BASE_URL}/api/products`;

  getProducts(category?: string, search?: string): Observable<Product[]> {
    let params = new HttpParams();
    if (category && category !== 'All') {
      params = params.set('category', category);
    }
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http.get<Product[]>(this.apiUrl, { params });
  }

  getProductById(id: string): Observable<Product> {
    return this.http.get<Product>(`${this.apiUrl}/${id}`);
  }

  createProduct(payload: ProductPayload): Observable<Product> {
    return this.http.post<Product>(this.apiUrl, payload);
  }

  updateProduct(id: string, payload: ProductPayload): Observable<Product> {
    return this.http.put<Product>(`${this.apiUrl}/${id}`, payload);
  }

  deleteProduct(id: string): Observable<{ message: string; id: string }> {
    return this.http.delete<{ message: string; id: string }>(`${this.apiUrl}/${id}`);
  }

  connectProductEvents(): Observable<ProductChangeEvent> {
    return new Observable<ProductChangeEvent>((observer) => {
      if (typeof EventSource === 'undefined') {
        return;
      }

      const source = new EventSource(`${this.apiUrl}/events`);
      const onChange = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(event.data) as ProductChangeEvent;
          this.ngZone.run(() => observer.next(parsed));
        } catch {
          // Ignore malformed SSE payloads
        }
      };

      source.addEventListener('product-change', onChange as EventListener);
      source.onerror = () => {
        // Close if endpoint is unavailable (e.g. 404 on un-deployed host); polling fallback remains active
        if (source.readyState === EventSource.CLOSED) {
          source.close();
        }
      };

      return () => {
        source.removeEventListener('product-change', onChange as EventListener);
        source.close();
      };
    });
  }
}
