import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  listMenu(branchId: string) {
    return this.prisma.menuCategory.findMany({
      where: { branchId, isActive: true },
      orderBy: { sortOrder: 'asc' },
      include: {
        items: {
          orderBy: { name: 'asc' },
          include: {
            recipes: {
              include: { ingredient: { select: { id: true, name: true, unit: true } } },
            },
          },
        },
      },
    });
  }

  createCategory(branchId: string, name: string, sortOrder = 0) {
    return this.prisma.menuCategory.create({
      data: { branchId, name, sortOrder },
    });
  }

  async createItem(
    branchId: string,
    input: {
      categoryId: string;
      name: string;
      description?: string;
      price: number;
      isVeg?: boolean;
      prepTimeMinutes?: number;
      imageUrl?: string;
      recipes?: { ingredientId: string; quantity: number }[];
    },
  ) {
    const category = await this.prisma.menuCategory.findFirst({
      where: { id: input.categoryId, branchId },
    });
    if (!category) throw new NotFoundException('Menu category not found');

    return this.prisma.menuItem.create({
      data: {
        categoryId: input.categoryId,
        name: input.name,
        description: input.description,
        price: input.price,
        isVeg: input.isVeg ?? true,
        prepTimeMinutes: input.prepTimeMinutes ?? 15,
        imageUrl: input.imageUrl,
        recipes: input.recipes?.length
          ? { create: input.recipes }
          : undefined,
      },
      include: { recipes: true },
    });
  }

  async updateItem(
    branchId: string,
    itemId: string,
    patch: {
      name?: string;
      description?: string;
      price?: number;
      isAvailable?: boolean;
      isVeg?: boolean;
      prepTimeMinutes?: number;
    },
  ) {
    const item = await this.prisma.menuItem.findFirst({
      where: { id: itemId, category: { branchId } },
    });
    if (!item) throw new NotFoundException('Menu item not found');

    return this.prisma.menuItem.update({
      where: { id: itemId },
      data: patch,
    });
  }
}
