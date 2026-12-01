import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  KotStatus,
  OrderStatus,
  SocketEvents,
  TableStatus,
} from '@pos/shared';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';

export interface OrderLineInput {
  menuItemId: string;
  quantity: number;
  notes?: string;
}

export function calculateOrderTotals(
  subtotal: number,
  discountAmount: number,
  taxRate: number,
): { taxable: number; taxAmount: number; totalAmount: number } {
  const safeDiscount = Math.min(Math.max(0, discountAmount), subtotal);
  const taxable = Math.max(0, subtotal - safeDiscount);
  const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxable + taxAmount).toFixed(2));
  return { taxable, taxAmount, totalAmount };
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  listOrders(branchId: string, includeCompleted = false) {
    return this.prisma.order.findMany({
      where: {
        branchId,
        ...(includeCompleted
          ? {}
          : { status: { notIn: [OrderStatus.PAID, OrderStatus.CANCELLED] } }),
      },
      include: {
        table: true,
        waiter: { select: { id: true, fullName: true } },
        items: { include: { menuItem: true } },
        kots: {
          include: {
            items: { include: { orderItem: { include: { menuItem: true } } } },
          },
          orderBy: { kotNumber: 'asc' },
        },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async getOrder(branchId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, branchId },
      include: {
        table: true,
        waiter: { select: { id: true, fullName: true } },
        items: { include: { menuItem: true } },
        kots: {
          include: {
            items: { include: { orderItem: { include: { menuItem: true } } } },
          },
        },
        payments: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async createOrder(
    branchId: string,
    waiterId: string,
    input: { tableId?: string; notes?: string; items: OrderLineInput[] },
  ) {
    if (!input.items?.length) {
      throw new BadRequestException('Order must include at least one item');
    }

    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      include: { restaurant: true },
    });
    if (!branch) throw new NotFoundException('Branch not found');

    const menuItems = await this.prisma.menuItem.findMany({
      where: {
        id: { in: input.items.map((i) => i.menuItemId) },
        category: { branchId },
      },
    });
    const menuMap = new Map(menuItems.map((m) => [m.id, m]));

    let subtotal = 0;
    const preparedItems = input.items.map((line) => {
      const menuItem = menuMap.get(line.menuItemId);
      if (!menuItem || !menuItem.isAvailable) {
        throw new BadRequestException(`Menu item unavailable: ${line.menuItemId}`);
      }
      subtotal += menuItem.price * line.quantity;
      return {
        menuItemId: menuItem.id,
        quantity: line.quantity,
        unitPrice: menuItem.price,
        notes: line.notes,
      };
    });

    const { taxAmount, totalAmount } = calculateOrderTotals(
      subtotal,
      0,
      branch.restaurant.taxRate,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      const lastOrder = await tx.order.findFirst({
        where: { branchId },
        orderBy: { orderNumber: 'desc' },
        select: { orderNumber: true },
      });
      const lastKot = await tx.kOT.findFirst({
        where: { order: { branchId } },
        orderBy: { kotNumber: 'desc' },
        select: { kotNumber: true },
      });

      const order = await tx.order.create({
        data: {
          orderNumber: (lastOrder?.orderNumber ?? 100) + 1,
          branchId,
          tableId: input.tableId ?? null,
          waiterId,
          status: OrderStatus.IN_KITCHEN,
          subtotal,
          discountAmount: 0,
          taxAmount,
          totalAmount,
          notes: input.notes,
          items: { create: preparedItems },
        },
        include: { items: true },
      });

      const kot = await tx.kOT.create({
        data: {
          kotNumber: (lastKot?.kotNumber ?? 1000) + 1,
          orderId: order.id,
          status: KotStatus.PENDING,
          items: {
            create: order.items.map((oi) => ({
              orderItemId: oi.id,
              quantity: oi.quantity,
              notes: oi.notes,
            })),
          },
        },
        include: {
          items: { include: { orderItem: { include: { menuItem: true } } } },
          order: { include: { table: true, waiter: true } },
        },
      });

      let updatedTable = null;
      if (input.tableId) {
        updatedTable = await tx.diningTable.update({
          where: { id: input.tableId },
          data: { status: TableStatus.OCCUPIED },
        });
      }

      const fullOrder = await tx.order.findUnique({
        where: { id: order.id },
        include: {
          table: true,
          waiter: { select: { id: true, fullName: true } },
          items: { include: { menuItem: true } },
          kots: {
            include: {
              items: { include: { orderItem: { include: { menuItem: true } } } },
            },
          },
        },
      });

      return { order: fullOrder, kot, updatedTable };
    });

    this.events.emitToBranch(branchId, SocketEvents.ORDER_CREATED, result.order);
    this.events.emitToBranch(branchId, SocketEvents.KOT_CREATED, result.kot);
    if (result.updatedTable) {
      this.events.emitToBranch(
        branchId,
        SocketEvents.TABLE_STATUS_CHANGED,
        result.updatedTable,
      );
    }

    return result.order;
  }

  async addItems(
    branchId: string,
    orderId: string,
    items: OrderLineInput[],
  ) {
    if (!items?.length) {
      throw new BadRequestException('Must include items to add');
    }

    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, branchId },
      include: { branch: { include: { restaurant: true } } },
    });
    if (!existing) throw new NotFoundException('Order not found');
    if (existing.status === OrderStatus.PAID || existing.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Cannot modify a closed order');
    }

    const menuItems = await this.prisma.menuItem.findMany({
      where: {
        id: { in: items.map((i) => i.menuItemId) },
        category: { branchId },
      },
    });
    const menuMap = new Map(menuItems.map((m) => [m.id, m]));

    let addedSubtotal = 0;
    const newLines = items.map((line) => {
      const m = menuMap.get(line.menuItemId);
      if (!m || !m.isAvailable) {
        throw new BadRequestException(`Menu item unavailable: ${line.menuItemId}`);
      }
      addedSubtotal += m.price * line.quantity;
      return {
        menuItemId: m.id,
        quantity: line.quantity,
        unitPrice: m.price,
        notes: line.notes,
      };
    });

    const newSubtotal = existing.subtotal + addedSubtotal;
    const { taxAmount, totalAmount } = calculateOrderTotals(
      newSubtotal,
      existing.discountAmount,
      existing.branch.restaurant.taxRate,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      const createdItems = await Promise.all(
        newLines.map((line) =>
          tx.orderItem.create({
            data: { orderId, ...line },
          }),
        ),
      );

      const lastKot = await tx.kOT.findFirst({
        where: { order: { branchId } },
        orderBy: { kotNumber: 'desc' },
        select: { kotNumber: true },
      });

      const kot = await tx.kOT.create({
        data: {
          kotNumber: (lastKot?.kotNumber ?? 1000) + 1,
          orderId,
          status: KotStatus.PENDING,
          items: {
            create: createdItems.map((oi) => ({
              orderItemId: oi.id,
              quantity: oi.quantity,
              notes: oi.notes,
            })),
          },
        },
        include: {
          items: { include: { orderItem: { include: { menuItem: true } } } },
          order: { include: { table: true, waiter: true } },
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          subtotal: newSubtotal,
          taxAmount,
          totalAmount,
          status: OrderStatus.IN_KITCHEN,
        },
        include: {
          table: true,
          waiter: { select: { id: true, fullName: true } },
          items: { include: { menuItem: true } },
          kots: {
            include: {
              items: { include: { orderItem: { include: { menuItem: true } } } },
            },
          },
        },
      });

      return { updatedOrder, kot };
    });

    this.events.emitToBranch(branchId, SocketEvents.ORDER_UPDATED, result.updatedOrder);
    this.events.emitToBranch(branchId, SocketEvents.KOT_CREATED, result.kot);
    return result.updatedOrder;
  }

  async applyDiscount(branchId: string, orderId: string, discountAmount: number) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, branchId },
      include: { branch: { include: { restaurant: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === OrderStatus.PAID) {
      throw new BadRequestException('Cannot discount a paid order');
    }

    const safeDiscount = Math.min(Math.max(0, discountAmount), order.subtotal);
    const { taxAmount, totalAmount } = calculateOrderTotals(
      order.subtotal,
      safeDiscount,
      order.branch.restaurant.taxRate,
    );

    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: {
        discountAmount: safeDiscount,
        taxAmount,
        totalAmount,
      },
      include: {
        table: true,
        waiter: { select: { id: true, fullName: true } },
        items: { include: { menuItem: true } },
        kots: true,
      },
    });

    this.events.emitToBranch(branchId, SocketEvents.ORDER_UPDATED, updated);
    return updated;
  }

  async markServed(branchId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, branchId },
      include: { table: true, waiter: { select: { id: true, fullName: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === OrderStatus.PAID || order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Order is already closed');
    }

    const txResult = await this.prisma.$transaction(async (tx) => {
      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.SERVED },
        include: {
          table: true,
          waiter: { select: { id: true, fullName: true } },
          items: { include: { menuItem: true } },
          kots: {
            include: {
              items: { include: { orderItem: { include: { menuItem: true } } } },
            },
          },
        },
      });

      await tx.kOT.updateMany({
        where: {
          orderId,
          status: { in: [KotStatus.READY, KotStatus.PREPARING, KotStatus.ACCEPTED] },
        },
        data: { status: KotStatus.COMPLETED },
      });

      let updatedTable = null;
      if (order.tableId) {
        updatedTable = await tx.diningTable.update({
          where: { id: order.tableId },
          data: { status: TableStatus.BILLING },
        });
      }

      return { updatedOrder, updatedTable };
    });

    this.events.emitToBranch(branchId, SocketEvents.ORDER_UPDATED, txResult.updatedOrder);
    if (txResult.updatedTable) {
      this.events.emitToBranch(
        branchId,
        SocketEvents.TABLE_STATUS_CHANGED,
        txResult.updatedTable,
      );
    }
    this.events.emitToBranch(branchId, SocketEvents.BILL_GENERATED, {
      orderId: txResult.updatedOrder.id,
      orderNumber: txResult.updatedOrder.orderNumber,
      tableName: txResult.updatedOrder.table?.name || 'Takeaway',
      waiterName: txResult.updatedOrder.waiter.fullName,
      totalAmount: txResult.updatedOrder.totalAmount,
    });

    return txResult.updatedOrder;
  }
}
