import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PermissionCode } from '@pos/shared';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  listUsers(branchId: string) {
    return this.prisma.user.findMany({
      where: { branchId },
      select: {
        id: true,
        username: true,
        fullName: true,
        pinCode: true,
        isActive: true,
        createdAt: true,
        role: {
          include: { permissions: { include: { permission: true } } },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  listRoles() {
    return this.prisma.role.findMany({
      include: {
        permissions: { include: { permission: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  listPermissions() {
    return this.prisma.permission.findMany({ orderBy: { code: 'asc' } });
  }

  async createUser(
    branchId: string,
    input: {
      username: string;
      email?: string;
      fullName: string;
      password: string;
      pinCode?: string;
      roleId: string;
    },
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { username: input.username },
    });
    if (existing) throw new BadRequestException('Username already exists');

    return this.prisma.user.create({
      data: {
        branchId,
        roleId: input.roleId,
        email: input.email || null,
        username: input.username,
        fullName: input.fullName,
        passwordHash: await bcrypt.hash(input.password, 10),
        pinCode: input.pinCode,
      },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        pinCode: true,
        isActive: true,
        role: true,
      },
    });
  }

  async toggleUserActive(branchId: string, userId: string, isActive: boolean) {
    const user = await this.prisma.user.findFirst({ where: { id: userId, branchId } });
    if (!user) throw new NotFoundException('Staff member not found');
    return this.prisma.user.update({
      where: { id: userId },
      data: { isActive },
      select: { id: true, username: true, fullName: true, isActive: true },
    });
  }

  async updateRolePermissions(roleId: string, permissionCodes: PermissionCode[]) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('Role not found');

    const perms = await this.prisma.permission.findMany({
      where: { code: { in: permissionCodes } },
    });

    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      this.prisma.rolePermission.createMany({
        data: perms.map((p) => ({ roleId, permissionId: p.id })),
      }),
    ]);

    return this.prisma.role.findUnique({
      where: { id: roleId },
      include: { permissions: { include: { permission: true } } },
    });
  }
}
