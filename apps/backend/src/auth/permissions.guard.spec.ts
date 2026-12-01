import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionCode, RoleCode } from '@pos/shared';
import { PermissionsGuard } from './permissions.guard';

function mockContext(user: unknown): ExecutionContext {
  return {
    getHandler: () => (() => undefined),
    getClass: () => class {},
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  it('allows access when user has all required permissions', () => {
    const reflector = {
      getAllAndOverride: () => [PermissionCode.ORDERS_DISCOUNT],
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const ctx = mockContext({
      id: 'u1',
      role: RoleCode.MANAGER,
      permissions: [PermissionCode.ORDERS_DISCOUNT, PermissionCode.ORDERS_VIEW],
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('throws ForbiddenException when required permission is missing', () => {
    const reflector = {
      getAllAndOverride: () => [PermissionCode.ORDERS_DISCOUNT],
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const ctx = mockContext({
      id: 'u2',
      role: RoleCode.CASHIER,
      permissions: [PermissionCode.PAYMENTS_PROCESS],
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });
});
