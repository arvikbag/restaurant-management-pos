import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthUser, PermissionCode, StockMovementType } from '@pos/shared';
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { InventoryService } from './inventory.service';

class CreateIngredientDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  unit!: string;

  @IsNumber()
  @Min(0)
  costPerUnit!: number;

  @IsNumber()
  @Min(0)
  reorderLevel!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  initialQuantity?: number;
}

class AdjustStockDto {
  @IsNumber()
  quantityDelta!: number;

  @IsEnum(StockMovementType)
  type!: StockMovementType;

  @IsOptional()
  @IsString()
  reason?: string;
}

@Controller('inventory')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @RequirePermissions(PermissionCode.INVENTORY_MANAGE)
  list(@CurrentUser() user: AuthUser) {
    return this.inventoryService.listIngredients(user.branchId);
  }

  @Post('ingredients')
  @RequirePermissions(PermissionCode.INVENTORY_MANAGE)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateIngredientDto) {
    return this.inventoryService.createIngredient(user.branchId, dto);
  }

  @Post('ingredients/:id/adjust')
  @RequirePermissions(PermissionCode.INVENTORY_MANAGE)
  adjust(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdjustStockDto,
  ) {
    return this.inventoryService.adjustStock(
      user.branchId,
      id,
      dto.quantityDelta,
      dto.type,
      dto.reason,
    );
  }
}
