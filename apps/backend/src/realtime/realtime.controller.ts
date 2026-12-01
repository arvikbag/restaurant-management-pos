import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthUser } from '@pos/shared';
import { CurrentUser } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

@Controller('realtime')
@UseGuards(JwtAuthGuard)
export class RealtimeController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Offline recovery endpoint: returns orders, KOTs, and tables updated after `since`.
   */
  @Get('sync')
  async syncSince(
    @CurrentUser() user: AuthUser,
    @Query('since') since?: string,
  ) {
    const sinceDate = since ? new Date(since) : new Date(Date.now() - 3600_000);
    const [orders, kots, tables] = await Promise.all([
      this.prisma.order.findMany({
        where: { branchId: user.branchId, updatedAt: { gte: sinceDate } },
        include: { items: { include: { menuItem: true } }, table: true, waiter: true },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.kOT.findMany({
        where: { order: { branchId: user.branchId }, updatedAt: { gte: sinceDate } },
        include: {
          items: { include: { orderItem: { include: { menuItem: true } } } },
          order: { include: { table: true, waiter: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.diningTable.findMany({
        where: { branchId: user.branchId },
        orderBy: { name: 'asc' },
      }),
    ]);

    return {
      syncedAt: new Date().toISOString(),
      orders,
      kots,
      tables,
    };
  }
}
