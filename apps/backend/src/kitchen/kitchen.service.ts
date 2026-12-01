import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { KotStatus, OrderStatus, SocketEvents } from '@pos/shared';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';

const ALLOWED_TRANSITIONS: Record<KotStatus, KotStatus[]> = {
  [KotStatus.PENDING]: [KotStatus.ACCEPTED, KotStatus.REJECTED, KotStatus.PREPARING],
  [KotStatus.ACCEPTED]: [KotStatus.PREPARING, KotStatus.READY, KotStatus.REJECTED],
  [KotStatus.PREPARING]: [KotStatus.READY],
  [KotStatus.READY]: [KotStatus.COMPLETED],
  [KotStatus.COMPLETED]: [],
  [KotStatus.REJECTED]: [],
};

@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  listKots(branchId: string, history = false) {
    const activeStatuses = [
      KotStatus.PENDING,
      KotStatus.ACCEPTED,
      KotStatus.PREPARING,
      KotStatus.READY,
    ];
    return this.prisma.kOT.findMany({
      where: {
        order: { branchId },
        status: history
          ? { in: [KotStatus.COMPLETED, KotStatus.REJECTED] }
          : { in: activeStatuses },
      },
      include: {
        items: { include: { orderItem: { include: { menuItem: true } } } },
        order: {
          include: {
            table: true,
            waiter: { select: { id: true, fullName: true } },
          },
        },
      },
      orderBy: { createdAt: history ? 'desc' : 'asc' },
      take: history ? 50 : undefined,
    });
  }

  async updateKotStatus(
    branchId: string,
    kotId: string,
    nextStatus: KotStatus,
    rejectionReason?: string,
  ) {
    const kot = await this.prisma.kOT.findFirst({
      where: { id: kotId, order: { branchId } },
      include: { order: true },
    });
    if (!kot) throw new NotFoundException('KOT not found');

    const currentStatus = kot.status as KotStatus;
    const allowed = ALLOWED_TRANSITIONS[currentStatus] || [];
    if (!allowed.includes(nextStatus)) {
      throw new BadRequestException(
        `Invalid KOT transition from ${currentStatus} to ${nextStatus}`,
      );
    }

    const updatedKot = await this.prisma.kOT.update({
      where: { id: kotId },
      data: {
        status: nextStatus,
        rejectionReason: nextStatus === KotStatus.REJECTED ? rejectionReason : null,
      },
      include: {
        items: { include: { orderItem: { include: { menuItem: true } } } },
        order: {
          include: {
            table: true,
            waiter: { select: { id: true, fullName: true } },
          },
        },
      },
    });

    // If all non-rejected KOTs for this order are READY/COMPLETED, promote Order to READY
    if (nextStatus === KotStatus.READY) {
      const siblingKots = await this.prisma.kOT.findMany({
        where: { orderId: kot.orderId },
      });
      const activeKots = siblingKots.filter((k) => k.status !== KotStatus.REJECTED);
      const allReady =
        activeKots.length > 0 &&
        activeKots.every(
          (k) => k.status === KotStatus.READY || k.status === KotStatus.COMPLETED,
        );

      if (allReady && kot.order.status === OrderStatus.IN_KITCHEN) {
        const updatedOrder = await this.prisma.order.update({
          where: { id: kot.orderId },
          data: { status: OrderStatus.READY },
          include: { table: true, items: { include: { menuItem: true } } },
        });
        this.events.emitToBranch(branchId, SocketEvents.ORDER_UPDATED, updatedOrder);
      }
    }

    this.events.emitToBranch(branchId, SocketEvents.KOT_STATUS_CHANGED, updatedKot);
    return updatedKot;
  }
}
