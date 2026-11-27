export type PaymentMethod = 'COD' | 'QR Transfer';
export type OrderStatus = 'Pending' | 'Shipped' | 'Delivered';

export interface OrderItem {
  productId: string;
  name: string;
  size: string;
  color: string;
  quantity: number;
  price: number;
}

export interface Order {
  _id: string;
  customerName: string;
  phone: string;
  address: string;
  items: OrderItem[];
  totalAmount: number;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateOrderPayload {
  customerName: string;
  phone: string;
  address: string;
  items: OrderItem[];
  paymentMethod: PaymentMethod;
}
