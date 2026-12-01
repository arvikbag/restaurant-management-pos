export enum RoleCode {
  MANAGER = 'MANAGER',
  CASHIER = 'CASHIER',
  WAITER = 'WAITER',
  KITCHEN = 'KITCHEN',
}

export enum PermissionCode {
  ORDERS_VIEW = 'orders:view',
  ORDERS_CREATE = 'orders:create',
  ORDERS_MODIFY = 'orders:modify',
  ORDERS_DISCOUNT = 'orders:discount',
  TABLES_MANAGE = 'tables:manage',
  KOT_MANAGE = 'kot:manage',
  PAYMENTS_PROCESS = 'payments:process',
  REGISTER_CLOSE = 'register:close',
  MENU_MANAGE = 'menu:manage',
  INVENTORY_MANAGE = 'inventory:manage',
  STAFF_MANAGE = 'staff:manage',
  REPORTS_VIEW = 'reports:view',
  EXPENSES_MANAGE = 'expenses:manage',
  SETTINGS_MANAGE = 'settings:manage',
}

export const ALL_PERMISSIONS: PermissionCode[] = Object.values(PermissionCode);

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleCode, PermissionCode[]> = {
  [RoleCode.MANAGER]: [...ALL_PERMISSIONS],
  [RoleCode.CASHIER]: [
    PermissionCode.ORDERS_VIEW,
    PermissionCode.ORDERS_CREATE,
    PermissionCode.ORDERS_MODIFY,
    PermissionCode.TABLES_MANAGE,
    PermissionCode.PAYMENTS_PROCESS,
    PermissionCode.REGISTER_CLOSE,
  ],
  [RoleCode.WAITER]: [
    PermissionCode.ORDERS_VIEW,
    PermissionCode.ORDERS_CREATE,
    PermissionCode.ORDERS_MODIFY,
    PermissionCode.TABLES_MANAGE,
  ],
  [RoleCode.KITCHEN]: [
    PermissionCode.ORDERS_VIEW,
    PermissionCode.KOT_MANAGE,
  ],
};
