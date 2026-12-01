export const SocketEvents = {
  JOIN_BRANCH: 'branch:join',
  ORDER_CREATED: 'order.created',
  ORDER_UPDATED: 'order.updated',
  KOT_CREATED: 'kot.created',
  KOT_STATUS_CHANGED: 'kot.statusChanged',
  TABLE_STATUS_CHANGED: 'table.statusChanged',
  BILL_GENERATED: 'bill.generated',
  PAYMENT_COMPLETED: 'payment.completed',
  INVENTORY_LOW_STOCK: 'inventory.lowStock',
} as const;

export type SocketEventName = (typeof SocketEvents)[keyof typeof SocketEvents];

export function branchRoom(branchId: string): string {
  return `branch:${branchId}`;
}

export function roleRoom(branchId: string, roleCode: string): string {
  return `role:${branchId}:${roleCode}`;
}
