import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SocketEvents, StockMovementType } from '@pos/shared';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  listIngredients(branchId: string) {
    return this.prisma.ingredient.findMany({
      where: { branchId },
      include: {
        stock: {
          include: {
            movements: { orderBy: { createdAt: 'desc' }, take: 5 },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  createIngredient(
    branchId: string,
    input: {
      name: string;
      unit: string;
      costPerUnit: number;
      reorderLevel: number;
      initialQuantity?: number;
    },
  ) {
    return this.prisma.ingredient.create({
      data: {
        branchId,
        name: input.name,
        unit: input.unit,
        costPerUnit: input.costPerUnit,
        reorderLevel: input.reorderLevel,
        stock: {
          create: {
            quantity: input.initialQuantity ?? 0,
            movements:
              input.initialQuantity && input.initialQuantity > 0
                ? {
                    create: {
                      type: StockMovementType.RESTOCK,
                      quantityDelta: input.initialQuantity,
                      reason: 'Initial stock',
                    },
                  }
                : undefined,
          },
        },
      },
      include: { stock: true },
    });
  }

  async adjustStock(
    branchId: string,
    ingredientId: string,
    quantityDelta: number,
    type: StockMovementType,
    reason?: string,
  ) {
    const ingredient = await this.prisma.ingredient.findFirst({
      where: { id: ingredientId, branchId },
      include: { stock: true },
    });
    if (!ingredient || !ingredient.stock) {
      throw new NotFoundException('Ingredient stock record not found');
    }

    const updated = await this.prisma.inventoryStock.update({
      where: { id: ingredient.stock.id },
      data: {
        quantity: { increment: quantityDelta },
        movements: {
          create: { type, quantityDelta, reason },
        },
      },
      include: { ingredient: true },
    });

    if (updated.quantity <= updated.ingredient.reorderLevel) {
      this.events.emitToBranch(branchId, SocketEvents.INVENTORY_LOW_STOCK, {
        ingredientId: updated.ingredientId,
        name: updated.ingredient.name,
        quantity: updated.quantity,
        reorderLevel: updated.ingredient.reorderLevel,
      });
    }

    return updated;
  }

  /**
   * Deducts ingredient stock based on recipes for every item in an order inside a transaction.
   */
  async deductForOrderTx(
    tx: Prisma.TransactionClient,
    branchId: string,
    orderId: string,
  ): Promise<Array<{ ingredientId: string; name: string; quantity: number; reorderLevel: number }>> {
    const orderItems = await tx.orderItem.findMany({
      where: { orderId },
      include: {
        menuItem: {
          include: {
            recipes: {
              include: { ingredient: { include: { stock: true } } },
            },
          },
        },
      },
    });

    const lowStockAlerts: Array<{
      ingredientId: string;
      name: string;
      quantity: number;
      reorderLevel: number;
    }> = [];

    for (const item of orderItems) {
      for (const recipe of item.menuItem.recipes) {
        const stock = recipe.ingredient.stock;
        if (!stock) continue;

        const deduction = recipe.quantity * item.quantity;
        const updated = await tx.inventoryStock.update({
          where: { id: stock.id },
          data: {
            quantity: Math.max(0, stock.quantity - deduction),
            movements: {
              create: {
                type: StockMovementType.ORDER_DEDUCTION,
                quantityDelta: -deduction,
                reason: `Order ${orderId} - ${item.menuItem.name}`,
                referenceId: orderId,
              },
            },
          },
        });

        if (updated.quantity <= recipe.ingredient.reorderLevel) {
          lowStockAlerts.push({
            ingredientId: recipe.ingredientId,
            name: recipe.ingredient.name,
            quantity: updated.quantity,
            reorderLevel: recipe.ingredient.reorderLevel,
          });
        }
      }
    }

    // Notify after transaction helper returns
    for (const alert of lowStockAlerts) {
      this.events.emitToBranch(branchId, SocketEvents.INVENTORY_LOW_STOCK, alert);
    }

    return lowStockAlerts;
  }
}
