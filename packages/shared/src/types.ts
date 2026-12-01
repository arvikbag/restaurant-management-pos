import { KotStatus, OrderStatus, PaymentMethod, TableStatus } from './enums';
import { PermissionCode, RoleCode } from './permissions';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  branchId: string;
  restaurantId: string;
  role: RoleCode;
  permissions: PermissionCode[];
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface MenuCategoryDto {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface MenuItemDto {
  id: string;
  categoryId: string;
  name: string;
  description?: string | null;
  price: number;
  isVeg: boolean;
  isAvailable: boolean;
  imageUrl?: string | null;
  prepTimeMinutes: number;
}

export interface DiningTableDto {
  id: string;
  name: string;
  capacity: number;
  status: TableStatus;
  activeOrderId?: string | null;
}

export interface OrderItemDto {
  id: string;
  menuItemId: string;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  notes?: string | null;
}

export interface KotItemDto {
  id: string;
  orderItemId: string;
  menuItemName: string;
  quantity: number;
  notes?: string | null;
}

export interface KotDto {
  id: string;
  kotNumber: number;
  orderId: string;
  orderNumber: number;
  tableName?: string | null;
  waiterName?: string | null;
  status: KotStatus;
  rejectionReason?: string | null;
  items: KotItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderDto {
  id: string;
  orderNumber: number;
  branchId: string;
  tableId?: string | null;
  tableName?: string | null;
  waiterId: string;
  waiterName: string;
  status: OrderStatus;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  notes?: string | null;
  items: OrderItemDto[];
  kots: KotDto[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentResultDto {
  paymentId: string;
  orderId: string;
  method: PaymentMethod;
  amount: number;
  receiptNumber: string;
  receiptPath: string;
  receiptText: string;
}
