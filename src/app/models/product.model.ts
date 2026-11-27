export interface ProductVariant {
  size: string;
  color: string;
  stock: number;
}

export interface Product {
  _id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  imageUrl: string;
  variants: ProductVariant[];
  createdAt?: string;
  updatedAt?: string;
}

export type ProductPayload = Omit<Product, '_id' | 'createdAt' | 'updatedAt'>;
