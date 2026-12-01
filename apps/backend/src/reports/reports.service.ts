import { Injectable } from '@nestjs/common';
import { OrderStatus } from '@pos/shared';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(branchId: string) {
    const [paidOrders, openOrders, payments, expenses, items] = await Promise.all([
      this.prisma.order.findMany({
        where: { branchId, status: OrderStatus.PAID },
        select: { subtotal: true, discountAmount: true, taxAmount: true, totalAmount: true },
      }),
      this.prisma.order.count({
        where: { branchId, status: { notIn: [OrderStatus.PAID, OrderStatus.CANCELLED] } },
      }),
      this.prisma.payment.findMany({
        where: { order: { branchId } },
        select: { method: true, amount: true },
      }),
      this.prisma.expense.findMany({
        where: { branchId },
        orderBy: { incurredAt: 'desc' },
      }),
      this.prisma.orderItem.findMany({
        where: { order: { branchId, status: OrderStatus.PAID } },
        include: { menuItem: { select: { name: true } } },
      }),
    ]);

    const grossSales = paidOrders.reduce((s, o) => s + o.subtotal, 0);
    const totalDiscounts = paidOrders.reduce((s, o) => s + o.discountAmount, 0);
    const totalTax = paidOrders.reduce((s, o) => s + o.taxAmount, 0);
    const netRevenue = paidOrders.reduce((s, o) => s + o.totalAmount, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const netProfit = Number((netRevenue - totalTax - totalExpenses).toFixed(2));

    const paymentBreakdown: Record<string, number> = {};
    for (const p of payments) {
      paymentBreakdown[p.method] = (paymentBreakdown[p.method] ?? 0) + p.amount;
    }

    const itemMap = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const line of items) {
      const prev = itemMap.get(line.menuItemId) ?? {
        name: line.menuItem.name,
        qty: 0,
        revenue: 0,
      };
      prev.qty += line.quantity;
      prev.revenue += line.quantity * line.unitPrice;
      itemMap.set(line.menuItemId, prev);
    }

    const topItems = Array.from(itemMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);

    return {
      paidOrdersCount: paidOrders.length,
      openOrdersCount: openOrders,
      grossSales: Number(grossSales.toFixed(2)),
      totalDiscounts: Number(totalDiscounts.toFixed(2)),
      totalTax: Number(totalTax.toFixed(2)),
      netRevenue: Number(netRevenue.toFixed(2)),
      totalExpenses: Number(totalExpenses.toFixed(2)),
      netProfit,
      averageOrderValue: paidOrders.length
        ? Number((netRevenue / paidOrders.length).toFixed(2))
        : 0,
      paymentBreakdown,
      topItems,
      expenses,
    };
  }

  createExpense(
    branchId: string,
    input: { category: string; description: string; amount: number },
  ) {
    return this.prisma.expense.create({
      data: { branchId, ...input },
    });
  }

  async createLocalBackup(branchId: string) {
    const [branch, orders, menu, ingredients, expenses] = await Promise.all([
      this.prisma.branch.findUnique({ where: { id: branchId }, include: { restaurant: true } }),
      this.prisma.order.findMany({ where: { branchId }, include: { items: true, payments: true } }),
      this.prisma.menuCategory.findMany({ where: { branchId }, include: { items: true } }),
      this.prisma.ingredient.findMany({ where: { branchId }, include: { stock: true } }),
      this.prisma.expense.findMany({ where: { branchId } }),
    ]);

    const storageRoot = process.env.STORAGE_DIR || path.join(os.tmpdir(), 'bistro-pos-storage');
    const backupsDir = path.join(storageRoot, 'backups');
    await fs.mkdir(backupsDir, { recursive: true });
    const fileName = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const filePath = path.join(backupsDir, fileName);

    await fs.writeFile(
      filePath,
      JSON.stringify({ exportedAt: new Date().toISOString(), branch, menu, ingredients, orders, expenses }, null, 2),
      'utf8',
    );
    return { fileName, filePath };
  }
}
