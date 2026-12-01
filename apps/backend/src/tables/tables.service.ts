import { Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, SocketEvents, TableStatus } from '@pos/shared';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';

@Injectable()
export class TablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  async list(branchId: string) {
    const tables = await this.prisma.diningTable.findMany({
      where: { branchId },
      include: {
        orders: {
          where: { status: { notIn: [OrderStatus.PAID, OrderStatus.CANCELLED] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, orderNumber: true, status: true, totalAmount: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    return tables.map((t) => ({
      id: t.id,
      name: t.name,
      capacity: t.capacity,
      status: t.status,
      activeOrderId: t.orders[0]?.id ?? null,
      activeOrder: t.orders[0] ?? null,
    }));
  }

  async create(branchId: string, name: string, capacity: number) {
    return this.prisma.diningTable.create({
      data: { branchId, name, capacity },
    });
  }

  async updateStatus(branchId: string, tableId: string, status: TableStatus) {
    const table = await this.prisma.diningTable.findFirst({
      where: { id: tableId, branchId },
    });
    if (!table) throw new NotFoundException('Table not found');

    const updated = await this.prisma.diningTable.update({
      where: { id: tableId },
      data: { status },
    });
    this.events.emitToBranch(branchId, SocketEvents.TABLE_STATUS_CHANGED, updated);
    return updated;
  }
}
