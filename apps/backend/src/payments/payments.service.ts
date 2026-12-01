import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  KotStatus,
  OrderStatus,
  PaymentMethod,
  SocketEvents,
  TableStatus,
} from '@pos/shared';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PrinterService } from './printer.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly printer: PrinterService,
    private readonly events: EventsGateway,
  ) {}

  async processPayment(
    branchId: string,
    cashierId: string,
    cashierName: string,
    orderId: string,
    method: PaymentMethod,
    amount?: number,
    printThermal = false,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, branchId },
      include: {
        branch: { include: { restaurant: true } },
        table: true,
        items: { include: { menuItem: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === OrderStatus.PAID) {
      throw new BadRequestException('Order is already paid');
    }

    const payAmount = amount ?? order.totalAmount;
    if (payAmount < order.totalAmount) {
      throw new BadRequestException('Payment amount is less than order total');
    }

    const receiptNumber = `RCP-${order.orderNumber}-${Date.now().toString().slice(-6)}`;
    const receiptText = this.printer.formatTextReceipt({
      restaurantName: order.branch.restaurant.name,
      branchName: order.branch.name,
      address: order.branch.address,
      taxId: order.branch.restaurant.taxId,
      currency: order.branch.restaurant.currency,
      receiptNumber,
      orderNumber: order.orderNumber,
      tableName: order.table?.name,
      cashierName,
      paymentMethod: method,
      items: order.items.map((i) => ({
        name: i.menuItem.name,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      })),
      subtotal: order.subtotal,
      discountAmount: order.discountAmount,
      taxAmount: order.taxAmount,
      totalAmount: order.totalAmount,
    });

    const receiptPath = await this.printer.saveReceiptToStorage(
      receiptNumber,
      receiptText,
    );

    const txResult = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          orderId,
          cashierId,
          method,
          amount: payAmount,
          receiptNumber,
          receiptPath,
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.PAID },
        include: { table: true, items: { include: { menuItem: true } } },
      });

      await tx.kOT.updateMany({
        where: {
          orderId,
          status: { in: [KotStatus.PENDING, KotStatus.ACCEPTED, KotStatus.PREPARING, KotStatus.READY] },
        },
        data: { status: KotStatus.COMPLETED },
      });

      let updatedTable = null;
      if (order.tableId) {
        updatedTable = await tx.diningTable.update({
          where: { id: order.tableId },
          data: { status: TableStatus.AVAILABLE },
        });
      }

      await this.inventory.deductForOrderTx(tx, branchId, orderId);

      return { payment, updatedOrder, updatedTable };
    });

    if (printThermal) {
      await this.printer.sendToThermalPrinter(
        order.branch.printerHost,
        order.branch.printerPort,
        receiptText,
      );
    }

    this.events.emitToBranch(branchId, SocketEvents.PAYMENT_COMPLETED, {
      orderId,
      paymentId: txResult.payment.id,
      method,
      amount: payAmount,
      receiptNumber,
    });
    this.events.emitToBranch(branchId, SocketEvents.ORDER_UPDATED, txResult.updatedOrder);
    if (txResult.updatedTable) {
      this.events.emitToBranch(
        branchId,
        SocketEvents.TABLE_STATUS_CHANGED,
        txResult.updatedTable,
      );
    }

    return {
      paymentId: txResult.payment.id,
      orderId,
      method,
      amount: payAmount,
      changeDue: Number((payAmount - order.totalAmount).toFixed(2)),
      receiptNumber,
      receiptPath,
      receiptText,
    };
  }

  getActiveShift(branchId: string, cashierId: string) {
    return this.prisma.registerShift.findFirst({
      where: { branchId, cashierId, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });
  }

  async openShift(branchId: string, cashierId: string, openingBalance: number) {
    const existing = await this.getActiveShift(branchId, cashierId);
    if (existing) return existing;
    return this.prisma.registerShift.create({
      data: { branchId, cashierId, openingBalance, status: 'OPEN' },
    });
  }

  async closeShift(branchId: string, cashierId: string, closingBalance: number) {
    const shift = await this.getActiveShift(branchId, cashierId);
    if (!shift) throw new NotFoundException('No open register shift found');

    const cashPayments = await this.prisma.payment.aggregate({
      where: {
        cashierId,
        method: PaymentMethod.CASH,
        createdAt: { gte: shift.openedAt },
      },
      _sum: { amount: true },
    });
    const expectedCash = shift.openingBalance + (cashPayments._sum.amount ?? 0);

    return this.prisma.registerShift.update({
      where: { id: shift.id },
      data: {
        closingBalance,
        expectedCash,
        status: 'CLOSED',
        closedAt: new Date(),
      },
    });
  }
}
